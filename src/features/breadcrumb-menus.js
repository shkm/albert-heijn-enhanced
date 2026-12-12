// Hovering or focusing a breadcrumb shows the categories under it, so you can go to a sibling
// or another subcategory without going back first.
(async () => {
  if (!(await ahe.isEnabled("breadcrumb-menus"))) return;

  const { el } = ahe;
  const { idOf, known, children, preload } = ahe.categories;
  await ahe.categories.ready;
  document.documentElement.classList.add("ahe-breadcrumb-menus");

  // Producten and the categories; Home has no categories under it.
  function crumbHrefs() {
    const links = document.querySelectorAll('[data-testid="breadcrumb-nav-breadcrumbs"] a');
    return [...links].map((a) => a.getAttribute("href")).filter((href) => href === "/producten" || idOf(href));
  }

  function item({ href, name, image }, current) {
    const link = el("a", "ahe-crumb-menu__link");
    link.href = href;
    if (current) link.setAttribute("aria-current", "true");
    if (image) {
      const img = el("img", "ahe-crumb-menu__image");
      img.src = image;
      img.alt = "";
      img.loading = "lazy";
      link.append(img);
    }
    link.append(el("span", "", name));
    return el("li", "", link);
  }

  // AH keeps the <li>s across in-page navigation, so a menu is rebuilt when its crumb or the
  // next one on the path changed.
  async function open(li) {
    const href = li.querySelector(":scope > a")?.getAttribute("href");
    const path = crumbHrefs();
    if (!path.includes(href)) return;
    const next = path[path.indexOf(href) + 1];
    const key = `${href} ${next}`;
    const old = li.querySelector(":scope > .ahe-crumb-menu");
    if (old?.dataset.key === key) return;

    const menu = el("ul", `ahe-crumb-menu${href === "/producten" ? " ahe-crumb-menu--top" : ""}`);
    menu.dataset.key = key;
    if (!known(href)) menu.append(el("li", "ahe-crumb-menu__note", "Loading…"));
    old ? old.replaceWith(menu) : li.append(menu);
    try {
      const categories = await children(href);
      if (categories.length === 0) return menu.remove();
      menu.replaceChildren(...categories.map((c) => item(c, c.href === next)));
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load categories", err);
      menu.replaceChildren(el("li", "ahe-crumb-menu__note", "Could not load categories."));
    }
  }

  for (const type of ["mouseover", "focusin"]) {
    document.addEventListener(type, (e) => {
      const li = e.target.closest?.('[data-testid="breadcrumb-nav-breadcrumbs"] > li');
      if (li) open(li);
    });
  }

  // After the page has done its own loading, so hovering doesn't have to wait.
  const preloadPath = () => setTimeout(() => preload(crumbHrefs().map((href) => ({ href }))), 3000);
  ahe.watchPage(preloadPath);
  preloadPath();
})();
