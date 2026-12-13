// The product category tree, for products-menu and breadcrumb-menus. AH renders categories on
// the server and no client query returns them, so each level is read from its page's HTML. That
// takes about a second per page, so pages are kept for a day.
(() => {
  const DAY = 24 * 60 * 60 * 1000;
  const loading = new Map();
  let cache = {};

  const idOf = (href) => href.match(/^\/producten\/(\d+)\//)?.[1];

  // The JSON object that starts at `start` in `text`. Strings can hold brackets, such as the
  // price range "[0,100)", so they're skipped.
  function objectAt(text, start) {
    let depth = 0;
    let inString = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inString) {
        if (c === "\\") i++;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === "{" || c === "[") depth++;
      else if ((c === "}" || c === "]") && --depth === 0) return JSON.parse(text.slice(start, i + 1));
    }
  }

  // The filters a category offers (`{ paramName: { type, values } }`), from the Next.js data in
  // its HTML. Values without products are left out: one would give "Geen resultaten", since AH
  // combines filters with AND. Types are MULTIPLE, SINGLE and RANGE (price).
  function facetsIn(html) {
    // The data is a JS string literal inside the HTML; undo its escaping.
    const text = html.replaceAll('\\"', '"').replaceAll("\\\\", "\\");
    const start = text.indexOf('{"facets":[');
    if (start < 0) return {};
    let data;
    try {
      data = objectAt(text, start);
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not read filters", err);
      return {};
    }
    const facets = {};
    const add = (name, type, value, matches) => {
      const facet = (facets[name] ??= { type, values: [] });
      if (matches > 0 && !facet.values.includes(String(value))) facet.values.push(String(value));
    };
    for (const f of data?.facets ?? []) for (const o of f.options) add(f.paramName, f.type, o.paramValue, o.matches);
    for (const q of data?.quickFilters ?? []) add(q.paramName, q.facet?.type, q.paramValue, q.matches);
    return facets;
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
    const page = { children, facets: facetsIn(html) };
    if (isEmpty(page)) throw new Error(`${href}: no categories or filters, not a category page`);
    return page;
  }

  // Every category page has subcategories or filters. A page with neither is something else,
  // such as AH's "Access blocked" page, and would leave the menu empty for a day if kept.
  const isEmpty = (page) => !page.children?.length && !Object.keys(page.facets ?? {}).length;

  // The cache entry for `href` if loaded in the last day, else undefined.
  function fresh(href) {
    const entry = cache[href];
    return entry && Date.now() - entry.at < DAY && !isEmpty(entry) ? entry : undefined;
  }

  function known(href) {
    return fresh(href)?.children;
  }

  // Older entries have no `facets`, so they count as unknown.
  function knownFilters(href) {
    return fresh(href)?.facets;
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
    return load(href).then((page) => page.facets);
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
