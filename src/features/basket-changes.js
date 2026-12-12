// Diffs the reopened order against the snapshot core.js saved while it was submitted.
(async () => {
  if (!(await ahe.isEnabled("basket-changes"))) return;

  const { el } = ahe;
  let view = null;
  let latestRequest = 0;
  let refreshTimer = null;

  const euro = (amount) => `€${Math.abs(amount).toFixed(2)}`;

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

    if (!ahe.snapshotMatches(order, snapshot)) {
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
    if (Object.keys(snapshot.lines).length === 0) return null;

    const changes = ahe.diff(snapshot.lines, order.lines);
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
    const request = ++latestRequest;
    try {
      const orders = await ahe.loadOrders();
      const snapshots = await ahe.updateSnapshots(orders);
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

  ahe.watchPage(refresh, place);
  refresh();
})();
