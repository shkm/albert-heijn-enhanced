// AH's product pages have no way to browse the categories. This shows them as a tree in a
// sidebar. Levels are loaded in the background before they're opened.
(async () => {
  if (!(await ahe.isEnabled("products-menu"))) return;

  const { el } = ahe;
  const { idOf, known, children, preload, currentPath } = ahe.categories;
  await ahe.categories.ready;
  let panel = null;
  let topList = null;
  let revealed = null;

  const isFilled = (list) => list.firstElementChild?.matches(".ahe-products__item");

  // Fills `list` with the categories under `href`, then preloads the level below them.
  async function fill(list, href) {
    if (!known(href)) list.replaceChildren(el("li", "ahe-products__note", "Loading…"));
    try {
      const categories = await children(href);
      list.replaceChildren(...categories.map(item));
      preload(categories);
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load categories", err);
      list.replaceChildren(el("li", "ahe-products__note", "Could not load categories."));
    }
  }

  // Categories known to have nothing below them get a spacer, so names still line up.
  const spacer = () => el("span", "ahe-products__toggle");

  function item({ href, name, image }) {
    const link = el("a", "ahe-products__link");
    link.href = href;
    if (image) {
      const img = el("img", "ahe-products__image");
      img.src = image;
      img.alt = "";
      img.loading = "lazy";
      link.append(img);
    }
    link.append(el("span", "", name));

    const li = el("li", "ahe-products__item");
    li.dataset.id = idOf(href);
    li.dataset.href = href;
    if (known(href)?.length === 0) {
      li.append(el("div", "ahe-products__row", spacer(), link));
      return li;
    }
    const toggle = el("button", "ahe-products__toggle", ahe.icon("caretRight"));
    toggle.type = "button";
    toggle.setAttribute("aria-label", `Show categories in ${name}`);
    toggle.setAttribute("aria-expanded", "false");
    toggle.addEventListener("click", () => expand(li, toggle.getAttribute("aria-expanded") !== "true"));
    const sub = el("ul", "ahe-products__list ahe-products__list--sub");
    sub.hidden = true;
    li.append(el("div", "ahe-products__row", toggle, link), sub);
    return li;
  }

  async function expand(li, open) {
    const toggle = li.querySelector(":scope > .ahe-products__row > button");
    const sub = li.querySelector(":scope > .ahe-products__list");
    if (!toggle) return;
    toggle.setAttribute("aria-expanded", String(open));
    sub.hidden = !open;
    if (!open || isFilled(sub)) return;
    await fill(sub, li.dataset.href);
    if (known(li.dataset.href)?.length === 0) {
      toggle.replaceWith(spacer());
      sub.remove();
    }
  }

  // Opens the tree down to the current page's category and marks it.
  async function reveal(path) {
    if (!isFilled(topList)) await fill(topList, "/producten");
    let list = topList;
    let current = null;
    for (const href of path) {
      current = [...list.children].find((li) => li.dataset.id === idOf(href)) ?? null;
      if (!current || href === path.at(-1)) break;
      await expand(current, true);
      list = current.querySelector(":scope > .ahe-products__list");
      if (!list) break;
    }
    for (const li of panel.querySelectorAll(".ahe-products__item--current")) {
      li.classList.remove("ahe-products__item--current");
    }
    current?.classList.add("ahe-products__item--current");
    scrollToCurrent();
  }

  // scrollIntoView would scroll the page too. Does nothing while the sidebar is collapsed, so
  // opening it calls this again.
  function scrollToCurrent() {
    const link = panel.querySelector(".ahe-products__item--current > .ahe-products__row .ahe-products__link");
    if (link) panel.scrollTop = link.offsetTop - panel.clientHeight / 3;
  }

  let header = null;
  // compact-navigation can shrink the header after the panel has been placed.
  const headerResize = new ResizeObserver(() => fitBelowHeader());

  function findHeader() {
    const li = document.querySelector('li[data-testid="navigation-products"]');
    let node = li?.parentElement;
    while (node && getComputedStyle(node).position !== "fixed") node = node.parentElement;
    return node;
  }

  // AH's header is fixed and changes height as its banners scroll away; start below it.
  // Forces layout, so only call it on navigation, scroll and while the header is unknown.
  function fitBelowHeader() {
    if (!header?.isConnected) {
      headerResize.disconnect();
      header = findHeader();
      if (header) headerResize.observe(header);
    }
    // It slides up out of view on scroll, so its bottom can be above the window.
    panel.style.top = `${Math.max(0, header?.getBoundingClientRect().bottom ?? 0)}px`;
  }

  // Breadcrumbs can arrive after the URL changes, so this runs on DOM changes too.
  function sync() {
    if (!panel || panel.hidden) return;
    // The header may not be rendered yet on first load.
    if (!header) fitBelowHeader();
    const path = currentPath();
    const key = path.join(" ");
    if (key === revealed) return;
    revealed = key;
    reveal(path);
  }

  function createPanel() {
    topList = el("ul", "ahe-products__list");
    const title = el("a", "ahe-products__title", "Producten");
    title.href = "/producten";
    const node = el("nav", "ahe-products", el("div", "ahe-products__header", title), topList);
    node.setAttribute("aria-label", "Product categories");
    node.id = "ahe-products";

    // Narrow windows have no room for the sidebar, so the CSS collapses it behind this button.
    const toggle = el("button", "ahe-products-toggle", ahe.icon("list"), "Categories");
    toggle.type = "button";
    toggle.setAttribute("aria-controls", node.id);
    toggle.setAttribute("aria-expanded", "false");
    toggle.addEventListener("click", () => setExpanded(!node.classList.contains("ahe-products--expanded")));
    document.addEventListener("click", (e) => {
      if (!node.contains(e.target) && !toggle.contains(e.target)) setExpanded(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") setExpanded(false);
    });
    function setExpanded(expanded) {
      node.classList.toggle("ahe-products--expanded", expanded);
      toggle.setAttribute("aria-expanded", String(expanded));
      if (expanded) scrollToCurrent();
    }

    document.body.append(node, toggle);
    return node;
  }

  // Shown on every page under /producten, which ah.nl can reach without a page load.
  function show() {
    const shown = location.pathname.startsWith("/producten");
    if (shown) panel ??= createPanel();
    if (panel && panel.hidden === shown) {
      panel.hidden = !shown;
      revealed = null;
    }
    document.documentElement.classList.toggle("ahe-products-page", shown);
    if (shown) fitBelowHeader();
    sync();
  }

  ahe.watchPage(show, sync);
  show();
  // Two levels, after the page has done its own loading, so other pages are ready too.
  setTimeout(() => children("/producten").then(preload).catch(() => {}), 3000);
  // The header animates for 0.3s after a scroll, so follow it each frame until it's done.
  let followUntil = 0;
  function follow() {
    fitBelowHeader();
    if (performance.now() < followUntil) requestAnimationFrame(follow);
    else followUntil = 0;
  }
  addEventListener(
    "scroll",
    () => {
      if (!panel || panel.hidden) return;
      const running = followUntil > 0;
      followUntil = performance.now() + 400;
      if (!running) follow();
    },
    { passive: true },
  );
})();
