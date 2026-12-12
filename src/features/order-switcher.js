// AH hides "Online bestellen" while an order is open for changes, and won't let you open another
// one until you finish. This puts an orders button in its place that can switch orders.
(async () => {
  if (!(await ahe.isEnabled("order-switcher"))) return;

  const { el, gql } = ahe;
  const slotFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
  let button = null;
  let dialog = null;

  const slotLabel = (order) =>
    `${slotFormat.format(new Date(`${order.slot.date}T12:00`))} ${order.slot.timeDisplay}`;

  // Without a matching snapshot the changes are unknown: null, not [].
  async function load() {
    const orders = await ahe.loadOrders();
    const snapshots = await ahe.updateSnapshots(orders);
    const current = orders.find((o) => o.state === "REOPENED");
    const snapshot = current && snapshots[current.id];
    const changes = ahe.snapshotMatches(current ?? {}, snapshot) ? ahe.diff(snapshot.lines, current.lines) : null;
    const now = new Date();
    const upcoming = orders
      .filter((o) => o.closing > now)
      .sort((a, b) => `${a.slot.date} ${a.slot.timeDisplay}`.localeCompare(`${b.slot.date} ${b.slot.timeDisplay}`));
    return { current, changes, upcoming };
  }

  async function mutate(name, query, variables, field) {
    const data = await gql(name, query, variables);
    const result = data?.[field];
    if (result == null || (result.status && result.status !== "SUCCESS")) throw new Error(`${field} failed`);
  }

  // Applies each change as a difference, so products already in the target order add up.
  async function moveChanges(changes, target) {
    const add = [];
    const update = [];
    const remove = [];
    for (const { id, was, now } of changes) {
      const had = target.lines[id]?.quantity ?? 0;
      const quantity = Math.max(0, had + now - was);
      if (quantity === had) continue;
      if (had === 0) add.push({ id: Number(id), quantity });
      else if (quantity === 0) remove.push({ id: Number(id) });
      else update.push({ id: Number(id), quantity });
    }
    if (add.length > 0) {
      await mutate(
        "aheAdd",
        "mutation aheAdd($items: [BasketMutation!]!) { basketItemsAdd(items: $items) { __typename } }",
        { items: add },
        "basketItemsAdd",
      );
    }
    if (update.length > 0) {
      await mutate(
        "aheUpdate",
        "mutation aheUpdate($items: [BasketMutation!]!) { basketItemsUpdate(items: $items) { __typename } }",
        { items: update },
        "basketItemsUpdate",
      );
    }
    if (remove.length > 0) {
      await mutate(
        "aheDelete",
        "mutation aheDelete($items: [BasketDelete!]!) { basketItemsDelete(items: $items) { __typename } }",
        { items: remove },
        "basketItemsDelete",
      );
    }
  }

  // AH allows one open order, so the current one goes back to its submitted version first.
  async function switchTo(target, changes) {
    let reverted = false;
    try {
      await mutate("aheRevert", "mutation aheRevert { orderActiveDelete { status } }", {}, "orderActiveDelete");
      reverted = true;
      await mutate(
        "aheReopen",
        "mutation aheReopen($id: Int!) { orderReopen(id: $id) { status } }",
        { id: Number(target.id) },
        "orderReopen",
      );
      if (changes) await moveChanges(changes, target);
      location.assign("/mijnlijst");
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not switch order", err);
      const lost = reverted && changes?.length ? ` Not moved: ${changes.map((c) => c.title).join(", ")}.` : "";
      showMessage(`Switching failed.${lost} Reload the page to see where things are.`);
    }
  }

  function showMessage(text) {
    dialog.querySelector(".ahe-switch__body").replaceChildren(el("p", "ahe-switch__note", text));
  }

  function actionButton(label, primary, onClick) {
    const b = el("button", `ahe-switch__button${primary ? " ahe-switch__button--primary" : ""}`, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  function confirmSwitch({ current, changes }, target) {
    const body = dialog.querySelector(".ahe-switch__body");
    const go = (move) => {
      showMessage("Switching…");
      switchTo(target, move ? changes : null);
    };
    const cancel = actionButton("Cancel", false, () => render());

    if (changes === null) {
      body.replaceChildren(
        el(
          "p",
          "ahe-switch__note",
          `Your changes to ${slotLabel(current)} weren't saved by the extension, so they can't be ` +
            "moved. Switching drops them.",
        ),
        el("div", "ahe-switch__actions", actionButton("Drop changes and switch", true, () => go(false)), cancel),
      );
      return;
    }

    const count = `${changes.length} ${changes.length === 1 ? "product" : "products"}`;
    body.replaceChildren(
      el("p", "ahe-switch__note", `You changed ${count} in ${slotLabel(current)}. Move them to ${slotLabel(target)}?`),
      el("ul", "ahe-switch__changes", ...changes.map((c) => el("li", "", `${c.title}: ${c.was} → ${c.now}`))),
      el(
        "div",
        "ahe-switch__actions",
        actionButton("Move changes", true, () => go(true)),
        actionButton("Drop changes", false, () => go(false)),
        cancel,
      ),
    );
  }

  async function render() {
    showMessage("Loading…");
    let state;
    try {
      state = await load();
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load orders", err);
      showMessage("Could not load your orders.");
      return;
    }
    if (!state.current) {
      showMessage("No order is open for changes anymore. Reload the page.");
      return;
    }

    const list = el("ul", "ahe-switch__list");
    for (const order of state.upcoming) {
      const items = Object.values(order.lines).reduce((sum, line) => sum + line.quantity, 0);
      const isCurrent = order === state.current;
      const action = isCurrent
        ? el("span", "ahe-switch__current", "Open")
        : actionButton("Switch", false, () => {
            if (state.changes?.length === 0) {
              showMessage("Switching…");
              switchTo(order, null);
            } else {
              confirmSwitch(state, order);
            }
          });
      list.append(
        el(
          "li",
          `ahe-switch__row${isCurrent ? " ahe-switch__row--current" : ""}`,
          el(
            "div",
            "ahe-switch__order",
            el("span", "ahe-switch__slot", slotLabel(order)),
            el("span", "ahe-switch__meta", `${items} ${items === 1 ? "item" : "items"} · €${order.total.toFixed(2)}`),
          ),
          action,
        ),
      );
    }
    dialog.querySelector(".ahe-switch__body").replaceChildren(list);
  }

  function open() {
    if (!dialog) {
      const close = el("button", "ahe-switch__close", "×");
      close.type = "button";
      close.setAttribute("aria-label", "Close");
      close.addEventListener("click", () => dialog.close());
      dialog = el(
        "dialog",
        "ahe-switch",
        el("div", "ahe-switch__header", el("h2", "ahe-switch__title", "Your orders"), close),
        el("div", "ahe-switch__body"),
      );
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog) dialog.close();
      });
      document.body.append(dialog);
    }
    dialog.showModal();
    render();
  }

  // Where AH's own "Online bestellen" link sits when no order is open.
  function place() {
    const menu = document.querySelector('menu[class*="personalNavMenu"]');
    if (!button || !menu || button.parentElement?.parentElement === menu) return;
    menu.prepend(el("li", "ahe-switch-nav", button));
  }

  async function refresh() {
    try {
      const { order } = await gql("aheActiveOrder", "query aheActiveOrder { order { state } }");
      if (order?.state === "REOPENED") {
        if (!button) {
          button = el("button", "ahe-switch-nav__button", "Your orders");
          button.type = "button";
          button.addEventListener("click", open);
        }
      } else {
        button?.parentElement?.remove();
        button = null;
      }
      place();
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load active order", err);
    }
  }

  ahe.watchPage(refresh, place);
  refresh();
})();
