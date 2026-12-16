# Albert Heijn Enhanced

Browser extension that removes junk from the AH site and makes it more usable.

- `compact-navigation`: the header at the top of every page is about 30% less tall (smaller
  logo, search bar and padding; the top bar stays). Only in windows 1024px and wider, where AH
  shows its desktop header.
- `compact-footer`: the footer at the bottom of every page is much less tall: links in each
  column wrap side by side, text is smaller and the social, legal and logo rows share space.
  Only in windows 1024px and wider; below that AH folds the columns into accordions.
- `order-status`: order cards show their status (submitted, not finished, empty), item count
  and total.
- `order-card-details`: when no order is open for changes, upcoming order cards also show the
  edit deadline, how far a Bezorgbundel order is below the €45 minimum, and the first few
  products.
- `basket-changes`: while you change an order, the winkelmandje shows what you added, removed
  and changed since you submitted it (as +1, −2, ...), and the price difference. The leave
  and idle panels and "Your orders" list changes the same way. This needs
  ah.nl to have been opened with the extension while the order was still submitted: the
  extension saves a copy then. Nothing is shown if the submitted order was empty, such as a new
  Bezorgbundel order.
- `compact-basket`: product lines in the winkelmandje are about 40% shorter (smaller image, less
  padding), so more fit on screen.
- `leave-warning`: leaving ah.nl (closing the tab, going to another site) asks for confirmation
  while an order has unfinished changes. Moving around ah.nl, including to checkout, doesn't.
  Back, forward and reload only count as staying on ah.nl when done with the keyboard or mouse
  buttons: the browser's toolbar buttons and trackpad swipes look the same as leaving.
  Browsers don't let sites change that popup's text, so if you choose to stay, a panel says
  which orders aren't finished (including ones AH left open when you opened another), what
  changed and when the deadline is.
- `idle-reminder`: the same panel shows when ah.nl has been unused for 3 minutes with unfinished
  changes. While it shows, the tab is titled "⚠️ Order not finished".
- `order-switcher`: replaces AH's "Online bestellen" in the header, which ah.nl removes while you
  change an order, with an "Orders" link that is always there and opens a list of upcoming
  orders. With an order open, the list
  switches to another one: switching drops the current order's changes, or adds what you added
  to the other order on top of what it has (needs the same saved copy as above). Removed or
  lowered products aren't moved. With no order open, it links through to AH's page.
- `bonus-box`: the Mijn Bonus Box page (`/bonus/bonusbox`) only lists deals you activated in the
  app. Below them, the extension lists the ones you haven't activated yet, for the week of the
  order you're changing (or the current week if none is open), with how many picks are left.
- `bonus-box-activate`: each of those deals gets an Activate button, which asks first:
  activating can't be undone. AH only lets its app activate deals, so the first time, the
  extension opens AH's app login in a tab and you log in once. It keeps the app's login token in
  the browser's extension storage; the options page can forget it.
- `products-menu`: pages under Producten get a sidebar with the product categories, with AH's
  images. Each one expands to its subcategories, and the tree opens to the current page's
  category. In windows narrower than 1100px it is collapsed behind a Categories button at the
  bottom left. AH only puts these on its category pages, so the extension reads them from there
  in the background, one page at a time: the first two levels after a page loads, the next
  level when you open one. They are kept for a day.
- `breadcrumb-menus`: hovering over or focusing a breadcrumb (Producten or a category) shows the
  categories under it, the one on the current path in bold. It shares the loaded categories
  with `products-menu`, but works without it; it loads the levels of the current path in the
  background.
- `persistent-filters`: the filters you pick stay picked (diet, allergy, quick filters such as
  Bonus, and the other filter facets; not sorting or search): clicking a category link applies
  the ones you picked before, skipping those the category doesn't offer. AH combines filters
  with AND, so picking several can still leave few or no products.
- `compact-filters`: the filter buttons above the products are smaller, so they take about half
  the height.
- `compact-products`: the product cards are smaller (smaller image, text and spacing), so a
  wide window shows 7 per row instead of 5, and each card is about 20% shorter. Also on search
  results and the Bonus page (5 per row instead of 4). Narrow windows, where AH lists the
  products one per line, are left alone.
- `compact-category-header`: the title of category pages is smaller and the subcategory buttons
  show their image beside the name instead of above it, so the products start about 160px
  higher.
- `compact-product-page`: on a product's own page the image is 360px wide instead of about 40%
  of the page, and the details beside it use the freed width. Below 1000px, where AH puts the
  image above the details, only the spacing changes.

- `hide-onze-shops`, `hide-marketing-carousel`, `hide-recipe-lane`, `hide-uitgebreid-shoppen`,
  `hide-spotlights`: hide those sections. "Onze shops", the marketing carousel and the
  spotlights (ads between products) are hidden on every page; the rest only on the front page.
  Off by default.
- `hide-grid-promos`: hides the rows AH's CMS places between products on product pages, such as
  a brand's story with its products or a lane of donations. Off by default.
- `hide-sponsored-products`: hides product cards marked "Advertentie". AH marks these only with
  that subtitle text. Off by default.
- `hide-taxonomy-buttons`: hides the subcategory buttons at the top of category pages, but only
  while `products-menu` is on: without its sidebar they are the only way to a subcategory. Off
  by default.
  Each feature can be turned on or off in the extension's options. A feature split off from
  another follows that one's setting until you change it.

## Adding a feature

Add `src/features/<id>.js`, start it with `if (!(await ahe.isEnabled("<id>"))) return;`, list it
in `manifest.json` after `src/core.js` (`src/feature-list.js` loads earlier, at document_start),
and describe it in `src/feature-list.js` with a
`category`. Add `off: true` to start it disabled. When splitting a feature in two, give the new
one `splitFrom: "<old id>"` there. To hide another section, add it to `HIDDEN_SECTIONS` in
`src/features/hide-sections.js` instead of adding a file.

## Install

Chrome: `chrome://extensions` → Developer mode → Load unpacked → this folder.

Firefox: `about:debugging` → This Firefox → Load Temporary Add-on → `manifest.json`.
