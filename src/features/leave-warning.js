(() => {
  const QUERY = `query aheActiveOrder { order { state orderLines { quantity } } }`;

  let unfinished = false;
  let goingToAh = false;
  let lastUrl = null;

  async function refresh() {
    lastUrl = location.href;
    try {
      const res = await fetch("/gql", {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          "x-client-name": "ah-orders",
          "x-client-platform-type": "Web",
        },
        body: JSON.stringify({ operationName: "aheActiveOrder", query: QUERY }),
      });
      const order = (await res.json()).data.order;
      // A new order's state is unknown, so treat any unsubmitted order with items as unfinished.
      unfinished =
        order != null &&
        (order.state === "REOPENED" ||
          (!order.state.startsWith("SUBMITTED") && order.orderLines.length > 0));
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load active order", err);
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
    if (unfinished && !goingToAh) e.preventDefault();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });

  refresh();
})();
