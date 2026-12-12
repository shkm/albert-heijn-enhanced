(async () => {
  if (!(await ahe.isEnabled("persistent-filters"))) return;
  await ahe.categories.ready;

  const values = (url, param) => url.searchParams.get(param)?.split(",").filter(Boolean) ?? [];

  let { filters = {} } = await chrome.storage.sync.get("filters");
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.filters) filters = changes.filters.newValue ?? {};
  });

  const hasSaved = () => Object.values(filters).some((vs) => vs?.length);

  // Saved values that `offered` lists, by param. Params a category doesn't offer are left out.
  function wanted(offered) {
    return Object.keys(offered).map((param) => [param, (filters[param] ?? []).filter((v) => offered[param].includes(v))]);
  }

  // Apply only what the user toggled, so saved values the current category doesn't offer stay.
  async function remember(before, after) {
    const next = { ...filters };
    const offered = await ahe.categories.filters(after.pathname).catch(() => ({}));
    for (const param of Object.keys(offered)) {
      const was = values(before, param);
      const now = values(after, param);
      const added = now.filter((v) => !was.includes(v));
      const removed = was.filter((v) => !now.includes(v));
      if (!added.length && !removed.length) continue;
      next[param] = [...new Set([...(next[param] ?? []), ...added])].filter((v) => !removed.includes(v));
    }
    await chrome.storage.sync.set({ filters: next });
  }

  function categoryUrl(target) {
    const link = target.closest?.("a[href]");
    if (!link) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !/^\/producten\/\d+\//.test(url.pathname)) return;
    if (Object.keys(filters).some((p) => url.searchParams.has(p))) return;
    return url;
  }

  // Load a category's offered values before its link is clicked.
  for (const type of ["pointerover", "focusin"]) {
    document.addEventListener(
      type,
      (e) => {
        const url = hasSaved() && categoryUrl(e.target);
        if (url && !ahe.categories.knownFilters(url.pathname)) ahe.categories.filters(url.pathname).catch(() => {});
      },
      true,
    );
  }

  document.addEventListener(
    "click",
    async (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const url = hasSaved() && categoryUrl(e.target);
      if (!url) return;

      const known = ahe.categories.knownFilters(url.pathname);
      if (known && !wanted(known).some(([, vs]) => vs.length)) return;

      e.preventDefault();
      e.stopPropagation();
      const offered = known ?? (await ahe.categories.filters(url.pathname).catch(() => ({})));
      for (const [param, vs] of wanted(offered)) {
        if (vs.length) url.searchParams.set(param, vs.join(","));
      }
      window.dispatchEvent(new CustomEvent("ahe-navigate", { detail: url.pathname + url.search }));
    },
    true,
  );

  let last = new URL(location.href);
  ahe.watchPage(() => {
    const now = new URL(location.href);
    if (now.pathname === last.pathname) remember(last, now);
    last = now;
  });
})();
