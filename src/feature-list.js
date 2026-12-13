// Shown on the options page, grouped by category. Most ids match a file in src/features; the
// hide-* ones all live in hide-sections.js. splitFrom: the feature this one was part of; until
// it's set itself, it follows that feature's setting. off: starts disabled.
const FEATURES = [
  {
    id: "compact-navigation",
    category: "General",
    description: "Makes the header at the top of every page less tall, so more of the page fits on screen.",
  },
  {
    id: "compact-footer",
    category: "General",
    description: "Makes the footer at the bottom of every page much less tall by putting its links side by side.",
  },
  {
    id: "order-status",
    category: "Orders",
    description: "Shows each order's status (submitted, not finished, empty), item count and total on its card.",
  },
  {
    id: "order-card-details",
    category: "Orders",
    splitFrom: "order-status",
    description:
      "When no order is open for changes, also shows on each upcoming order card the edit " +
      "deadline, how far a Bezorgbundel order is below the €45 minimum, and the first few products.",
  },
  {
    id: "order-switcher",
    category: "Orders",
    description:
      "Replaces \"Online bestellen\" in the header with an \"Orders\" link that opens a list of your " +
      "upcoming orders, and stays there while you change an order. From the list you can switch to another order, optionally " +
      "adding what you added to the other order.",
  },
  {
    id: "leave-warning",
    category: "Orders",
    description:
      "Asks for confirmation when you leave ah.nl while an order has unfinished changes, and if " +
      "you stay, explains which order, what changed and the deadline.",
  },
  {
    id: "idle-reminder",
    category: "Orders",
    splitFrom: "leave-warning",
    description:
      "When ah.nl has been unused for 3 minutes while an order has unfinished changes, shows " +
      "which order, what changed and the deadline, and puts it in the tab title.",
  },
  {
    id: "basket-changes",
    category: "Winkelmandje",
    description:
      "While you change an order, shows what you added, removed and changed since you " +
      "submitted it, and the price difference.",
  },
  {
    id: "compact-basket",
    category: "Winkelmandje",
    description: "Makes each product line in the winkelmandje shorter, so more fit on screen.",
  },
  {
    id: "bonus-box",
    category: "Bonus Box",
    description:
      "On the Mijn Bonus Box page, also shows the deals you haven't activated yet for the week " +
      "of the order you're changing, and how many picks are left.",
  },
  {
    id: "bonus-box-activate",
    category: "Bonus Box",
    splitFrom: "bonus-box",
    description:
      "Adds an Activate button to those deals. Needs a one-time login with AH's app login, " +
      "because AH only lets its app activate deals.",
  },
  {
    id: "products-menu",
    category: "Producten",
    description:
      "Adds a sidebar to the Producten pages that lists the product categories, opened to the " +
      "category of the page you're on.",
  },
  {
    id: "breadcrumb-menus",
    category: "Producten",
    description:
      "Shows the categories under a breadcrumb when you hover over it, so you can go to " +
      "another category without going back first.",
  },
  {
    id: "persistent-filters",
    category: "Producten",
    description:
      "Remembers the filters you pick, such as diet, allergy and quick filters, and applies them " +
      "when you open another category, where it offers them.",
  },
  {
    id: "compact-filters",
    category: "Producten",
    description: "Makes the filter buttons above the products smaller, so they take less space.",
  },
  {
    id: "compact-products",
    category: "Producten",
    description: "Makes the product cards smaller, so more products fit on screen.",
  },
  {
    id: "compact-category-header",
    category: "Producten",
    description:
      "Makes the title and subcategory buttons at the top of category pages smaller, so the " +
      "products start higher.",
  },
  {
    id: "compact-product-page",
    category: "Producten",
    description: "Makes the image on a product's own page smaller, so its details get more room.",
  },
  {
    id: "hide-onze-shops",
    category: "Hide sections",
    off: true,
    description: "Hides the \"Onze shops\" section, on every page.",
  },
  {
    id: "hide-marketing-carousel",
    category: "Hide sections",
    off: true,
    description: "Hides the big banner carousel at the top of pages such as the front page and Bonus.",
  },
  {
    id: "hide-recipe-lane",
    category: "Hide sections",
    off: true,
    description: "Hides the recipes lane on the front page.",
  },
  {
    id: "hide-uitgebreid-shoppen",
    category: "Hide sections",
    off: true,
    description: "Hides the \"Uitgebreid shoppen\" section on the front page.",
  },
  {
    id: "hide-spotlights",
    category: "Hide sections",
    off: true,
    description: "Hides the spotlight ads between products on the product pages.",
  },
  {
    id: "hide-grid-promos",
    category: "Hide sections",
    off: true,
    description:
      "Hides the blocks between products on the product pages, such as brand stories and " +
      "donation lanes.",
  },
  {
    id: "hide-sponsored-products",
    category: "Hide sections",
    off: true,
    description: "Hides products marked \"Advertentie\" on the product and Bonus pages.",
  },
  {
    id: "hide-taxonomy-buttons",
    category: "Hide sections",
    off: true,
    description:
      "Hides the subcategory buttons at the top of category pages. Only while the products " +
      "sidebar (products-menu) is on, which lists them too.",
  },
];

// `options` holds the stored feature:<id> values.
function featureEnabled(id, options) {
  const own = options[`feature:${id}`];
  if (own !== undefined) return own !== false;
  const feature = FEATURES.find((f) => f.id === id);
  if (feature?.splitFrom) return featureEnabled(feature.splitFrom, options);
  return !feature?.off;
}
