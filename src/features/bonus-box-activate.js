// Adds an Activate button to the deals bonus-box lists. AH only lets its app activate deals, so
// this goes through the app login in src/background.js.
(async () => {
  if (!(await ahe.isEnabled("bonus-box-activate"))) return;

  // externalId is the promotion's hqId, not its id.
  const ACTIVATE = `mutation aheActivateBonus($externalId: Int!, $startDate: String!) {
    bonusActivatePersonalPromotion(externalId: $externalId, startDate: $startDate) { status message }
  }`;

  const { el } = ahe;
  let dialog = null;
  // Set while waiting for the app login that src/background.js opens.
  let onLoggedIn = null;
  let onLoginFailed = null;

  chrome.runtime.onMessage.addListener((msg) => {
    if (!dialog?.open) return;
    if (msg.type === "ahe-app-logged-in") onLoggedIn?.();
    if (msg.type === "ahe-app-login-failed") onLoginFailed?.(msg.error);
  });

  function confirmActivate(deal, picksLeft) {
    dialog ??= ahe.dialog("Activate deal");
    const body = dialog.querySelector(".ahe-dialog__body");
    const show = (...nodes) => body.replaceChildren(...nodes);
    const close = ahe.button("Close", false, () => dialog.close());
    onLoggedIn = onLoginFailed = null;

    const askLogin = () => {
      show(
        el(
          "p",
          "ahe-dialog__note",
          "AH only lets its app activate deals. Log in once with your AH account in the tab that " +
            "opens; this page continues when you're done.",
        ),
        el(
          "div",
          "ahe-dialog__actions",
          ahe.button("Log in", true, () => {
            chrome.runtime.sendMessage({ type: "ahe-app-login" });
            show(el("p", "ahe-dialog__note", "Waiting for the login to finish…"), el("div", "ahe-dialog__actions", close));
          }),
          ahe.button("Cancel", false, () => dialog.close()),
        ),
      );
      onLoggedIn = activate;
      onLoginFailed = (error) =>
        show(el("p", "ahe-dialog__note", `The AH app login failed: ${error}`), el("div", "ahe-dialog__actions", close));
    };

    const activate = async () => {
      show(el("p", "ahe-dialog__note", "Activating…"));
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ahe-app-graphql",
          query: ACTIVATE,
          variables: { externalId: Number(deal.hqId), startDate: deal.periodStart },
        });
        if (res.needsLogin) return askLogin();
        if (res.error) throw new Error(res.error);
        const result = res.data.bonusActivatePersonalPromotion;
        if (result?.status !== "SUCCESS") throw new Error(result?.message ?? "no response");
        // AH's list of activated deals is rendered by the server, so reload to show it there.
        location.reload();
      } catch (err) {
        console.warn("[Albert Heijn Enhanced] could not activate deal", err);
        show(el("p", "ahe-dialog__note", `Could not activate ${deal.title}: ${err.message}`), el("div", "ahe-dialog__actions", close));
      }
    };

    show(
      el(
        "p",
        "ahe-dialog__note",
        `Activate ${deal.title}? This uses 1 of your ${picksLeft} remaining picks and can't be undone.`,
      ),
      el("div", "ahe-dialog__actions", ahe.button("Activate", true, activate), ahe.button("Cancel", false, () => dialog.close())),
    );
    dialog.showModal();
  }

  // bonus-box renders its cards after loading, so add buttons whenever new ones appear.
  function addButtons() {
    const section = document.querySelector(".ahe-bonus");
    const picksLeft = Number(section?.dataset.picksLeft);
    if (!(picksLeft > 0)) return;
    for (const card of section.querySelectorAll(".ahe-bonus__card:not(:has(.ahe-bonus__activate))")) {
      const button = ahe.button("Activate", false, () => confirmActivate({ ...card.dataset }, picksLeft));
      button.className = "ahe-bonus__activate";
      card.append(button);
    }
  }

  ahe.watchPage(addButtons, addButtons);
  addButtons();
})();
