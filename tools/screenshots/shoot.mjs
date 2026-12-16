// Screenshots of each feature, for the README. Uses Playwright's Chromium: Chrome itself no
// longer loads unpacked extensions from the command line.
//   node shoot.mjs open           start the browser; log in to ah.nl there and leave it open
//   node shoot.mjs [feature ...]  screenshot all features, or the ones named, in that browser
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const profile = fileURLToPath(new URL("profile", import.meta.url));
const outDir = `${root}docs/screenshots`;
const PORT = 9333;
const AH = "https://www.ah.nl";
const CATEGORY = `${AH}/producten/6401/groente-aardappelen`;

// Started as a plain browser, not by Playwright: AH's captcha rejects Playwright's automation
// flags. AH's login is a session cookie, so log in and shoot in the same browser session.
if (process.argv[2] === "open") {
  const browser = spawn(
    chromium.executablePath(),
    [
      `--user-data-dir=${profile}`,
      `--disable-extensions-except=${root}`,
      `--load-extension=${root}`,
      `--remote-debugging-port=${PORT}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=1440,1000",
      `${AH}/mijn/dashboard`,
    ],
    { stdio: "ignore" },
  );
  await new Promise((resolve) => browser.on("exit", resolve));
  process.exit(0);
}

// In-page helpers, passed as source so they run as plain CDP evaluations (AH's CSP blocks eval).

// Blurs text that looks personal: postcodes, street addresses (such as your store's), email
// addresses, phone numbers. Blurs the whole line, which may hold the city in another element.
const blurPersonal = () => {
  const personal =
    /\b\d{4} ?[A-Z]{2}\b|[a-z](straat|weg|laan|plein|singel|gracht|kade|dijk|dreef|hof|markt) \d+|[\w.+-]+@[\w-]+\.[a-z]{2,}|(\+31|\b0)6[ -]?\d{8}/i;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    if (!personal.test(walker.currentNode.data)) continue;
    let el = walker.currentNode.parentElement;
    if (getComputedStyle(el).display === "inline") el = el.parentElement;
    el.style.filter = "blur(6px)";
  }
};

// Scrolls to `at` (a selector), or the first element `find` returns if there is none, or nowhere
// if `at` is false. Returns false when `find` finds nothing visible.
const scrollToTargets = (find, at) => {
  const els = find().filter((el) => el?.getClientRects().length);
  if (!els.length) return false;
  const target = at === false ? null : at ? document.querySelector(at) : els[0];
  if (target) {
    // Near the top, keep the page top. Otherwise leave room for AH's fixed header.
    const top = target.getBoundingClientRect().top + scrollY;
    scrollTo(0, top < 600 ? 0 : top - 220);
  }
  return true;
};

// The area around everything `find` returns, with a margin of `PAD` plus `more` on each side,
// kept inside the window.
const cropOf = (find, PAD, more) => {
  const rects = find()
    .filter((el) => el?.getClientRects().length)
    .map((el) => el.getBoundingClientRect());
  const m = { top: 0, right: 0, bottom: 0, left: 0, ...more };
  const left = Math.max(Math.min(...rects.map((r) => r.left)) - PAD - m.left, 0);
  const top = Math.max(Math.min(...rects.map((r) => r.top)) - PAD - m.top, 0);
  const right = Math.min(Math.max(...rects.map((r) => r.right)) + PAD + m.right, document.documentElement.clientWidth);
  const bottom = Math.min(Math.max(...rects.map((r) => r.bottom)) + PAD + m.bottom, innerHeight);
  return { x: left, y: top, width: right - left, height: bottom - top };
};

// Crosses out each element `find` returns: what a hide-* feature removes. Drawn on a layer over
// the page, so AH's layout doesn't change.
const crossOut = (find) => {
  const color = "#2dd4bf";
  for (const el of find().filter((el) => el?.getClientRects().length)) {
    const r = el.getBoundingClientRect();
    const cross = document.createElement("div");
    Object.assign(cross.style, {
      position: "fixed",
      left: `${r.left}px`,
      top: `${r.top}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
      background: "rgb(0 0 0 / 0.25)",
      pointerEvents: "none",
      zIndex: 2147483647,
    });
    cross.innerHTML =
      `<svg width="100%" height="100%" preserveAspectRatio="none" style="display:block">` +
      `<line x1="0" y1="0" x2="100%" y2="100%" stroke="${color}" stroke-width="2" />` +
      `<line x1="100%" y1="0" x2="0" y2="100%" stroke="${color}" stroke-width="2" /></svg>`;
    document.body.append(cross);
  }
};

