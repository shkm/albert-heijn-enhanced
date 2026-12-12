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
    description: "Asks for confirmation when you leave ah.nl while an order has unfinished changes.",
  },
];
