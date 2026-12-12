// Runs at document_start, so the page is laid out with room for the products-menu sidebar
// instead of moving over when it's added. products-menu.js keeps the class up to date after
// in-page navigation.
(async () => {
  if (!location.pathname.startsWith("/producten")) return;
  if (!featureEnabled("products-menu", await chrome.storage.sync.get(null))) return;
  document.documentElement.classList.add("ahe-products-page");
})();
