// Loaded before the features. Content scripts of one extension share a global scope.
globalThis.ahe = {
  // Features are on unless turned off in the options, so new features start enabled.
  async isEnabled(id) {
    const key = `feature:${id}`;
    const options = await chrome.storage.sync.get(key);
    return options[key] !== false;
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
  // reopened at once; `active` marks the one AH's basket currently edits.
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
  // ourselves. Replace snapshots of submitted orders, keep those of the reopened order, drop the rest.
  async updateSnapshots(orders) {
    const { snapshots: old = {} } = await chrome.storage.local.get("snapshots");
    const snapshots = {};
    for (const order of orders) {
      if (order.state === "SUBMITTED") {
        snapshots[order.id] = { reopened: order.reopened, total: order.total, lines: order.lines };
      } else if (old[order.id]) {
        snapshots[order.id] = old[order.id];
      }
    }
    await chrome.storage.local.set({ snapshots });
    return snapshots;
  },

  // reopened counts reopens: the snapshot belongs to the version that was reopened only if the
  // count went up by exactly one. Otherwise it was submitted and reopened elsewhere.
  snapshotMatches(order, snapshot) {
    return snapshot != null && snapshot.reopened + 1 === order.reopened;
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

  changeList(changes) {
    return ahe.el(
      "ul",
      "ahe-dialog__changes",
      ...changes.map((c) => ahe.el("li", "", `${c.title}: ${c.was} → ${c.now}`)),
    );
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
      timer = setTimeout(callback, ms);
    };
    addEventListener("BASKET_UPDATED", () => later(300));
    // Fallback for edits that don't fire the event.
    document.addEventListener("click", () => later(3000), true);
    document.addEventListener("change", () => later(3000), true);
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
