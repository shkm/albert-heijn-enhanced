// All styling is in compact-products.css, scoped to this class so turning the feature off undoes it.
(async () => {
  if (!(await ahe.isEnabled("compact-products"))) return;
  document.documentElement.classList.add("ahe-compact-products");
})();
