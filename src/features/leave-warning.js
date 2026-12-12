(async () => {
  if (!(await ahe.isEnabled("leave-warning"))) return;

  const QUERY = `query aheActiveOrder { order { state orderLines { quantity } } }`;
  const { el } = ahe;

  let unfinished = false;
  let state = null;
  let goingToAh = false;
  let lastUrl = null;
  let dialog = null;

  async function refresh() {
    lastUrl = location.href;
    try {
      const { order } = await ahe.gql("aheActiveOrder", QUERY);
      state = order?.state;
      // A new order's state is unknown, so treat any unsubmitted order with items as unfinished.
      unfinished =
        order != null &&
        (order.state === "REOPENED" ||
          (!order.state.startsWith("SUBMITTED") && order.orderLines.length > 0));
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load active order", err);
    }
  }

  async function describe() {
    if (state !== "REOPENED") return [el("p", "ahe-dialog__note", "Your new order has products but isn't finished.")];

    const orders = await ahe.loadOrders();
    const snapshots = await ahe.updateSnapshots(orders);
    const order = orders.find((o) => o.state === "REOPENED");
    if (!order) return [el("p", "ahe-dialog__note", "Your order isn't finished.")];

    const snapshot = snapshots[order.id];
    const changes = ahe.snapshotMatches(order, snapshot) ? ahe.diff(snapshot.lines, order.lines) : null;
    const nodes = [
      el(
        "p",
        "ahe-dialog__note",
        `Your changes to the order for ${ahe.slotLabel(order)} only count once you finish it. ` +
          `Finish by ${ahe.formatDeadline(order.closing)}.`,
      ),
    ];
    if (changes?.length) nodes.push(ahe.changeList(changes));
    return nodes;
  }

  // Browsers show their own fixed text in the leave popup. If the user clicks "Stay", this
  // explains why it appeared.
  async function explain() {
    dialog ??= ahe.dialog("Your order isn't finished");
    const actions = el("div", "ahe-dialog__actions");
    if (!location.pathname.startsWith("/mijnlijst")) {
      const basket = el("a", "ahe-dialog__button ahe-dialog__button--primary", "Go to basket");
      basket.href = "/mijnlijst";
      actions.append(basket);
    }
    actions.append(ahe.button("Close", false, () => dialog.close()));

    let description;
    try {
      description = await describe();
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load orders", err);
      description = [el("p", "ahe-dialog__note", "Your order isn't finished.")];
    }
    dialog.querySelector(".ahe-dialog__body").replaceChildren(...description, actions);
    if (!dialog.open) dialog.showModal();
  }

  // AH moves between its apps with full page loads (e.g. to checkout), which also fire
  // beforeunload. The navigate event fires first and tells us where we're going.
  navigation.addEventListener("navigate", (e) => {
    goingToAh = new URL(e.destination.url).origin === location.origin;
  });
  navigation.addEventListener("navigatesuccess", () => {
    goingToAh = false;
    if (location.href !== lastUrl) refresh();
  });
  navigation.addEventListener("navigateerror", () => {
    goingToAh = false;
  });

  addEventListener("beforeunload", (e) => {
    if (!unfinished || goingToAh) return;
    e.preventDefault();
    // Runs once the popup closes. If the user left, the page is gone and this does nothing.
    explain();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });

  refresh();
})();
