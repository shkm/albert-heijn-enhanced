// The product category tree, for products-menu and breadcrumb-menus. AH renders categories on
// the server and no client query returns them, so each level is read from its page's HTML. That
// takes about a second per page, so pages are kept for a day.
(() => {
  const DAY = 24 * 60 * 60 * 1000;
  const loading = new Map();
  let cache = {};

  const idOf = (href) => href.match(/^\/producten\/(\d+)\//)?.[1];

  // The values a category offers for each filter (`{ paramName: [values] }`), from the Next.js
  // data in its HTML. Facets and quick filters both list their values after their paramName.
  // A value it doesn't offer gives "Geen resultaten" (AH combines values with AND).
  function offeredIn(html) {
    const text = html.replaceAll('\\"', '"');
    const offered = {};
    let name;
    for (const m of text.matchAll(/"paramName":"([^"]+)"|"paramValue":(?:"([^"]+)"|(true))/g)) {
      if (m[1]) {
        name = m[1];
        offered[name] ??= [];
      } else if (name) {
        offered[name].push(m[2] ?? "true");
      }
    }
    return offered;
  }

  // /producten has a card per top-level category, a category page a button per subcategory.
  // Both also link to things that aren't categories, such as "Eerder gekocht".
  async function fetchPage(href) {
    const res = await fetch(href, { credentials: "include" });
    if (!res.ok) throw new Error(`${href}: ${res.status}`);
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const links = doc.querySelectorAll(
      '[data-testid="taxonomy-card-link"], [data-testid="product-results-taxonomy-button"] a',
    );
    const children = [...links]
      .map((a) => ({
        href: a.getAttribute("href"),
        name: a.textContent.trim(),
        image: a.querySelector("img")?.getAttribute("src") ?? null,
      }))
      .filter((c) => idOf(c.href) && c.name);
    return { children, filters: offeredIn(html) };
  }

  // The cache entry for `href` if loaded in the last day, else undefined.
  function fresh(href) {
    const entry = cache[href];
    return entry && Date.now() - entry.at < DAY ? entry : undefined;
  }

  function known(href) {
    return fresh(href)?.children;
  }

  // Entries cached before filters were stored have no `filters`, so they count as unknown.
  function knownFilters(href) {
    return fresh(href)?.filters;
  }

  // One fetch per page at a time; both children() and filters() share it.
  function load(href) {
    if (!loading.has(href)) {
      const promise = fetchPage(href)
        .then((page) => {
          const now = Date.now();
          cache = Object.fromEntries(Object.entries(cache).filter(([, e]) => now - e.at < DAY));
          cache[href] = { at: now, ...page };
          chrome.storage.local.set({ productCategories: cache });
          return page;
        })
        .finally(() => loading.delete(href));
      loading.set(href, promise);
    }
    return loading.get(href);
  }

  function children(href) {
    const hit = known(href);
    if (hit) return Promise.resolve(hit);
    return load(href).then((page) => page.children);
  }

  function filters(href) {
    const hit = knownFilters(href);
    if (hit) return Promise.resolve(hit);
    return load(href).then((page) => page.filters);
  }

  // One page at a time, so it doesn't compete with AH's own requests. Takes { href } objects.
  async function preload(categories) {
    for (const { href } of categories) {
      await children(href).catch((err) => console.warn("[Albert Heijn Enhanced] could not preload categories", err));
    }
  }

  // Category links in AH's breadcrumbs, top level first. Product pages have them too.
  function currentPath() {
    const links = document.querySelectorAll('[data-testid="breadcrumb-nav-breadcrumbs"] a');
    return [...links].map((a) => a.getAttribute("href")).filter(idOf);
  }

  // Await before calling known().
  const ready = chrome.storage.local.get("productCategories").then(({ productCategories }) => {
    cache = productCategories ?? {};
  });

  ahe.categories = { ready, idOf, known, children, filters, knownFilters, preload, currentPath };
})();
