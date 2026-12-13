// Runs at document_start, before core.js, so sections are hidden as they arrive instead of after
// the page loads. Sections without a data-testid are found by their title.
const HIDDEN_SECTIONS = [
  { id: "hide-onze-shops", heading: "Onze shops" },
  { id: "hide-marketing-carousel", testid: "marketing-carousel" },
  { id: "hide-recipe-lane", testid: "recipe-lane", frontPageOnly: true },
  { id: "hide-uitgebreid-shoppen", heading: "Uitgebreid shoppen", frontPageOnly: true },
  { id: "hide-spotlights", testid: "spotlight-ahrms" },
  // Brand stories, donation lanes and themed lanes that AH places as full rows in the product grid.
  { id: "hide-grid-promos", selector: '[data-testid="product-results-products"] > [class*="_cmsContainer"]' },
  // Paid placements are ordinary product cards; only the "Advertentie" subtitle marks them.
  {
    id: "hide-sponsored-products",
    find: () =>
      [...document.querySelectorAll('[data-testid="product-card-subtitle"]')]
        .filter((subtitle) => subtitle.textContent.trim() === "Advertentie")
        .map((subtitle) => subtitle.closest('[class*="_productWrapper"], [class*="_cardContainer"]'))
        .filter(Boolean),
  },
  // Without the sidebar, these buttons are the only way down to a subcategory.
  { id: "hide-taxonomy-buttons", testid: "product-results-taxonomy-buttons", needs: "products-menu" },
];

(async () => {
  const options = await chrome.storage.sync.get(null);
  const enabled = HIDDEN_SECTIONS.filter(
    ({ id, needs }) => featureEnabled(id, options) && (!needs || featureEnabled(needs, options)),
  );
  if (!enabled.length) return;

  function sectionsOf({ testid, selector, find, heading }) {
    if (testid) return [...document.querySelectorAll(`[data-testid="${testid}"]`)];
    if (selector) return [...document.querySelectorAll(selector)];
    if (find) return find();
    return [...document.querySelectorAll("h1, h2, h3")]
      .filter((h) => h.textContent.trim() === heading)
      // The section is the nearest AH grid around the title; its class names are hashed.
      .map((h) => h.closest('[class*="_direction-"]'))
      .filter(Boolean);
  }

  function hide() {
    for (const section of enabled) {
      if (section.frontPageOnly && location.pathname !== "/") continue;
      for (const el of sectionsOf(section)) {
        // Each section has its own wrapper with spacing; hide that too.
        const target = el.parentElement.childElementCount === 1 ? el.parentElement : el;
        target.style.display = "none";
      }
    }
  }

  hide();
  let frame = 0;
  new MutationObserver(() => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      hide();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
