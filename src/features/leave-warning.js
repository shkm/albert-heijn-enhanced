(async () => {
  if (!(await ahe.isEnabled("leave-warning"))) return;

  const QUERY = `query aheActiveOrder { order { state orderLines { quantity } } }`;
  const IDLE_MS = 3 * 60 * 1000;
  const TAB_TITLE = "⚠️ Order not finished";
  const { el } = ahe;

  let unfinished = false;
  let state = null;
  let goingToAh = false;
  let lastUrl = null;
  let dialog = null;
  let lastActivity = Date.now();
  let shownWhileIdle = false;
  let pageTitle = document.title;
  let refreshTimer = null;

  // A reopened order is unfinished only if it differs from the submitted version. Without a
  // saved copy that's unknown, so warn to be safe.
  async function hasChanges() {
    const orders = await ahe.loadOrders();
    const snapshots = await ahe.updateSnapshots(orders);
    const order = orders.find((o) => o.state === "REOPENED");
    if (!order) return false;
    const snapshot = snapshots[order.id];
    return !ahe.snapshotMatches(order, snapshot) || ahe.diff(snapshot.lines, order.lines).length > 0;
  }

  async function refresh() {
    lastUrl = location.href;
    try {
      const { order } = await ahe.gql("aheActiveOrder", QUERY);
      state = order?.state;
      if (order == null) unfinished = false;
      else if (order.state === "REOPENED") unfinished = await hasChanges();
      // A new order's state is unknown, so treat any unsubmitted order with items as unfinished.
      else unfinished = !order.state.startsWith("SUBMITTED") && order.orderLines.length > 0;
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load active order", err);
    }
  }

  // Basket edits don't change the URL, so check again shortly after the user clicks or types.
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 1500);
  }
  document.addEventListener("click", scheduleRefresh, true);
  document.addEventListener("change", scheduleRefresh, true);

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
  // explains why it appeared. Also shown after a while without activity.
  async function explain() {
    if (!dialog) {
      dialog = ahe.dialog("Your order isn't finished");
      // The tab title says it too, for when the user is in another tab.
      dialog.addEventListener("close", () => {
        if (document.title === TAB_TITLE) document.title = pageTitle;
      });
    }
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
    if (!dialog.open) {
      pageTitle = document.title;
      document.title = TAB_TITLE;
      dialog.showModal();
    }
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

  // A reminder when the page sits unused, e.g. the user walked away mid-order.
  for (const type of ["pointerdown", "pointermove", "keydown", "scroll"]) {
    addEventListener(
      type,
      () => {
        lastActivity = Date.now();
        shownWhileIdle = false;
      },
      { capture: true, passive: true },
    );
  }
  setInterval(async () => {
    if (shownWhileIdle || Date.now() - lastActivity < IDLE_MS) return;
    shownWhileIdle = true;
    if (dialog?.open) return;
    await refresh(); // The order may have been finished in another tab.
    if (unfinished) explain();
  }, 30 * 1000);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });

  refresh();
})();
