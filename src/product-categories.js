// The product category tree, for products-menu and breadcrumb-menus. AH renders categories on
// the server and no client query returns them, so each level is read from its page's HTML. That
// takes about a second per page, so levels are kept for a day.
(() => {
  const DAY = 24 * 60 * 60 * 1000;
  const loading = new Map();
  let cache = {};

  const idOf = (href) => href.match(/^\/producten\/(\d+)\//)?.[1];

  // /producten has a card per top-level category, a category page a button per subcategory.
  // Both also link to things that aren't categories, such as "Eerder gekocht".
  async function fetchChildren(href) {
    const res = await fetch(href, { credentials: "include" });
    if (!res.ok) throw new Error(`${href}: ${res.status}`);
    const doc = new DOMParser().parseFromString(await res.text(), "text/html");
    const links = doc.querySelectorAll(
      '[data-testid="taxonomy-card-link"], [data-testid="product-results-taxonomy-button"] a',
    );
    return [...links]
      .map((a) => ({
        href: a.getAttribute("href"),
        name: a.textContent.trim(),
        image: a.querySelector("img")?.getAttribute("src") ?? null,
      }))
      .filter((c) => idOf(c.href) && c.name);
  }

  // The categories under `href` if loaded in the last day, else undefined.
  function known(href) {
    const entry = cache[href];
    return entry && Date.now() - entry.at < DAY ? entry.children : undefined;
  }

  function children(href) {
    const hit = known(href);
    if (hit) return Promise.resolve(hit);
    if (!loading.has(href)) {
      const promise = fetchChildren(href)
        .then((list) => {
          const now = Date.now();
          cache = Object.fromEntries(Object.entries(cache).filter(([, e]) => now - e.at < DAY));
          cache[href] = { at: now, children: list };
          chrome.storage.local.set({ productCategories: cache });
          return list;
        })
        .finally(() => loading.delete(href));
      loading.set(href, promise);
    }
    return loading.get(href);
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

  ahe.categories = { ready, idOf, known, children, preload, currentPath };
})();
