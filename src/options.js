(async () => {
  const keys = FEATURES.map(({ id }) => `feature:${id}`);
  const options = await chrome.storage.sync.get(keys);
  const list = document.getElementById("features");

  for (const { id, description } of FEATURES) {
    const key = `feature:${id}`;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = options[key] !== false;
    checkbox.addEventListener("change", () => chrome.storage.sync.set({ [key]: checkbox.checked }));

    const name = document.createElement("code");
    name.textContent = id;
    const text = document.createElement("span");
    text.textContent = description;

    const label = document.createElement("label");
    label.append(checkbox, name, text);
    const item = document.createElement("li");
    item.append(label);
    list.append(item);
  }
})();
