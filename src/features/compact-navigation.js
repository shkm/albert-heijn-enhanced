// All styling is in compact-navigation.css, scoped to this class so turning the feature off undoes it.
(async () => {
  if (!(await ahe.isEnabled("compact-navigation"))) return;
  document.documentElement.classList.add("ahe-compact-navigation");
})();
