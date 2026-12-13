// All styling is in compact-category-header.css, scoped to this class so turning the feature off undoes it.
(async () => {
  if (!(await ahe.isEnabled("compact-category-header"))) return;
  document.documentElement.classList.add("ahe-compact-category-header");
})();
