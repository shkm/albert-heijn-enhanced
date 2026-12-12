// Talks to AH's app API (api.ah.nl) for things the website login isn't allowed to do, such as
// activating Bonus Box deals. The app login is the same OAuth flow the AH app uses; see
// docs/ah-orders.md.

const CLIENT_ID = "appie-ios";
const API = "https://api.ah.nl";
const LOGIN_URL =
  `https://login.ah.nl/secure/oauth/authorize?client_id=${CLIENT_ID}` +
  "&response_type=code&redirect_uri=appie://login-exit";
const VERSION = "9.28";
const USER_AGENT = `Appie/${VERSION} (iPhone17,3; iPhone; CPU OS 26_1 like Mac OS X)`;
const INSTALLATION_RULE_ID = 1;
const USER_AGENT_RULE_ID = 2;

async function apiFetch(path, body, accessToken) {
  const res = await fetch(API + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-client-name": CLIENT_ID,
      "x-client-version": VERSION,
      "x-application": "AHWEBSHOP",
      ...(accessToken && { authorization: `Bearer ${accessToken}` }),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Object.assign(new Error(`${path}: HTTP ${res.status}`), { status: res.status });
  return res.json();
}

async function saveTokens(tok) {
  await chrome.storage.local.set({
    appTokens: {
      access: tok.access_token,
      refresh: tok.refresh_token,
      expiresAt: Date.now() + (tok.expires_in ?? 0) * 1000,
    },
  });
}

// AH refusing the token, as opposed to a network or server error.
const isRejected = (err) => err.status >= 400 && err.status < 500;

async function accessToken() {
  const { appTokens: t } = await chrome.storage.local.get("appTokens");
  if (!t) return null;
  if (Date.now() < t.expiresAt - 60_000) return t.access;
  try {
    const tok = await apiFetch("/mobile-auth/v1/auth/token/refresh", { clientId: CLIENT_ID, refreshToken: t.refresh });
    await saveTokens(tok);
    return tok.access_token;
  } catch (err) {
    if (!isRejected(err)) throw err;
    console.warn("[Albert Heijn Enhanced] app login expired", err);
    await chrome.storage.local.remove("appTokens");
    return null;
  }
}

async function graphql({ query, variables }) {
  const token = await accessToken();
  if (!token) return { needsLogin: true };
  try {
    const res = await apiFetch("/graphql", { query, variables }, token);
    if (res.errors?.length) return { error: res.errors[0].message };
    return { data: res.data };
  } catch (err) {
    // A token AH stopped accepting before it expired.
    if (err.status !== 401) throw err;
    await chrome.storage.local.remove("appTokens");
    return { needsLogin: true };
  }
}

// Make the extension's requests look like the app's, which fetch() can't do itself.
// AH only gives the app a login code if the authorize request carries an installation id, and
// api.ah.nl refuses a browser's user agent.
chrome.runtime.onInstalled.addListener(async () => {
  let { appInstallationId: id } = await chrome.storage.local.get("appInstallationId");
  if (!id) {
    id = crypto.randomUUID().toUpperCase();
    await chrome.storage.local.set({ appInstallationId: id });
  }
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [INSTALLATION_RULE_ID, USER_AGENT_RULE_ID],
    addRules: [
      {
        id: INSTALLATION_RULE_ID,
        action: {
          type: "modifyHeaders",
          requestHeaders: [{ header: "x-fraud-detection-installation-id", operation: "set", value: id }],
        },
        condition: {
          urlFilter: "|https://login.ah.nl/secure/oauth/authorize",
          resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest"],
        },
      },
      {
        id: USER_AGENT_RULE_ID,
        action: {
          type: "modifyHeaders",
          requestHeaders: [
            { header: "user-agent", operation: "set", value: USER_AGENT },
            { header: "origin", operation: "remove" },
          ],
        },
        condition: {
          urlFilter: "|https://api.ah.nl/",
          // The extension's own host: its id in Chrome, a per-install UUID in Firefox.
          initiatorDomains: [new URL(chrome.runtime.getURL("/")).host],
          resourceTypes: ["xmlhttprequest", "other"],
        },
      },
    ],
  });
});

// The browser stops this script after about 30 seconds without events, which a login easily
// takes, so the tabs involved are kept in session storage rather than in variables.
async function startLogin(openerTabId) {
  const { id } = await chrome.tabs.create({ url: LOGIN_URL, openerTabId });
  await chrome.storage.session.set({ appLogin: { openerTabId, tabId: id } });
}

let exchanging = false;

// Only a code from the login tab this extension opened counts. Otherwise any page on
// login.ah.nl could hand over a code for another account, and the extension would then act as
// that account.
async function finishLogin(code, fromTabId) {
  // The page can expose the same code more than once; it can only be used once.
  if (exchanging) return;
  exchanging = true;
  const { appLogin: { openerTabId, tabId } = {} } = await chrome.storage.session.get("appLogin");
  if (tabId == null || tabId !== fromTabId) {
    exchanging = false;
    return;
  }
  console.info("[Albert Heijn Enhanced] app login code received");
  const tell = (msg) => openerTabId != null && chrome.tabs.sendMessage(openerTabId, msg).catch(() => {});
  try {
    await saveTokens(await apiFetch("/mobile-auth/v1/auth/token", { clientId: CLIENT_ID, code }));
    if (tabId != null) chrome.tabs.remove(tabId).catch(() => {});
    if (openerTabId != null) chrome.tabs.update(openerTabId, { active: true }).catch(() => {});
    tell({ type: "ahe-app-logged-in" });
  } catch (err) {
    console.warn("[Albert Heijn Enhanced] app login failed", err);
    tell({ type: "ahe-app-login-failed", error: err.message });
  } finally {
    exchanging = false;
    await chrome.storage.session.remove("appLogin");
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === "ahe-app-graphql") {
    graphql(msg).then(reply, (err) => reply({ error: err.message }));
    return true;
  }
  if (msg.type === "ahe-app-login") {
    startLogin(sender.tab?.id).then(() => reply({}));
    return true;
  }
  if (msg.type === "ahe-app-login-code") finishLogin(msg.code, sender.tab?.id);
});

// When the login page is already logged in, AH answers the authorize request with a redirect
// straight to appie://, which the page never sees.
chrome.webRequest.onBeforeRedirect.addListener(
  (details) => {
    const code = details.redirectUrl.startsWith("appie://login-exit")
      ? new URL(details.redirectUrl).searchParams.get("code")
      : null;
    if (code) finishLogin(code, details.tabId);
  },
  { urls: ["https://login.ah.nl/*"] },
);
