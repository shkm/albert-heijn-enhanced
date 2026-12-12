// Diffs the reopened order against the snapshot core.js saved while it was submitted.
(async () => {
  if (!(await ahe.isEnabled("basket-changes"))) return;

  const { el } = ahe;
  let view = null;
  let latestRequest = 0;

  function render(order, snapshots) {
    const panel = el("section", "ahe-diff", el("h2", "ahe-diff__title", "Changes since you submitted"));
    const changes = ahe.changesOf(order, snapshots);

    if (changes === null) {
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

    // Bezorgbundel orders start out submitted with no lines. Then every product counts as added,
    // which just repeats the basket.
    const snapshot = snapshots[order.id];
    if (Object.keys(snapshot.lines).length === 0) return null;

    if (changes.length === 0) {
      panel.append(el("p", "ahe-diff__note", "No changes yet."));
      return panel;
    }

    panel.append(ahe.changesView(changes, order.total - snapshot.total));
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
    const request = ++latestRequest;
    try {
      const { orders, snapshots } = await ahe.orderState();
      if (request !== latestRequest) return;

      const reopened = orders.find((o) => o.active);
      view = onBasketPage() && reopened ? render(reopened, snapshots) : null;
      place();
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not compare basket", err);
    }
  }

  ahe.onBasketChange(() => {
    if (onBasketPage()) refresh();
  });

  ahe.watchPage(refresh, place);
  refresh();
})();
