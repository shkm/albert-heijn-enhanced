# Albert Heijn Enhanced

Browser extension that makes ah.nl less annoying.

- Order cards show their status (submitted, not finished, empty), item count and total.
- When no order is open for changes, upcoming order cards also show the edit deadline, a
  Bezorgbundel tag, how far a Bezorgbundel order is below the €45 minimum, and the first few
  products.
- While you change an order, the winkelmandje shows what you added, removed and changed since
  you submitted it, and the price difference. This needs ah.nl to have been opened with the
  extension while the order was still submitted: the extension saves a copy then. Nothing is
  shown if the submitted order was empty, such as a new Bezorgbundel order.
- Leaving ah.nl (closing the tab, going to another site) asks for confirmation while an order
  has unfinished changes. Moving around ah.nl, including to checkout, doesn't. Browsers don't
  let sites change that popup's text, so if you choose to stay, a panel says which order isn't
  finished, what changed and when the deadline is. The same panel shows when the page has been
  unused for 3 minutes. While it shows, the tab is titled "⚠️ Order not finished".
- While you change an order, ah.nl hides "Online bestellen". A "Your orders" button takes its
  place: it lists upcoming orders and switches to another one. Switching drops the current
  order's changes, or adds what you added to the other order on top of what it has (needs the
  same saved copy as above). Removed or lowered products aren't moved.
- Diet and allergy filters (Dieet, Allergie) stay picked: clicking a category link applies the
  ones you picked before, skipping those the category doesn't offer. AH combines filters with
  AND, so picking several can still leave few or no products.

Each feature can be turned off in the extension's options.

## Adding a feature

Add `src/features/<id>.js`, start it with `if (!(await ahe.isEnabled("<id>"))) return;`, list it
in `manifest.json` after `src/core.js`, and describe it in `src/feature-list.js`.

## Install

Chrome: `chrome://extensions` → Developer mode → Load unpacked → this folder.

Firefox: `about:debugging` → This Firefox → Load Temporary Add-on → `manifest.json`.
