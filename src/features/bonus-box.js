// Lists the Bonus Box deals that aren't activated yet on /bonus/bonusbox, which only shows the
// activated ones. bonus-box-activate adds buttons to the cards.
(async () => {
  if (!(await ahe.isEnabled("bonus-box"))) return;

  // ah.nl's own page uses WEB_BONUS_BOX, which only returns activated deals. Like that page,
  // pass the active order so AH picks the week of its delivery; without one, AH returns every
  // week it has.
  const QUERY = `query aheBonusBox($orderId: Int) {
    bonusPersonalPromotionBundles { maximumActivations validityPeriod { start } }
    bonusPromotions(filterSet: APP_BONUS_BOX, input: { orderId: $orderId }) {
      id hqId title salesUnitSize activationStatus periodStart
      promotionLabels { ... on PantryPromotionLabel { topText centerText bottomText } }
      images { url width }
      price { now { amount } was { amount } }
    }
  }`;

  const { el } = ahe;
  let section = null;
  let latestRequest = 0;

  function card(deal) {
    const image = deal.images.find((i) => i.width >= 200) ?? deal.images[0];
    const label = deal.promotionLabels[0];
    const labelText = [label?.topText, label?.centerText, label?.bottomText].filter(Boolean).join(" ");
    const img = el("img", "ahe-bonus__image");
    img.src = image?.url ?? "";
    img.alt = "";
    img.loading = "lazy";

    const price = el("p", "ahe-bonus__price");
    if (deal.price?.now) price.append(el("strong", "", deal.price.now.amount.toFixed(2)));
    if (deal.price?.was) price.append(" ", el("s", "", deal.price.was.amount.toFixed(2)));

    const node = el(
      "li",
      "ahe-bonus__card",
      img,
      el("span", "ahe-bonus__label", labelText),
      el("p", "ahe-bonus__title", deal.title),
      el("p", "ahe-bonus__unit", deal.salesUnitSize || ""),
      price,
    );
    // What bonus-box-activate needs.
    Object.assign(node.dataset, { hqId: deal.hqId, periodStart: deal.periodStart, title: deal.title });
    return node;
  }

  async function render() {
    const { order } = await ahe.gql("aheActiveOrderId", "query aheActiveOrderId { order { id } }");
    const data = await ahe.gql("aheBonusBox", QUERY, { orderId: order?.id ?? null });
    const all = data.bonusPromotions ?? [];
    // Bonus weeks start on Monday, so as ISO dates the earliest is the current week.
    const week = all.map((d) => d.periodStart).sort()[0];
    const deals = all.filter((d) => d.periodStart === week);
    const open = deals.filter((d) => d.activationStatus === "ACTIVATABLE");
    if (open.length === 0) return null;

    const max = data.bonusPersonalPromotionBundles?.find((b) => b.validityPeriod?.start === week)?.maximumActivations;
    // A deal used in a purchase may no longer be ACTIVATED, but it still took a pick.
    const used = deals.filter((d) => ["ACTIVATED", "REDEEMABLE", "REDEEMED"].includes(d.activationStatus)).length;
    // Without a known limit, offer every deal and let AH refuse.
    const picksLeft = max == null ? open.length : Math.max(0, max - used);

    const root = el("section", "ahe-bonus", el("h2", "ahe-bonus__heading", "Not activated yet"));
    if (max != null) root.append(el("p", "ahe-bonus__note", `${picksLeft} of ${max} picks left.`));
    root.append(el("ul", "ahe-bonus__grid", ...open.map(card)));
    root.dataset.picksLeft = picksLeft;
    return root;
  }

  async function update() {
    const request = ++latestRequest;
    section?.remove();
    section = null;
    if (!location.pathname.startsWith("/bonus/bonusbox")) return;
    try {
      const next = await render();
      if (request === latestRequest) section = next;
    } catch (err) {
      console.warn("[Albert Heijn Enhanced] could not load the Bonus Box", err);
    }
    place();
  }

  // Below AH's list of activated deals, which has no heading of its own.
  function place() {
    const container = document.getElementById("scroll-to-top-header")?.parentElement;
    if (section && container && container.lastElementChild !== section) container.append(section);
  }

  ahe.watchPage(update, place);
  update();
})();
