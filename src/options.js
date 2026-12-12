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

    const label = document.createElement("label");
    label.append(checkbox, name, text);
    const item = document.createElement("li");
    item.append(label);
    lists[category].append(item);
  }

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
