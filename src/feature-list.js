// Shown on the options page. Each id matches a file in src/features.
const FEATURES = [
  {
    id: "order-status",
    description:
      "Shows each order's status, item count and total on its card. When no order is open " +
      "for changes, also shows the edit deadline, how far a Bezorgbundel order is below the " +
      "€45 minimum, and the first few products.",
  },
  {
    id: "basket-changes",
    description:
      "While you change an order, shows what you added, removed and changed since you " +
      "submitted it, and the price difference.",
  },
  {
    id: "leave-warning",
    description:
      "Asks for confirmation when you leave ah.nl while an order has unfinished changes, and " +
      "if you stay or leave the page unused for 3 minutes, explains which order, what changed and " +
        "the deadline.",
  },
  {
    id: "order-switcher",
    description:
      "While you change an order, adds a \"Your orders\" button to the header that lists your " +
      "upcoming orders and switches to another one, optionally adding what you added to the other order.",
  },
  {
    id: "persistent-filters",
    description:
      "Remembers the diet and allergy filters you pick and applies them when you open another " +
      "category, where it offers them.",
  },
];
