// A reminder when ah.nl sits unused with an unfinished order, e.g. the user walked away
// mid-order.
(async () => {
  if (!(await ahe.isEnabled("idle-reminder"))) return;

  const IDLE_MS = 3 * 60 * 1000;
  let lastActivity = Date.now();
  let shown = false;

  for (const type of ["pointerdown", "pointermove", "keydown", "scroll"]) {
    addEventListener(
      type,
      () => {
        lastActivity = Date.now();
        shown = false;
      },
      { capture: true, passive: true },
    );
  }

  setInterval(async () => {
    if (shown || Date.now() - lastActivity < IDLE_MS) return;
    shown = true;
    if (ahe.unfinishedDialog?.open) return;
    try {
      // Checked now, not earlier: the order may have been finished in another tab.
      if ((await ahe.unfinishedWork()).any) ahe.showUnfinished();
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load active order", err);
    }
  }, 30 * 1000);
})();