const all = (selector) => `() => [...document.querySelectorAll(${JSON.stringify(selector)})]`;
const testid = (id) => all(`[data-testid="${id}"]`);
const heading = (text) =>
  `() => [...document.querySelectorAll("h1, h2, h3")].filter((h) => h.textContent.trim() === "${text}")` +
  `.map((h) => h.closest('[class*="_direction-"]')).filter(Boolean)`;
// The first two rows of the product grid in a row without ads: no "Advertentie" card and no
// promo block or spotlight, which other features hide.
const adFreeRows = `() => {
  const rows = new Map();
  for (const el of document.querySelector('[data-testid="product-results-products"]')?.children ?? []) {
    if (!el.getClientRects().length) continue;
    const top = Math.round(el.getBoundingClientRect().top + scrollY);
    rows.set(top, [...(rows.get(top) ?? []), el]);
  }
  const isAd = (el) =>
    !el.matches('[class*="_productWrapper"]') ||
    [...el.querySelectorAll('[data-testid="product-card-subtitle"]')].some((s) => s.textContent.trim() === "Advertentie");
  const clean = [...rows.values()].map((row) => (row.some(isAd) ? null : row));
  for (let i = 0; i + 1 < clean.length; i++) if (clean[i] && clean[i + 1]) return [...clean[i], ...clean[i + 1]];
  return [];
}`;

// Each upcoming order card that holds one of `selector`.
const orderCards = (selector) =>
  `() => [...document.querySelectorAll('a[data-testid^="open-order"]')].filter((a) => a.querySelector(${JSON.stringify(selector)}))`;

const adCards =
  `() => [...document.querySelectorAll('[data-testid="product-card-subtitle"]')]` +
  `.filter((s) => s.textContent.trim() === "Advertentie")` +
  `.map((s) => s.closest('[class*="_productWrapper"], [class*="_cardContainer"]')).filter(Boolean)`;

// The product grid's first row with an ad: the ads among the regular products.
const firstAdRow = `() => {
  const ad = (${adCards})().find((el) => el.getClientRects().length);
  if (!ad) return [];
  const top = Math.round(ad.getBoundingClientRect().top);
  return [...ad.parentElement.children].filter(
    (el) => el.getClientRects().length && Math.round(el.getBoundingClientRect().top) === top,
  );
}`;

