// Passes the app login code from src/login/sniff.js (page world) to the background script.
window.addEventListener("message", (e) => {
  if (e.source === window && e.data?.type === "ahe-app-login-code") {
    chrome.runtime.sendMessage({ type: "ahe-app-login-code", code: e.data.code });
  }
});
