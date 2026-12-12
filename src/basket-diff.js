// AH's API only returns the draft of a reopened order, so we save each submitted order's lines
// ourselves and diff the basket against that snapshot.
(() => {
  const FULFILLMENTS = `query aheBasketDiff {
    orderFulfillments {
      result {
        orderId
        totalPrice { totalPrice { amount } }
        orderLines { quantity product { id title } }
        delivery { status }
      }
    }
  }`;

  let view = null;
  let lastUrl = null;
  let latestRequest = 0;
  let refreshTimer = null;

  async function gql(operationName, query) {
    const res = await fetch("/gql", {
      method: "POST",
      credentials: "include",
      headers: {
        "content-type": "application/json",
        "x-client-name": "ah-orders",
        "x-client-platform-type": "Web",
      },
      body: JSON.stringify({ operationName, query }),
    });
    const { data } = await res.json();
    return data;
  }

  // Submitted and reopened orders, with lines summed per product.
  async function loadOrders() {
    const { orderFulfillments } = await gql("aheBasketDiff", FULFILLMENTS);
    const open = orderFulfillments.result.filter(
      (f) => f.delivery.status === "SUBMITTED" || f.delivery.status === "REOPENED",
    );
    if (open.length === 0) return [];

    const fields = open.map((f) => `o${f.orderId}: order(id: ${f.orderId}) { reopened }`);
    const counts = await gql("aheReopenCounts", `query aheReopenCounts { ${fields.join(" ")} }`);

    return open.map((f) => {
      const lines = {};
      for (const { quantity, product } of f.orderLines) {
        lines[product.id] ??= { title: product.title, quantity: 0 };
        lines[product.id].quantity += quantity;
      }
      return {
        id: String(f.orderId),
        state: f.delivery.status,
        reopened: counts[`o${f.orderId}`]?.reopened,
        total: f.totalPrice.totalPrice.amount,
        lines,
      };
    });
  }

  // Replace snapshots of submitted orders, keep those of the reopened order, drop the rest.
  async function updateSnapshots(orders) {
    const { snapshots: old = {} } = await chrome.storage.local.get("snapshots");
    const snapshots = {};
    for (const order of orders) {
      if (order.state === "SUBMITTED") {
        snapshots[order.id] = { reopened: order.reopened, total: order.total, lines: order.lines };
      } else if (old[order.id]) {
        snapshots[order.id] = old[order.id];
      }
    }
    await chrome.storage.local.set({ snapshots });
    return snapshots;
  }

  function diff(before, after) {
    const ids = new Set([...Object.keys(before), ...Object.keys(after)]);
    const changes = [];
    for (const id of ids) {
      const was = before[id]?.quantity ?? 0;
      const now = after[id]?.quantity ?? 0;
      if (was !== now) changes.push({ title: (after[id] ?? before[id]).title, was, now });
    }
    return changes.sort((a, b) => a.title.localeCompare(b.title));
  }

  const euro = (amount) => `€${Math.abs(amount).toFixed(2)}`;

  function el(tag, className, ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  }

  // 12px stroke icons in a coloured circle, matching the order card status icons.
  const ICONS = {
    added: '<path d="M12 6v12M6 12h12"/>',
    removed: '<path d="M6 12h12"/>',
    changed: '<path d="M7 9h10l-3-3M17 15H7l3 3"/>',
  };

  function icon(kind) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("ahe-diff__icon");
    svg.innerHTML = ICONS[kind];
    return svg;
  }

  function render(order, snapshot) {
    const panel = el("section", "ahe-diff", el("h2", "ahe-diff__title", "Changes since you submitted"));

    // reopened counts reopens: the snapshot belongs to the version that was reopened only if
    // the count went up by exactly one. Otherwise it was submitted and reopened elsewhere.
    if (!snapshot || snapshot.reopened + 1 !== order.reopened) {
      panel.append(
        el(
          "p",
          "ahe-diff__note",
          "Not available: the submitted version wasn't saved. It's saved when you open ah.nl " +
            "while the order is submitted.",
        ),
      );
      return panel;
    }

    const changes = diff(snapshot.lines, order.lines);
    if (changes.length === 0) {
      panel.append(el("p", "ahe-diff__note", "No changes yet."));
      return panel;
    }

    const list = el("ul", "ahe-diff__list");
    for (const { title, was, now } of changes) {
      const [kind, label] =
        was === 0 ? ["added", `+${now}`] : now === 0 ? ["removed", `−${was}`] : ["changed", `${was} → ${now}`];
      list.append(
        el(
          "li",
          `ahe-diff__row ahe-diff__row--${kind}`,
          icon(kind),
          el("span", "ahe-diff__product", title),
          el("span", "ahe-diff__change", label),
        ),
      );
    }

    const delta = order.total - snapshot.total;
    const sign = delta > 0.005 ? "+" : delta < -0.005 ? "−" : "±";
    panel.append(
      list,
      el("hr", "ahe-diff__rule"),
      el(
        "div",
        "ahe-diff__total",
        el("span", "", "Difference"),
        el("span", "", `${sign}${euro(delta)}`),
      ),
    );
    return panel;
  }

  // Bottom of the right-hand column, below "Afronden": the ancestor of the Afronden button
  // that also holds the receipt.
  function column() {
    let node = document.querySelector('[data-testid="myl-next"]');
    while (node && !node.querySelector('[data-testid="myl-receipt-total-price"]')) node = node.parentElement;
    return node;
  }

  function place() {
    const existing = document.querySelector(".ahe-diff");
    if (existing === view && existing?.parentElement === column()) return;
    existing?.remove();
    if (view) column()?.append(view);
  }

  const onBasketPage = () => location.pathname.startsWith("/mijnlijst");

  async function refresh() {
    lastUrl = location.href;
    const request = ++latestRequest;
    try {
      const orders = await loadOrders();
      const snapshots = await updateSnapshots(orders);
      if (request !== latestRequest) return;

      const reopened = orders.find((o) => o.state === "REOPENED");
      view = onBasketPage() && reopened ? render(reopened, snapshots[reopened.id]) : null;
      place();
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not compare basket", err);
    }
  }

  // Basket edits don't change the URL, so refetch shortly after the user interacts with the basket.
  function scheduleRefresh() {
    if (!onBasketPage()) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 1500);
  }
  document.addEventListener("click", scheduleRefresh, true);
  document.addEventListener("change", scheduleRefresh, true);

  new MutationObserver(() => {
    if (location.href !== lastUrl) refresh();
    else place();
  }).observe(document.body, { childList: true, subtree: true });

  refresh();
})();
