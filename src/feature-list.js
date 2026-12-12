// Shown on the options page. Each id matches a file in src/features. splitFrom: the feature this
// one was part of; until it's set itself, it follows that feature's setting.
const FEATURES = [
  {
    id: "order-status",
    description: "Shows each order's status (submitted, not finished, empty), item count and total on its card.",
  },
  {
    id: "order-card-details",
    splitFrom: "order-status",
    description:
      "When no order is open for changes, also shows on each upcoming order card the edit " +
      "deadline, how far a Bezorgbundel order is below the €45 minimum, and the first few products.",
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
      "Asks for confirmation when you leave ah.nl while an order has unfinished changes, and if " +
      "you stay, explains which order, what changed and the deadline.",
  },
  {
    id: "idle-reminder",
    splitFrom: "leave-warning",
    description:
      "When ah.nl has been unused for 3 minutes while an order has unfinished changes, shows " +
      "which order, what changed and the deadline, and puts it in the tab title.",
  },
  {
    id: "order-switcher",
    description:
      "While you change an order, adds a \"Your orders\" button to the header that lists your " +
      "upcoming orders and switches to another one, optionally adding what you added to the other order.",
  },
  {
    id: "bonus-box",
    description:
      "On the Mijn Bonus Box page, also shows the deals you haven't activated yet for the week " +
      "of the order you're changing, and how many picks are left.",
  },
  {
    id: "bonus-box-activate",
    splitFrom: "bonus-box",
    description:
      "Adds an Activate button to those deals. Needs a one-time login with AH's app login, " +
      "because AH only lets its app activate deals.",
  },
];

// Features are on unless turned off, so new features start enabled. `options` holds the stored
// feature:<id> values.
function featureEnabled(id, options) {
  const own = options[`feature:${id}`];
  if (own !== undefined) return own !== false;
  const parent = FEATURES.find((f) => f.id === id)?.splitFrom;
  return parent ? featureEnabled(parent, options) : true;
}
