// All styling is in compact-filters.css, scoped to this class so turning the feature off undoes it.
(async () => {
  if (!(await ahe.isEnabled("compact-filters"))) return;
  document.documentElement.classList.add("ahe-compact-filters");
})();
