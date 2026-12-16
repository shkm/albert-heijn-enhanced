// A link that shows the feature's screenshot as a tooltip, added only if the feature has one (not
// all features can be shown, see tools/screenshots).
function addScreenshotLink(parent, id) {
  const url = chrome.runtime.getURL(`docs/screenshots/${id}.png`);
  const preview = new Image();
  preview.alt = `Screenshot of ${id}`;
  preview.addEventListener("load", () => {
    const link = document.createElement("a");
    link.className = "screenshot";
    link.href = url;
    link.target = "_blank";
    link.textContent = "Screenshot";
    link.append(preview);
    link.addEventListener("mouseenter", () => placeTooltip(link, preview));
    link.addEventListener("focus", () => placeTooltip(link, preview));
    parent.append(" ", link);
  });
  preview.src = url;
}

// Below the link, or above it if there's no room, and kept inside the window.
function placeTooltip(link, image) {
  const GAP = 8;
  const scale = Math.min(
    1,
    900 / image.naturalWidth,
    (innerWidth - 2 * GAP) / image.naturalWidth,
    (innerHeight * 0.5) / image.naturalHeight,
  );
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  const anchor = link.getBoundingClientRect();
  const below = anchor.bottom + GAP + height <= innerHeight - GAP;
  image.style.width = `${width}px`;
  image.style.height = `${height}px`;
  image.style.left = `${Math.min(Math.max(anchor.left, GAP), innerWidth - width - GAP)}px`;
  image.style.top = `${below ? anchor.bottom + GAP : Math.max(anchor.top - GAP - height, GAP)}px`;
}

(async () => {
  const options = await chrome.storage.sync.get(null);
  const container = document.getElementById("features");
  const lists = {};

  for (const { id, category, description } of FEATURES) {
    if (!lists[category]) {
      const heading = document.createElement("h2");
      heading.textContent = category;
      lists[category] = document.createElement("ul");
      container.append(heading, lists[category]);
    }
    const key = `feature:${id}`;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = featureEnabled(id, options);
    checkbox.addEventListener("change", () => chrome.storage.sync.set({ [key]: checkbox.checked }));

    const name = document.createElement("code");
    name.textContent = id;
    const text = document.createElement("span");
    text.textContent = description;
    addScreenshotLink(text, id);

    const label = document.createElement("label");
    label.append(checkbox, name, text);
    const item = document.createElement("li");
    item.dataset.search = `${id} ${category} ${description}`.toLowerCase();
    item.append(label);
    lists[category].append(item);
  }

  const search = document.getElementById("search");
  const noMatch = document.getElementById("no-match");
  search.addEventListener("input", () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    let any = false;
    for (const list of Object.values(lists)) {
      let shown = false;
      for (const item of list.children) {
        item.hidden = !words.every((w) => item.dataset.search.includes(w));
        shown ||= !item.hidden;
      }
      list.hidden = list.previousElementSibling.hidden = !shown;
      any ||= shown;
    }
    noMatch.hidden = any;
  });

  const appLogin = document.getElementById("app-login");
  async function showAppLogin() {
    const { appTokens } = await chrome.storage.local.get("appTokens");
    if (!appTokens) {
      appLogin.textContent = "Not logged in.";
      return;
    }
    const forget = document.createElement("button");
    forget.type = "button";
    forget.textContent = "Forget AH app login";
    forget.addEventListener("click", async () => {
      await chrome.storage.local.remove("appTokens");
      showAppLogin();
    });
    appLogin.replaceChildren("Logged in. ", forget);
  }
  showAppLogin();
})();
