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

  // Returns [container, insertBefore, orderId] per card.
  // Slot picker: <li data-testid="order-slot-ID"><a>…<footer>; status goes above the footer.
  // /mijnbestellingen: <a href="/mijnbestellingen/ID"> is a flex row; status goes under the
  // text column (the parent of the <p> lines) so multi-line details have room.
  function findCards() {
    const cards = [];
    for (const li of document.querySelectorAll('li[data-testid^="order-slot-"]')) {
      const a = li.querySelector("a");
      if (a) cards.push([a, a.querySelector(":scope > footer"), li.dataset.testid.replace("order-slot-", "")]);
    }
    for (const a of document.querySelectorAll('a[href^="/mijnbestellingen/"]')) {
      const m = a.getAttribute("href").match(/^\/mijnbestellingen\/(\d+)$/);
      const text = a.querySelector("p")?.parentElement;
      if (m && text) cards.push([text, null, m[1]]);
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

  function span(className, text) {
    const el = document.createElement("span");
    el.className = className;
    el.textContent = text;
    return el;
  }

  function line(...children) {
    const el = document.createElement("div");
    el.className = "ahe-status__line";
    el.append(...children);
    return el;
  }

  function render(order) {
    const [kind, label] = statusFor(order);
    const el = document.createElement("div");
    el.className = `ahe-status ahe-status--${kind}`;

    const pills = [];
    const upcoming = order.rich && kind !== "done";
    if (upcoming && order.bundle) pills.push(span("ahe-status__pill ahe-status__pill--bundle", "Bezorgbundel"));
    pills.push(span("ahe-status__pill", label));

    let details = `${order.items} ${order.items === 1 ? "item" : "items"} · €${order.total.toFixed(2)}`;
    if (upcoming && order.bundle && order.total < BUNDLE_MINIMUM) {
      details += ` · €${(BUNDLE_MINIMUM - order.total).toFixed(2)} below minimum`;
    }
    el.append(line(...pills, span("ahe-status__details", details)));

    if (upcoming && order.closing > new Date()) {
      el.append(line(span("ahe-status__details", `Edit until ${deadlineFormat.format(order.closing)}`)));
    }

    if (upcoming && order.titles.length > 0) {
      const preview = line(
        span("ahe-status__details ahe-status__preview", order.titles.slice(0, PREVIEW_TITLES).join(", ")),
      );
      const more = order.titles.length - PREVIEW_TITLES;
      if (more > 0) preview.append(span("ahe-status__details", `+${more} more`));
      el.append(preview);
    }

    el.dataset.aheKey = `${kind}|${el.textContent}`;
    return el;
  }

  function annotate() {
    for (const [container, before, id] of findCards()) {
      const order = orders.get(id);
      if (!order) continue;

      const next = render(order);
      const existing = container.querySelector(":scope > .ahe-status");
      if (existing?.dataset.aheKey === next.dataset.aheKey) continue;
      existing?.remove();
      container.insertBefore(next, before);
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
