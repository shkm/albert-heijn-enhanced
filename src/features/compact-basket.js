// All styling is in compact-basket.css, scoped to this class so turning the feature off undoes it.
(async () => {
  if (!(await ahe.isEnabled("compact-basket"))) return;
  document.documentElement.classList.add("ahe-compact-basket");
})();
