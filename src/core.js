// Loaded before the features, after feature-list.js. Content scripts of one extension share a
// global scope.
globalThis.ahe = {
  async isEnabled(id) {
    return featureEnabled(id, await chrome.storage.sync.get(null));
  },

  async gql(operationName, query, variables) {
    const res = await fetch("/gql", {
      method: "POST",
      credentials: "include",
      headers: {
        "content-type": "application/json",
        "x-client-name": "ah-orders",
        "x-client-platform-type": "Web",
      },
      body: JSON.stringify({ operationName, query, variables }),
    });
    const { data } = await res.json();
    return data;
  },

  // Submitted and reopened orders, with lines summed per product. Several orders can be
  // reopened at once; `active` marks the one AH's basket currently edits. Null when AH returns
  // no list. Use orderState() instead, which also keeps the snapshots up to date.
  async loadOrders() {
    const { active, orderFulfillments } = await ahe.gql(
      "aheOrderLines",
      `query aheOrderLines {
        active: order { id }
        orderFulfillments {
          result {
            orderId
            closingDateTime
            isSubscriptionOrder
            totalPrice { totalPrice { amount } }
            orderLines { quantity product { id title } }
            delivery { status slot { date timeDisplay } }
          }
        }
      }`,
    );
    // AH sometimes returns no list, also while logged in with an order open. That says nothing
    // about the orders, so return null rather than [].
    if (!orderFulfillments) return null;
    const open = orderFulfillments.result.filter(
      (f) => f.delivery.status === "SUBMITTED" || f.delivery.status === "REOPENED",
    );
    if (open.length === 0) return [];

    const fields = open.map((f) => `o${f.orderId}: order(id: ${f.orderId}) { reopened }`);
    const counts = await ahe.gql("aheReopenCounts", `query aheReopenCounts { ${fields.join(" ")} }`);

    return open.map((f) => {
      const lines = {};
      for (const { quantity, product } of f.orderLines) {
        lines[product.id] ??= { title: product.title, quantity: 0 };
        lines[product.id].quantity += quantity;
      }
      return {
        id: String(f.orderId),
        state: f.delivery.status,
        active: f.orderId === active?.id && f.delivery.status === "REOPENED",
        reopened: counts[`o${f.orderId}`]?.reopened,
        closing: new Date(f.closingDateTime),
        bundle: f.isSubscriptionOrder,
        slot: f.delivery.slot,
        total: f.totalPrice.totalPrice.amount,
        lines,
      };
    });
  },

  // AH's API only returns the draft of a reopened order, so we save each submitted order's lines
  // ourselves. Replace snapshots of submitted orders, keep those of reopened orders, drop the rest.
  async updateSnapshots(orders) {
    const { snapshots: old = {} } = await chrome.storage.local.get("snapshots");
    const snapshots = {};
    for (const order of orders) {
      // Without the reopen count a snapshot can never be matched, so keep the old one instead.
      if (order.state === "SUBMITTED" && Number.isInteger(order.reopened)) {
        snapshots[order.id] = { reopened: order.reopened, total: order.total, lines: order.lines };
      } else if (old[order.id]) {
        snapshots[order.id] = old[order.id];
      }
    }
    await chrome.storage.local.set({ snapshots });
    return snapshots;
  },

  // Orders and their snapshots. Features ask at the same moments (page load, after a click), so
  // calls made while one is loading share it, and so do calls within 30s of it loading. Failures
  // aren't kept. Basket changes call invalidateOrders() first.
  orderCache: null,
  orderState() {
    const cache = ahe.orderCache;
    if (cache && (cache.until === null || Date.now() < cache.until)) return cache.promise;

    const entry = { started: Date.now(), until: null };
    entry.promise = (async () => {
      const orders = await ahe.loadOrders();
      if (orders === null) {
        // Keep the snapshots: updating them from no list would drop them all.
        const { snapshots = {} } = await chrome.storage.local.get("snapshots");
        return { orders: [], snapshots };
      }
      return { orders, snapshots: await ahe.updateSnapshots(orders) };
    })().then(
      (state) => {
        entry.until = Date.now() + 30000;
        return state;
      },
      (err) => {
        if (ahe.orderCache === entry) ahe.orderCache = null;
        throw err;
      },
    );
    ahe.orderCache = entry;
    return entry.promise;
  },

  // With `since`, only drops orders loaded before then, so callers reacting to the same change
  // share one reload.
  invalidateOrders(since = Infinity) {
    if (ahe.orderCache?.started < since) ahe.orderCache = null;
  },

  // reopened counts reopens: the snapshot belongs to the version that was reopened only if the
  // count went up by exactly one. Otherwise it was submitted and reopened elsewhere.
  snapshotMatches(order, snapshot) {
    return snapshot != null && snapshot.reopened + 1 === order.reopened;
  },

  // A reopened order's changes since it was submitted, or null when there's no matching snapshot.
  changesOf(order, snapshots) {
    const snapshot = snapshots[order.id];
    return ahe.snapshotMatches(order, snapshot) ? ahe.diff(snapshot.lines, order.lines) : null;
  },

  // Unknown changes (null) count as unfinished, to be safe.
  isUnfinished(order, snapshots) {
    if (order.state !== "REOPENED") return false;
    const changes = ahe.changesOf(order, snapshots);
    return changes === null || changes.length > 0;
  },

  // What would be lost by leaving now: a new order (never submitted) with products, and
  // reopened orders with changes whose deadline hasn't passed, including ones AH left open when
  // another was opened. A new order's state name is unknown, so anything that isn't submitted or
  // reopened counts as new.
  async unfinishedWork() {
    const { order } = await ahe.gql("aheActiveOrder", "query aheActiveOrder { order { state orderLines { quantity } } }");
    const { orders, snapshots } = await ahe.orderState();
    const newOrder =
      order != null && order.state !== "REOPENED" && !order.state.startsWith("SUBMITTED") && order.orderLines.length > 0;
    const reopened = orders.filter((o) => o.closing > new Date() && ahe.isUnfinished(o, snapshots));
    return { any: newOrder || reopened.length > 0, newOrder, reopened, snapshots };
  },

  unfinishedDialog: null,

  // Says which orders aren't finished and what changed. Shared by leave-warning and
  // idle-reminder. While it shows, the tab title says it too, for when the user is in another tab.
  async showUnfinished() {
    const { el } = ahe;
    const title = "⚠️ Order not finished";
    let dialog = ahe.unfinishedDialog;
    if (!dialog) {
      dialog = ahe.unfinishedDialog = ahe.dialog("Your order isn't finished");
      dialog.addEventListener("close", () => {
        if (document.title === title) document.title = dialog.pageTitle;
      });
    }

    const nodes = [];
    try {
      const work = await ahe.unfinishedWork();
      if (work.newOrder) nodes.push(el("p", "ahe-dialog__note", "Your new order has products but isn't finished."));
      for (const o of work.reopened) {
        nodes.push(
          el(
            "p",
            "ahe-dialog__note",
            `Your changes to the order for ${ahe.slotLabel(o)} only count once you finish it. ` +
              `Finish by ${ahe.formatDeadline(o.closing)}.`,
          ),
        );
        const changes = ahe.changesOf(o, work.snapshots);
        if (changes?.length) {
          const view = ahe.changesView(changes, o.total - work.snapshots[o.id].total);
          view.classList.add("ahe-dialog__receipt");
          nodes.push(view);
        }
      }
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load orders", err);
    }
    if (nodes.length === 0) nodes.push(el("p", "ahe-dialog__note", "Your order isn't finished."));

    const actions = el("div", "ahe-dialog__actions");
    if (!location.pathname.startsWith("/mijnlijst")) {
      const basket = el("a", "ahe-dialog__button ahe-dialog__button--primary", "Go to basket");
      basket.href = "/mijnlijst";
      actions.append(basket);
    }
    actions.append(ahe.button("Close", false, () => dialog.close()));
    dialog.querySelector(".ahe-dialog__body").replaceChildren(...nodes, actions);
    if (!dialog.open) {
      dialog.pageTitle = document.title;
      document.title = title;
      dialog.showModal();
    }
  },

  // [textColumn, orderId] per order card. Notes go at the bottom of the column that holds the
  // date and time, so they line up with AH's own text.
  // Slot picker: <li data-testid="order-slot-ID"><a>; /mijnbestellingen: <a href="/mijnbestellingen/ID">.
  orderCards() {
    const cards = [];
    const add = (a, id) => {
      const column = a?.querySelector("p")?.parentElement;
      if (column) cards.push([column, id]);
    };
    for (const li of document.querySelectorAll('li[data-testid^="order-slot-"]')) {
      add(li.querySelector("a"), li.dataset.testid.replace("order-slot-", ""));
    }
    for (const a of document.querySelectorAll('a[href^="/mijnbestellingen/"]')) {
      const m = a.getAttribute("href").match(/^\/mijnbestellingen\/(\d+)$/);
      if (m) add(a, m[1]);
    }
    return cards;
  },

  // 16px stroke icons drawn in currentColor.
  ICONS: {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    circle: '<circle cx="12" cy="12" r="8"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 2"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    added: '<path d="M12 6v12M6 12h12"/>',
    removed: '<path d="M6 12h12"/>',
    changed: '<path d="M7 9h10l-3-3M17 15H7l3 3"/>',
    caretRight: '<path d="M10 7l5 5-5 5"/>',
    list: '<path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/>',
  },

  icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("ahe-icon");
    svg.innerHTML = ahe.ICONS[name];
    return svg;
  },

  diff(before, after) {
    const ids = new Set([...Object.keys(before), ...Object.keys(after)]);
    const changes = [];
    for (const id of ids) {
      const was = before[id]?.quantity ?? 0;
      const now = after[id]?.quantity ?? 0;
      if (was !== now) changes.push({ id, title: (after[id] ?? before[id]).title, was, now });
    }
    return changes.sort((a, b) => a.title.localeCompare(b.title));
  },

  // "Mon 21 Dec 08:00 - 12:00", for an order from loadOrders.
  slotLabel(order) {
    const day = new Date(`${order.slot.date}T12:00`).toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
    return `${day} ${order.slot.timeDisplay}`;
  },

  formatDeadline(date) {
    return date.toLocaleString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Amsterdam",
    });
  },

  el(tag, className, ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  },

  // A modal with a title and an empty .ahe-dialog__body. Show it with showModal().
  dialog(title) {
    const close = ahe.button("×", false, () => dialog.close());
    close.className = "ahe-dialog__close";
    close.setAttribute("aria-label", "Close");
    const dialog = ahe.el(
      "dialog",
      "ahe-dialog",
      ahe.el("div", "ahe-dialog__header", ahe.el("h2", "ahe-dialog__title", title), close),
      ahe.el("div", "ahe-dialog__body"),
    );
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) dialog.close();
    });
    document.body.append(dialog);
    return dialog;
  },

  // Changes from diff() as rows with an icon and "+2" or "−1", styled like AH's receipt box.
  // With a price difference, also a "Difference" line below. Used by basket-changes, the
  // unfinished-order panel and order-switcher, so changes look the same everywhere.
  changesView(changes, priceDelta) {
    const { el } = ahe;
    const list = el("ul", "ahe-changes__list");
    for (const { title, was, now } of changes) {
      const kind = was === 0 ? "added" : now === 0 ? "removed" : "changed";
      const delta = now - was;
      const icon = ahe.icon(kind);
      icon.classList.add("ahe-changes__icon");
      list.append(
        el(
          "li",
          `ahe-changes__row ahe-changes__row--${kind}`,
          icon,
          el("span", "ahe-changes__product", title),
          el("span", "ahe-changes__change", `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`),
        ),
      );
    }
    const view = el("div", "ahe-changes", list);
    if (priceDelta != null) {
      const sign = priceDelta > 0.005 ? "+" : priceDelta < -0.005 ? "−" : "±";
      view.append(
        el("hr", "ahe-changes__rule"),
        el(
          "div",
          "ahe-changes__total",
          el("span", "", "Difference"),
          el("span", "", `${sign}€${Math.abs(priceDelta).toFixed(2)}`),
        ),
      );
    }
    return view;
  },

  button(label, primary, onClick) {
    const node = ahe.el("button", `ahe-dialog__button${primary ? " ahe-dialog__button--primary" : ""}`, label);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  },

  // AH's quantity buttons save about 0.9s after the last click, then fire BASKET_UPDATED on
  // window. Re-checking on clicks alone reads the basket before the save lands.
  onBasketChange(callback) {
    let timer = null;
    const later = (ms) => {
      clearTimeout(timer);
      const due = Date.now() + ms;
      timer = setTimeout(() => {
        ahe.invalidateOrders(due);
        callback();
      }, ms);
    };
    addEventListener("BASKET_UPDATED", () => later(300));
    // Fallback for edits that don't fire the event. Clicks on plain links (e.g. categories)
    // don't edit the basket, so they're skipped.
    document.addEventListener(
      "click",
      (e) => {
        if (e.target.closest?.("a[href], button")?.matches("a[href]")) return;
        later(3000);
      },
      true,
    );
    document.addEventListener("change", () => later(3000), true);
  },

  // ah.nl changes pages without a full load, so watch the DOM for URL changes. One observer
  // serves every caller. DOM callbacks run once per frame, so a burst of mutations costs one run.
  watchPage(onNavigate, onDomChange) {
    const callers = (ahe.pageCallers ??= []);
    if (!callers.length) {
      let lastUrl = location.href;
      let frame = 0;
      new MutationObserver(() => {
        if (location.href !== lastUrl) {
          lastUrl = location.href;
          for (const caller of callers) caller.onNavigate();
        }
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          for (const caller of callers) caller.onDomChange?.();
        });
      }).observe(document.body, { childList: true, subtree: true });
    }
    callers.push({ onNavigate, onDomChange });
  },
};

// Snapshots must be saved while an order is still submitted, whichever of the features that
// use them is on. order-switcher alone only loads orders once one is open, which is too late.
(async () => {
  const features = ["basket-changes", "leave-warning", "idle-reminder", "order-switcher"];
  const users = await Promise.all(features.map((id) => ahe.isEnabled(id)));
  if (!users.some(Boolean)) return;
  const save = () =>
    ahe.orderState().catch((err) => console.warn("[Albert Heijn Enhanced] could not save order snapshots", err));
  ahe.watchPage(save);
  save();
})();