// One entry per feature. Only that feature is on, plus the ones in `needs`. hide-* features are
// shot with the feature off, with what they remove crossed out.
//   crop: in-page source of a function returning the elements to show; the shot is cropped to
//     them. Without it, the whole window is shot.
//   at: selector to scroll to instead of the first of those. stay: don't scroll.
//   ready: selector that shows the feature has run. act: interaction before the shot.
//   needsOrder: an order must be open for changes.
const SHOTS = [
  {
    feature: "compact-navigation",
    url: AH,
    ready: ".ahe-compact-navigation",
    crop: all('[class*="_bar"]:has(> [data-testid="top-bar-links"]), nav[class*="_container"]:has([data-testid="nav-logo"])'),
    pad: 0, // AH's delivery banner sits right above
    stay: true,
  },
  { feature: "compact-footer", url: AH, ready: ".ahe-compact-footer", crop: all("footer") },
  { feature: "order-status", url: `${AH}/mijnbestellingen`, ready: ".ahe-status", crop: orderCards(".ahe-status") },
  {
    feature: "order-card-details",
    url: `${AH}/mijnbestellingen`,
    ready: ".ahe-details",
    crop: orderCards(".ahe-details"),
  },
  // With no order open, the link goes straight to AH's page and there is no list to show.
  {
    feature: "order-switcher",
    url: AH,
    needsOrder: true,
    ready: ".ahe-switch-nav",
    act: openOrderList,
    crop: all("dialog[open]"),
    pad: 16,
    stay: true,
  },
  {
    feature: "leave-warning",
    url: `${AH}/mijnlijst`,
    needsOrder: true,
    act: tryToLeave,
    crop: all("dialog[open]"),
    pad: 16,
    stay: true,
  },
  // idle-reminder has no shot: it shows the same panel as leave-warning, after 3 idle minutes.
  { feature: "basket-changes", url: `${AH}/mijnlijst`, needsOrder: true, ready: ".ahe-diff", crop: all(".ahe-diff") },
  { feature: "compact-basket", url: `${AH}/mijnlijst`, ready: ".ahe-compact-basket" },
  // Also shows what bonus-box adds, so bonus-box has no shot of its own.
  {
    feature: "bonus-box-activate",
    needs: ["bonus-box"],
    url: `${AH}/bonus/bonusbox`,
    ready: ".ahe-bonus__activate",
    crop: all(".ahe-bonus"),
  },
  // With a bit of the page it sits beside.
  {
    feature: "products-menu",
    url: CATEGORY,
    ready: "#ahe-products li",
    crop: all("#ahe-products"),
    more: { top: 60, right: 260 },
    stay: true,
  },
  {
    feature: "breadcrumb-menus",
    url: CATEGORY,
    ready: ".ahe-breadcrumb-menus",
    act: focusBreadcrumb,
    crop: all('[data-testid="breadcrumb-nav"], .ahe-crumb-menu'),
    pad: 20, // more would show a sliver of the header above
    stay: true,
  },
  {
    feature: "compact-filters",
    url: CATEGORY,
    ready: ".ahe-compact-filters",
    crop: testid("product-results-quick-filter-lane"),
    pad: 16,
  },
  {
    feature: "compact-products",
    url: CATEGORY,
    ready: ".ahe-compact-products",
    crop: adFreeRows,
  },
  {
    feature: "compact-category-header",
    url: CATEGORY,
    ready: ".ahe-compact-category-header",
    crop: all(
      '[data-testid="category-results-page"] > [data-testid="breadcrumb-nav"], ' +
        '[data-testid="product-results-brand-title"], [data-testid="product-results-taxonomy-buttons"]',
    ),
    stay: true,
  },
  {
    feature: "compact-product-page",
    url: firstProduct,
    ready: ".ahe-compact-product-page",
  },
  { feature: "hide-onze-shops", url: AH, crop: heading("Onze shops") },
  { feature: "hide-marketing-carousel", url: AH, crop: testid("marketing-carousel") },
  { feature: "hide-recipe-lane", url: AH, crop: testid("recipe-lane") },
  { feature: "hide-uitgebreid-shoppen", url: AH, crop: heading("Uitgebreid shoppen") },
  { feature: "hide-spotlights", url: CATEGORY, crop: testid("spotlight-ahrms") },
  {
    feature: "hide-grid-promos",
    url: `${AH}/producten/20885/fruit-verse-sappen`,
    crop: all('[data-testid="product-results-products"] > [class*="_cmsContainer"]'),
  },
  {
    feature: "hide-sponsored-products",
    url: `${AH}/zoeken?query=chips`,
    crop: firstAdRow,
    cross: adCards,
  },
  // The feature only hides these while products-menu is on: without its sidebar they're the only
  // way to a subcategory.
  {
    feature: "hide-taxonomy-buttons",
    needs: ["products-menu"],
    url: CATEGORY,
    crop: testid("product-results-taxonomy-buttons"),
  },
];

async function openOrderList(page) {
  await page.click(".ahe-switch-nav a");
  await page.waitForSelector("dialog[open]");
}

// Chrome's leave popup isn't part of the page; dismissing it is "Stay", which shows the panel.
async function tryToLeave(page) {
  await page.mouse.click(5, 300); // beforeunload only fires after the user has interacted
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.evaluate(() => location.assign("https://example.com/")).catch(() => {});
  await page.waitForSelector("dialog[open]", { timeout: 15000 }); // loads the orders first
}

// The menu opens on hover or focus. Focus can't be lost to the mouse.
async function focusBreadcrumb(page) {
  await page.focus('[data-testid="breadcrumb-nav-link"][href="/producten"]');
  await page.waitForSelector(".ahe-crumb-menu a", { state: "visible" });
}

async function firstProduct(page) {
  await page.goto(CATEGORY);
  const link = await page.waitForSelector('a[href^="/producten/product/"]');
  return AH + (await link.getAttribute("href"));
}

async function hasOpenOrder(page) {
  const res = await page.evaluate(() =>
    fetch("/gql", {
      method: "POST",
      headers: { "content-type": "application/json", "x-client-name": "ah-orders", "x-client-platform-type": "Web" },
      body: JSON.stringify({ query: "query { order { id } }" }),
    }).then((r) => r.json()),
  );
  return res.data?.order != null;
}

