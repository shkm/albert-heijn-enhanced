// All styling is in compact-product-page.css, scoped to this class so turning the feature off undoes it.
(async () => {
  if (!(await ahe.isEnabled("compact-product-page"))) return;
  document.documentElement.classList.add("ahe-compact-product-page");
})();
