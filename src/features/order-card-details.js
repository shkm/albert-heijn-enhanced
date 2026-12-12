// More on each upcoming order card: the edit deadline, how far a Bezorgbundel order is below the
// minimum, and the first few products. Only while no order is open for changes: then every
// upcoming order can be changed, and these say which one needs it.
(async () => {
  if (!(await ahe.isEnabled("order-card-details"))) return;

  const BUNDLE_MINIMUM = 45;
  const PREVIEW_TITLES = 3;

  const { el } = ahe;
  let orders = new Map();

  function render(order) {
    const titles = Object.values(order.lines).map((line) => line.title);
    const root = el("div", "ahe-card-note ahe-details");

    if (titles.length > 0) {
      const more = titles.length - PREVIEW_TITLES;
      const text = titles.slice(0, PREVIEW_TITLES).join(", ") + (more > 0 ? ` +${more} more` : "");
      root.append(el("p", "ahe-card-note__line ahe-details__preview", text));
    }
    if (order.closing > new Date()) {
      root.append(
        el("p", "ahe-card-note__line", ahe.icon("clock"), `Edit until ${ahe.formatDeadline(order.closing)}`),
      );
    }
    if (order.bundle && order.total < BUNDLE_MINIMUM) {
      const short = (BUNDLE_MINIMUM - order.total).toFixed(2);
      root.append(
        el(
          "p",
          "ahe-card-note__line ahe-details__warning",
          ahe.icon("alert"),
          `€${short} below the €${BUNDLE_MINIMUM} minimum`,
        ),
      );
    }

    root.dataset.aheKey = root.textContent;
    return root;
  }

  function annotate() {
    for (const [column, id] of ahe.orderCards()) {
      const order = orders.get(id);
      const existing = column.querySelector(":scope > .ahe-details");
      if (!order) {
        existing?.remove();
        continue;
      }
      const next = render(order);
      if (existing?.dataset.aheKey === next.dataset.aheKey) continue;
      existing?.remove();
      column.append(next);
    }
  }

  async function refresh() {
    try {
      const { orders: all } = await ahe.orderState();
      const open = all.some((o) => o.active);
      // Empty orders (e.g. new Bezorgbundel ones) have nothing to show but a full shortfall.
      orders = new Map(open ? [] : all.filter((o) => Object.keys(o.lines).length > 0).map((o) => [o.id, o]));
      annotate();
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load orders", err);
    }
  }

  ahe.watchPage(refresh, annotate);
  refresh();
})();
