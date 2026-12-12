(async () => {
  if (!(await ahe.isEnabled("persistent-filters"))) return;

  const PARAMS = ["Dieet", "Allergie"];

  const values = (url, param) => url.searchParams.get(param)?.split(",").filter(Boolean) ?? [];

  let { filters = {} } = await chrome.storage.sync.get("filters");
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.filters) filters = changes.filters.newValue ?? {};
  });

  // Apply only what the user toggled, so saved values the current category doesn't offer stay.
  async function remember(before, after) {
    const next = { ...filters };
    for (const param of PARAMS) {
      const was = values(before, param);
      const now = values(after, param);
      const added = now.filter((v) => !was.includes(v));
      const removed = was.filter((v) => !now.includes(v));
      next[param] = [...new Set([...(next[param] ?? []), ...added])].filter((v) => !removed.includes(v));
    }
    await chrome.storage.sync.set({ filters: next });
  }

  // A value a category doesn't offer gives "Geen resultaten" (AH combines values with AND), so
  // read the offered ones from the Next.js data in the category's HTML.
  async function offered(url) {
    const html = (await (await fetch(url)).text()).replaceAll('\\"', '"');
    const options = {};
    for (const param of PARAMS) {
      const facet = html.match(new RegExp(`"paramName":"${param}"[^\\]]*`))?.[0] ?? "";
      options[param] = [...facet.matchAll(/"paramValue":"([^"]+)"/g)].map((m) => m[1]);
    }
    return options;
  }

  document.addEventListener(
    "click",
    async (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target.closest?.("a[href]");
      if (!link) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin || !/^\/producten\/\d+\//.test(url.pathname)) return;
      if (PARAMS.some((p) => url.searchParams.has(p))) return;
      if (!PARAMS.some((p) => filters[p]?.length)) return;

      e.preventDefault();
      e.stopPropagation();
      const options = await offered(url).catch(() => ({}));
      for (const param of PARAMS) {
        const wanted = (filters[param] ?? []).filter((v) => options[param]?.includes(v));
        if (wanted.length) url.searchParams.set(param, wanted.join(","));
      }
      location.assign(url);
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
