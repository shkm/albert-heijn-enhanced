// All styling is in compact-footer.css, scoped to this class so turning the feature off undoes it.
(async () => {
  if (!(await ahe.isEnabled("compact-footer"))) return;
  document.documentElement.classList.add("ahe-compact-footer");
})();
