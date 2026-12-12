(() => {
  const QUERY = `query aheOrders {
    active: order { id state }
    orderFulfillments {
      result {
        orderId
        isSubscriptionOrder
        closingDateTime
        totalPrice { totalPrice { amount } }
        orderLines { quantity product { title } }
        delivery { status }
      }
    }
  }`;

  const BUNDLE_MINIMUM = 45;
  const PREVIEW_TITLES = 3;
  const deadlineFormat = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Amsterdam",
  });

  let orders = new Map();
  let lastUrl = null;

  async function fetchOrders() {
    const res = await fetch("/gql", {
      method: "POST",
      credentials: "include",
      headers: {
        "content-type": "application/json",
        "x-client-name": "ah-orders",
        "x-client-platform-type": "Web",
      },
      body: JSON.stringify({ operationName: "aheOrders", query: QUERY }),
    });
    const { data } = await res.json();
    const reopenedId = data.active?.state === "REOPENED" ? String(data.active.id) : null;

    return new Map(
      data.orderFulfillments.result.map((f) => {
        const id = String(f.orderId);
        return [
          id,
          {
            items: f.orderLines.reduce((sum, line) => sum + line.quantity, 0),
            total: f.totalPrice.totalPrice.amount,
            unfinished: id === reopenedId,
            // Extra details only when nothing is open: then every upcoming order can be changed.
            rich: reopenedId === null,
            bundle: f.isSubscriptionOrder,
            closing: new Date(f.closingDateTime),
            titles: f.orderLines.map((line) => line.product.title),
            deliveryStatus: f.delivery.status,
          },
        ];
      }),
    );
  }

  // Returns [textColumn, orderId] per card. The status goes at the bottom of the column that
  // holds the date and time, so it lines up with AH's own text.
  // Slot picker: <li data-testid="order-slot-ID"><a>; /mijnbestellingen: <a href="/mijnbestellingen/ID">.
  function findCards() {
    const cards = [];
    const add = (a, id) => {
      const column = a?.querySelector("p")?.parentElement;
      if (column) cards.push([column, id]);
    };
    for (const li of document.querySelectorAll('li[data-testid^="order-slot-"]')) {
      add(li.querySelector("a"), li.dataset.testid.replace("order-slot-", ""));
    }
    for (const a of document.querySelectorAll('a[href^="/mijnbestellingen/"]')) {
      const m = a.getAttribute("href").match(/^\/mijnbestellingen\/(\d+)$/);
      if (m) add(a, m[1]);
    }
    return cards;
  }

  function statusFor(order) {
    if (order.deliveryStatus === "DELIVERED") return ["done", "Delivered"];
    if (order.deliveryStatus === "CANCELLED") return ["done", "Cancelled"];
    if (order.unfinished) return ["unfinished", "Not finished"];
    if (order.items === 0) return ["empty", "Empty"];
    return ["submitted", "Submitted"];
  }

  // 16px stroke icons drawn in currentColor.
  const ICONS = {
    submitted: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    unfinished: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    empty: '<circle cx="12" cy="12" r="8"/>',
    done: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 2"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  };

  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("ahe-icon");
    svg.innerHTML = ICONS[name];
    return svg;
  }

  function el(tag, className, ...children) {
    const node = document.createElement(tag);
    node.className = className;
    node.append(...children);
    return node;
  }

  function render(order) {
    const [kind, label] = statusFor(order);
    const root = el("div", `ahe-status ahe-status--${kind}`);
    const summary = el("p", "ahe-status__line ahe-status__summary", el("span", "ahe-tag", icon(kind), label));
    root.append(summary);

    if (kind !== "empty") {
      const count = `${order.items} ${order.items === 1 ? "item" : "items"}`;
      summary.append(el("span", "ahe-status__meta", `${count} · €${order.total.toFixed(2)}`));

      const upcoming = order.rich && kind !== "done";
      if (upcoming && order.titles.length > 0) {
        const more = order.titles.length - PREVIEW_TITLES;
        const titles = order.titles.slice(0, PREVIEW_TITLES).join(", ") + (more > 0 ? ` +${more} more` : "");
        root.append(el("p", "ahe-status__line ahe-status__preview", titles));
      }
      if (upcoming && order.closing > new Date()) {
        root.append(
          el("p", "ahe-status__line ahe-status__deadline", icon("clock"), `Edit until ${deadlineFormat.format(order.closing)}`),
        );
      }
      if (upcoming && order.bundle && order.total < BUNDLE_MINIMUM) {
        const short = (BUNDLE_MINIMUM - order.total).toFixed(2);
        root.append(
          el("p", "ahe-status__line ahe-status__warning", icon("alert"), `€${short} below the €${BUNDLE_MINIMUM} minimum`),
        );
      }
    }

    root.dataset.aheKey = root.textContent;
    return root;
  }

  function annotate() {
    for (const [column, id] of findCards()) {
      const order = orders.get(id);
      if (!order) continue;

      const next = render(order);
      const existing = column.querySelector(":scope > .ahe-status");
      if (existing?.dataset.aheKey === next.dataset.aheKey) continue;
      existing?.remove();
      column.append(next);
    }
  }

  async function refresh() {
    lastUrl = location.href;
    try {
      orders = await fetchOrders();
      annotate();
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load orders", err);
    }
  }

  new MutationObserver(() => {
    if (location.href !== lastUrl) refresh();
    else annotate();
  }).observe(document.body, { childList: true, subtree: true });

  refresh();
})();
