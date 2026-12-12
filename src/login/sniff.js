// Runs in login.ah.nl's own page during the app login the extension opened. After login, AH
// sends the page an appie://login-exit?code=... address (in a response header or body) and
// the page tries to open the app with it. Pass the code to src/login/relay.js instead.
(() => {
  function scan(text) {
    const m = text?.replaceAll("\\u0026", "&").replaceAll("\\/", "/").match(/appie:\/\/login-exit\?[^"'\s<>\\;]*/);
    const code = m && new URL(m[0]).searchParams.get("code");
    if (code) window.postMessage({ type: "ahe-app-login-code", code }, location.origin);
  }

  const original = window.fetch;
  window.fetch = async (...args) => {
    const res = await original(...args);
    for (const [, value] of res.headers) scan(value);
    res.clone().text().then(scan, () => {});
    return res;
  };

  document.addEventListener("DOMContentLoaded", () => scan(document.documentElement.innerHTML));
})();
