(async () => {
  if (!(await ahe.isEnabled("leave-warning"))) return;

  let unfinished = false;
  let goingToAh = false;
  let lastUrl = null;

  // beforeunload must decide at once, so keep the answer up to date.
  async function refresh() {
    lastUrl = location.href;
    try {
      unfinished = (await ahe.unfinishedWork()).any;
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load active order", err);
    }
  }

  // Basket edits don't change the URL.
  ahe.onBasketChange(refresh);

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

  // Browsers show their own fixed text in the leave popup. If the user clicks "Stay", the
  // panel explains why it appeared; if they leave, the page is gone and it does nothing.
  addEventListener("beforeunload", (e) => {
    if (!unfinished || goingToAh) return;
    e.preventDefault();
    ahe.showUnfinished();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });

  refresh();
})();
