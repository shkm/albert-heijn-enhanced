// AH hides "Online bestellen" while an order is open for changes, and won't let you open another
// one until you finish. This puts an orders button in its place that can switch orders. While
// no order is open, AH's link opens the same dialog, which links through to AH's page.
(async () => {
  if (!(await ahe.isEnabled("order-switcher"))) return;

  const { el, gql } = ahe;
  const { slotLabel } = ahe;
  let button = null;
  let dialog = null;

  // Without a matching snapshot the changes are unknown: null, not [].
  async function load() {
    const { orders, snapshots } = await ahe.orderState();
    const current = orders.find((o) => o.active);
    const changes = current ? ahe.changesOf(current, snapshots) : null;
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

  // Only increases carry over, so moving never takes products out of the other order.
  const additions = (changes) =>
    changes.filter((c) => c.now > c.was).map((c) => ({ id: c.id, title: c.title, quantity: c.now - c.was }));

  // Adds on top of what the target order already has.
  async function moveAdditions(items, target) {
    const add = [];
    const update = [];
    for (const { id, quantity } of items) {
      const had = target.lines[id]?.quantity ?? 0;
      if (had === 0) add.push({ id: Number(id), quantity });
      else update.push({ id: Number(id), quantity: had + quantity });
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
  }

  // AH allows one open order, so the current one goes back to its submitted version first.
  async function switchTo(target, items) {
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
      if (items) await moveAdditions(items, target);
      location.assign("/mijnlijst");
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not switch order", err);
      const lost = reverted && items?.length ? ` Not moved: ${items.map((i) => i.title).join(", ")}.` : "";
      showMessage(`Switching failed.${lost} Reload the page to see where things are.`);
    } finally {
      ahe.invalidateOrders();
    }
  }

  function showMessage(text) {
    dialog.querySelector(".ahe-dialog__body").replaceChildren(el("p", "ahe-dialog__note", text));
  }

  function confirmSwitch({ current, changes }, target) {
    const body = dialog.querySelector(".ahe-dialog__body");
    const items = changes && additions(changes);
    const go = (move) => {
      showMessage("Switching…");
      switchTo(target, move ? items : null);
    };
    const cancel = ahe.button("Cancel", false, () => render());
    const dropOnly = (text) =>
      body.replaceChildren(
        el("p", "ahe-dialog__note", text),
        el("div", "ahe-dialog__actions", ahe.button("Drop changes and switch", true, () => go(false)), cancel),
      );

    if (items === null) {
      dropOnly(
        `Your changes to ${slotLabel(current)} weren't saved by the extension, so they can't be ` +
          "moved. Switching drops them.",
      );
      return;
    }
    if (items.length === 0) {
      dropOnly(
        `You only removed or lowered products in ${slotLabel(current)}. Those aren't moved, so ` +
          "switching drops them.",
      );
      return;
    }

    const count = `${items.length} ${items.length === 1 ? "product" : "products"}`;
    const skipped = items.length < changes.length ? " Removed or lowered products aren't moved." : "";
    const moved = ahe.changesView(items.map((i) => ({ title: i.title, was: 0, now: i.quantity })));
    moved.classList.add("ahe-dialog__receipt");
    body.replaceChildren(
      el(
        "p",
        "ahe-dialog__note",
        `You added ${count} to ${slotLabel(current)}. Add them to ${slotLabel(target)} too?${skipped}`,
      ),
      moved,
      el(
        "div",
        "ahe-dialog__actions",
        ahe.button("Move changes", true, () => go(true)),
        ahe.button("Drop changes", false, () => go(false)),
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
    // Opened from AH's "Online bestellen" link, which only shows while no order is open.
    if (!state.current && !orderingHref) {
      showMessage("No order is open for changes anymore. Reload the page.");
      return;
    }

    const list = el("ul", "ahe-switch__list");
    for (const order of state.upcoming) {
      const items = Object.values(order.lines).reduce((sum, line) => sum + line.quantity, 0);
      const isCurrent = order === state.current;
      // Bezorgbundel creates orders by itself; until something is added they're just a slot.
      const auto = order.bundle && items === 0 && !isCurrent;
      // AH leaves an order reopened when another one is opened without finishing it first.
      const alsoOpen = order.state === "REOPENED" && !isCurrent ? " · also open, not finished" : "";
      const meta = auto
        ? "Created by Bezorgbundel · empty"
        : `${items} ${items === 1 ? "item" : "items"} · €${order.total.toFixed(2)}${alsoOpen}`;
      // Switching reverts the open order first, so it needs one.
      const action = isCurrent
        ? el("span", "ahe-switch__current", "Open")
        : !state.current
          ? ""
          : ahe.button("Switch", false, () => {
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
          `ahe-switch__row${isCurrent ? " ahe-switch__row--current" : ""}${auto ? " ahe-switch__row--auto" : ""}`,
          el("div", "ahe-switch__order", el("span", "ahe-switch__slot", slotLabel(order)), el("span", "ahe-switch__meta", meta)),
          action,
        ),
      );
    }
    const nodes = state.upcoming.length ? [list] : [el("p", "ahe-dialog__note", "No upcoming orders.")];
    if (!state.current) {
      const ordering = el("a", "ahe-dialog__button ahe-dialog__button--primary", "Online bestellen");
      ordering.href = orderingHref;
      nodes.push(el("div", "ahe-dialog__actions", ordering));
    }
    dialog.querySelector(".ahe-dialog__body").replaceChildren(...nodes);
  }

  // Where AH's "Online bestellen" link goes, when the dialog was opened from it.
  let orderingHref = null;

  function open(href = null) {
    orderingHref = href;
    dialog ??= ahe.dialog("Your orders");
    dialog.showModal();
    render();
  }

  // Where AH's own "Online bestellen" link sits when no order is open.
  function place() {
    const menu = document.querySelector('menu[class*="personalNavMenu"]');
    if (!button || !menu || button.parentElement?.parentElement === menu) return;
    menu.prepend(el("li", "ahe-switch-nav", button));
  }

  // Ask for the order list, not just the basket: when AH half logs you out, the basket still
  // says an order is open but the list is missing, and the switcher would have nothing to show.
  async function refresh() {
    try {
      const { orders } = await ahe.orderState();
      if (orders.some((o) => o.active)) {
        if (!button) {
          button = el("button", "ahe-switch-nav__button", "Your orders");
          button.type = "button";
          button.addEventListener("click", () => open());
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

  // AH's own link opens the dialog too, so the orders are always one click away. Modified clicks
  // still open AH's page.
  document.addEventListener(
    "click",
    (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target.closest?.('menu[class*="personalNavMenu"] a[href]');
      if (link?.textContent.trim() !== "Online bestellen") return;
      e.preventDefault();
      e.stopPropagation();
      open(link.href);
    },
    true,
  );

  ahe.watchPage(refresh, place);
  // AH's own reopen button on /mijnlijst and "Stoppen met wijzigen" don't change the URL.
  ahe.onBasketChange(refresh);
  refresh();
})();
