(async () => {
  if (!(await ahe.isEnabled("order-status"))) return;

  const QUERY = `query aheOrders {
    orderFulfillments {
      result {
        orderId
        totalPrice { totalPrice { amount } }
        orderLines { quantity }
        delivery { status }
      }
    }
  }`;

  const { el } = ahe;
  let orders = new Map();

  async function fetchOrders() {
    const data = await ahe.gql("aheOrders", QUERY);
    return new Map(
      (data.orderFulfillments?.result ?? []).map((f) => [
        String(f.orderId),
        {
          items: f.orderLines.reduce((sum, line) => sum + line.quantity, 0),
          total: f.totalPrice.totalPrice.amount,
          deliveryStatus: f.delivery.status,
        },
      ]),
    );
  }

  // Not only the active order is "not finished": AH leaves an order reopened when another is
  // opened.
  function statusFor(order) {
    if (order.deliveryStatus === "DELIVERED") return ["done", "check", "Delivered"];
    if (order.deliveryStatus === "CANCELLED") return ["done", "check", "Cancelled"];
    if (order.deliveryStatus === "REOPENED") return ["unfinished", "pencil", "Not finished"];
    if (order.items === 0) return ["empty", "circle", "Empty"];
    return ["submitted", "check", "Submitted"];
  }

  function render(order) {
    const [kind, iconName, label] = statusFor(order);
    const summary = el(
      "p",
      "ahe-card-note__line ahe-status__summary",
      el("span", "ahe-tag", ahe.icon(iconName), label),
    );
    if (kind !== "empty") {
      const count = `${order.items} ${order.items === 1 ? "item" : "items"}`;
      summary.append(el("span", "ahe-status__meta", `${count} · €${order.total.toFixed(2)}`));
    }
    const root = el("div", `ahe-card-note ahe-status ahe-status--${kind}`, summary);
    root.dataset.aheKey = root.textContent;
    return root;
  }

  function annotate() {
    for (const [column, id] of ahe.orderCards()) {
      const order = orders.get(id);
      if (!order) continue;

      const next = render(order);
      const existing = column.querySelector(":scope > .ahe-status");
      if (existing?.dataset.aheKey === next.dataset.aheKey) continue;
      existing?.remove();
      // Above order-card-details' notes, if those are on.
      column.insertBefore(next, column.querySelector(":scope > .ahe-details"));
    }
  }

  async function refresh() {
    try {
      orders = await fetchOrders();
      annotate();
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load orders", err);
    }
  }

  ahe.watchPage(refresh, annotate);
  refresh();
})();
