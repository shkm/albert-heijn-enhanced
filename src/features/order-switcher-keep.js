// Runs at document_start. AH's script removes its "Online bestellen" item once it sees an open
// order, often before order-switcher.js runs, so this keeps hold of the item the server sent.
// order-switcher.js puts a copy of it back, styled as AH's own.
globalThis.aheOrderLink = null;
{
  // order-switcher.css relabels the item "Orders" under this class, from the first paint.
  chrome.storage.sync.get(null).then((options) => {
    if (featureEnabled("order-switcher", options)) document.documentElement.classList.add("ahe-order-switcher");
  });

  const observer = new MutationObserver(() => {
    const item = document.querySelector('[data-testid="navigation-currentOrder"]');
    if (!item) return;
    // A reference, not a copy: the parser may still be adding the item's children.
    globalThis.aheOrderLink = item;
    observer.disconnect();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  addEventListener("DOMContentLoaded", () => observer.disconnect());
}