// Every feature off except the shot's own (if `on`) and the ones it needs. Also clears saved
// state such as remembered filters.
async function setFeatures(optionsPage, features, shot, on) {
  const values = Object.fromEntries(features.map((f) => [`feature:${f.id}`, false]));
  for (const id of shot.needs ?? []) values[`feature:${id}`] = true;
  values[`feature:${shot.feature}`] = on;
  await optionsPage.evaluate(async (v) => {
    await chrome.storage.sync.clear();
    await chrome.storage.sync.set(v);
  }, values);
}

// Reloads the extension, so it runs the current source, and returns its options page. Through
// chrome://extensions: chrome.runtime.reload() disables an extension loaded from the command line
// unless Developer mode is on.
async function reloadExtension(context) {
  const page = await context.newPage();
  await page.goto("chrome://extensions");
  const id = await page.evaluate(async () => {
    const list = document.querySelector("extensions-manager").shadowRoot.querySelector("extensions-item-list");
    const { id } = [...list.shadowRoot.querySelectorAll("extensions-item")].find(
      (i) => i.data.name === "Albert Heijn Enhanced",
    ).data;
    await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
    await chrome.developerPrivate.reload(id, { failQuietly: true });
    return id;
  });
  await page.waitForTimeout(1500);
  await page.goto(`chrome-extension://${id}/src/options.html`);
  return page;
}

async function shoot(page, shot) {
  const url = typeof shot.url === "function" ? await shot.url(page) : shot.url;
  await page.goto(url, { waitUntil: "load" });
  // Like overlay scrollbars, which only show while scrolling: tidier in a still image.
  await page.addStyleTag({ content: "* { scrollbar-width: none !important; }" });
  if (shot.ready) await page.waitForSelector(shot.ready, { timeout: 20000 });
  await page.waitForTimeout(2500); // let AH and the extension finish rendering
  if (shot.act) await shot.act(page);

  if (shot.crop) {
    const at = shot.stay ? false : (shot.at ?? null);
    if (!(await page.evaluate(`(${scrollToTargets})(${shot.crop}, ${JSON.stringify(at)})`))) return { missing: true };
  }
  await page.waitForTimeout(800); // content that loads on scroll can move things
  if (shot.feature.startsWith("hide-")) await page.evaluate(`(${crossOut})(${shot.cross ?? shot.crop})`);
  await page.evaluate(`(${blurPersonal})()`);

  const path = `${outDir}/${shot.feature}.png`;
  const clip = shot.crop
    ? await page.evaluate(`(${cropOf})(${shot.crop}, ${shot.pad ?? 48}, ${JSON.stringify(shot.more ?? {})})`)
    : undefined;
  await page.screenshot({ path, scale: "css", clip });
  return { path };
}

const source = await readFile(`${root}src/feature-list.js`, "utf8");
const features = new Function(`${source}; return FEATURES;`)();

const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !SHOTS.some((s) => s.feature === id));
if (unknown.length) throw new Error(`No shot for: ${unknown.join(", ")}`);

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => {
  throw new Error("No browser to attach to. Run `node shoot.mjs open` and log in first.");
});
const context = browser.contexts()[0];
const optionsPage = await reloadExtension(context);
const page = await context.newPage();
await page.setViewportSize({ width: 1440, height: 900 });
await mkdir(outDir, { recursive: true });

await page.goto(AH);
const orderOpen = await hasOpenOrder(page);
const skipped = [];

for (const shot of SHOTS.filter((s) => !wanted.length || wanted.includes(s.feature))) {
  if (shot.needsOrder && !orderOpen) {
    skipped.push(`${shot.feature}: needs an order open for changes`);
    continue;
  }
  console.log(shot.feature);
  try {
    await setFeatures(optionsPage, features, shot, !shot.feature.startsWith("hide-"));
    const result = await shoot(page, shot);
    if (result.missing) skipped.push(`${shot.feature}: nothing to show on ${page.url()}`);
    else console.log(`  ${result.path}`);
  } catch (err) {
    skipped.push(`${shot.feature}: ${err.message.split("\n")[0]}`);
  }
}

// Back to defaults, so the browser behaves normally afterwards.
await optionsPage.evaluate(() => chrome.storage.sync.clear());
await page.close();
await optionsPage.close();
await browser.close();
if (skipped.length) console.log(`\nSkipped:\n  ${skipped.join("\n  ")}`);
