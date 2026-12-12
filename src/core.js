// Loaded before the features. Content scripts of one extension share a global scope.
globalThis.ahe = {
  // Features are on unless turned off in the options, so new features start enabled.
  async isEnabled(id) {
    const key = `feature:${id}`;
    const options = await chrome.storage.sync.get(key);
    return options[key] !== false;
  },

  async gql(operationName, query) {
    const res = await fetch("/gql", {
      method: "POST",
      credentials: "include",
      headers: {
        "content-type": "application/json",
        "x-client-name": "ah-orders",
        "x-client-platform-type": "Web",
      },
      body: JSON.stringify({ operationName, query }),
    });
    const { data } = await res.json();
    return data;
  },

  el(tag, className, ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  },

  // ah.nl changes pages without a full load, so watch the DOM for URL changes.
  watchPage(onNavigate, onDomChange) {
    let lastUrl = location.href;
    new MutationObserver(() => {
      if (location.href === lastUrl) return onDomChange?.();
      lastUrl = location.href;
      onNavigate();
    }).observe(document.body, { childList: true, subtree: true });
  },
};
