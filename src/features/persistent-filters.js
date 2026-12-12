(async () => {
  if (!(await ahe.isEnabled("persistent-filters"))) return;
  await ahe.categories.ready;

  // Only MULTIPLE filters list several values, comma-separated. Others take one value, which can
  // hold a comma itself: a price range such as "[100,300)".
  function values(url, param, type) {
    const value = url.searchParams.get(param);
    if (!value) return [];
    return type === "MULTIPLE" ? value.split(",").filter(Boolean) : [value];
  }

  let { filters = {} } = await chrome.storage.sync.get("filters");
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.filters) filters = changes.filters.newValue ?? {};
  });

  const hasSaved = () => Object.values(filters).some((vs) => vs?.length);

  // Saved values the category offers, by param. A price range is any amount, not one of the
  // category's buckets, so it applies wherever the category has a price filter.
  function wanted(offered) {
    return Object.entries(offered).map(([param, { type, values: offeredValues }]) => {
      const saved = filters[param] ?? [];
      if (type === "RANGE") return [param, offeredValues.length ? saved : []];
      return [param, saved.filter((v) => offeredValues.includes(v))];
    });
  }

  // Apply only what the user toggled, so saved values the current category doesn't offer stay.
  async function remember(before, after) {
    const next = { ...filters };
    const offered = await ahe.categories.filters(after.pathname).catch(() => ({}));
    for (const [param, { type }] of Object.entries(offered)) {
      const was = values(before, param, type);
      const now = values(after, param, type);
      const added = now.filter((v) => !was.includes(v));
      const removed = was.filter((v) => !now.includes(v));
      if (!added.length && !removed.length) continue;
      next[param] =
        type === "MULTIPLE"
          ? [...new Set([...(next[param] ?? []), ...added])].filter((v) => !removed.includes(v))
          : now;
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
