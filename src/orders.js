(() => {
  const QUERY = `query aheOrders {
    active: order { id state }
    orderFulfillments {
      result {
        orderId
        totalPrice { totalPrice { amount } }
        orderLines { quantity }
        delivery { status }
      }
    }
  }`;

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
            deliveryStatus: f.delivery.status,
          },
        ];
      }),
    );
  }

  // Slot picker uses <li data-testid="order-slot-ID"><a>; /mijnbestellingen uses <a href="/mijnbestellingen/ID">.
  function findCards() {
    const cards = [];
    for (const li of document.querySelectorAll('li[data-testid^="order-slot-"]')) {
      const a = li.querySelector("a");
      if (a) cards.push([a, li.dataset.testid.replace("order-slot-", "")]);
    }
    for (const a of document.querySelectorAll('a[href^="/mijnbestellingen/"]')) {
      const m = a.getAttribute("href").match(/^\/mijnbestellingen\/(\d+)$/);
      if (m) cards.push([a, m[1]]);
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

  function render(order) {
    const [kind, label] = statusFor(order);
    const el = document.createElement("div");
    el.className = `ahe-status ahe-status--${kind}`;
    el.dataset.aheKey = `${kind}|${order.items}|${order.total}`;

    const pill = document.createElement("span");
    pill.className = "ahe-status__pill";
    pill.textContent = label;

    const details = document.createElement("span");
    details.className = "ahe-status__details";
    details.textContent = `${order.items} ${order.items === 1 ? "item" : "items"} · €${order.total.toFixed(2)}`;

    el.append(pill, details);
    return el;
  }

  function annotate() {
    for (const [card, id] of findCards()) {
      const order = orders.get(id);
      if (!order) continue;

      const next = render(order);
      const existing = card.querySelector(":scope > .ahe-status");
      if (existing?.dataset.aheKey === next.dataset.aheKey) continue;
      existing?.remove();

      const footer = card.querySelector(":scope > footer");
      card.insertBefore(next, footer);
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
