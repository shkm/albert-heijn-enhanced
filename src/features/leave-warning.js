(async () => {
  if (!(await ahe.isEnabled("leave-warning"))) return;

  let unfinished = false;
  let lastUrl = null;
  // When something last said the page is about to go to another ah.nl page.
  let stayingAt = -Infinity;
  const staying = () => (stayingAt = performance.now());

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
  // beforeunload. For links and scripts, the navigate event fires first and tells us where to.
  navigation.addEventListener("navigate", (e) => {
    if (new URL(e.destination.url).origin === location.origin) staying();
  });
  navigation.addEventListener("navigatesuccess", () => {
    if (location.href !== lastUrl) refresh();
  });

  // Back, forward and reload fire beforeunload before the navigate event, or without one. Catch
  // their keys and mouse buttons. navigation.entries() only lists this site's history entries.
  const index = () => navigation.currentEntry.index;
  const canGo = (step) => index() + step >= 0 && index() + step < navigation.entries().length;
  addEventListener(
    "keydown",
    (e) => {
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === "F5" || (mod && e.key.toLowerCase() === "r")) staying();
      const back = (e.altKey || e.metaKey) && (e.key === "ArrowLeft" || e.key === "[");
      const forward = (e.altKey || e.metaKey) && (e.key === "ArrowRight" || e.key === "]");
      if ((back && canGo(-1)) || (forward && canGo(1))) staying();
    },
    true,
  );
  addEventListener(
    "mouseup",
    (e) => {
      if ((e.button === 3 && canGo(-1)) || (e.button === 4 && canGo(1))) staying();
    },
    true,
  );

  // Browsers show their own fixed text in the leave popup. If the user clicks "Stay", the
  // panel explains why it appeared; if they leave, the page is gone and it does nothing.
  addEventListener("beforeunload", (e) => {
    if (!unfinished || performance.now() - stayingAt < 1000) return;
    e.preventDefault();
    ahe.showUnfinished();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });

  refresh();
})();
