# How ah.nl orders work

Notes from reverse-engineering ah.nl (December 2026). "Verified" means checked against a live
account; everything else is read from AH's JS bundles or help pages.

## API

- Everything goes through `POST https://www.ah.nl/gql` (GraphQL), authenticated by cookies.
- Headers: `content-type: application/json`, `x-client-name: ah-orders`, `x-client-platform-type: Web`.
- Introspection is disabled, but error messages name valid fields ("Did you mean ...").
- The frontend is several Next.js apps on `static.ah.nl/<app>/`: `ah-orders`, `ah-shoppinglist`,
  `ah-check-in` (slot picker), `ah-checkout` (`/bevestigen`), `ah-profile`. Their bundles contain
  compiled GraphQL documents; `operation:"mutation",name:{kind:"Name",value:"..."}` finds them.

## Order lifecycle

```
(new slot)  --orderActiveDelete-->  slot released ("Stoppen met bestellen")
   |
 checkout
   v
SUBMITTED --orderReopen--> REOPENED --checkout--> SUBMITTED
                              |
                              +--orderActiveDelete--> SUBMITTED, changes dropped ("Stoppen met wijzigen")
```

- **Bezorgbundel** creates future orders automatically: `isSubscriptionOrder: true`, state
  `SUBMITTED`, 0 lines, €0. If the €45 minimum is not reached by the deadline, AH cancels the slot.
- **One active order at a time** (verified). `order` without `id` returns the active order, or
  `null`. While an order is REOPENED, `/mijnbestellingen` says "Rond eerst je huidige bestelling af
  voordat je andere bestellingen kan wijzigen", and `/kies-een-moment/bestaande-bestellingen`
  redirects to the slot picker.
- **Reopen**: `orderReopen(id)` sets state `REOPENED`; the site then navigates to `/mijnlijst`.
  `order.reopened` is a counter of reopens (1 → 2 after a second reopen), not a flag.
- **Where edits live** (verified): on the server, on the order itself. While reopened, the basket
  *is* the order: `basket.itemsInOrder` = `order(id).orderLines` = `orderFulfillments` lines and
  totals. Nothing is stored locally; edits show up on any device.
- **Discard**: `orderActiveDelete` on a REOPENED order reverts to the last submitted version. On a
  new, never-submitted order it releases the slot. Same mutation, different modal text.
- **Submit**: only via the checkout app (`/bevestigen/<id>/bevestig`), which runs the payment
  flow (`paymentsAuthorizeTransaction` with an `orderSubmitActionCode`). There is no plain
  "submit order" mutation. The extension should link there, not submit itself.
- **Not finishing before the deadline**: not documented. Most likely the last submitted version
  is delivered and the edits are lost. Unverified.
- The submitted version is not visible anywhere while an order is reopened (verified).
  `order(id)`, `orderFulfillments`, `orderFulfillment(orderId)`, `basket` and the
  `/mijnbestellingen/<id>` page all show the draft. Guessed fields (`submittedOrderLines`,
  `originalOrderLines`, `previousOrderLines`, ...) don't exist, the bundles reference nothing like
  it, and the API no longer suggests field names. To diff, save the lines while the order is
  still SUBMITTED.
- `Fulfillment.delivery.status` follows the order state: `SUBMITTED`, `REOPENED`, then
  `DELIVERED` or `CANCELLED` (verified).
- `order.reopened` is 0 for an order that was never reopened (verified). Assuming submit doesn't
  change it, a copy saved while SUBMITTED with count `n` matches the reopened order only if it now
  has `n + 1`.

## Useful operations

```graphql
# All recent/upcoming orders with contents (verified)
orderFulfillments { result {
  orderId isSubscriptionOrder closingDateTime
  totalPrice { totalPrice { amount } }
  orderLines { quantity product { id title } }
  delivery { status deliveryMessage slot { date timeDisplay } }
} }

# Active order, or one by id (verified)
order(id: Int) { id state reopened orderLines { quantity product { id title } } }

# State changes
orderReopen(id: Int!) { status }          # SUCCESS / FAILED (verified)
orderActiveDelete { status }              # revert reopened (verified) / release new
orderCancel(id: Int!) { status }          # cancel a submitted order (not exercised)
orderMergeById(orderId: Int!) { canChangeDelivery }  # slot picker: add basket to existing order (not exercised)

# Edit the active order (verified; input types BasketMutation / BasketDelete)
basketItemsAdd(items: [{ id: <productId>, quantity: n }])
basketItemsUpdate(items: [{ id, quantity }])   # absolute quantity
basketItemsDelete(items: [{ id }])
```

- With no order open, `basket` still holds a loose list. Reopening an order doesn't merge it
  into the order (verified), but changing a product's quantity in the open order also set that
  product's quantity in the loose list (seen once, for a product that was in both).

## From appie-go

[appie-go](https://github.com/gwillem/appie-go) is a Go client for AH's mobile API
(`api.ah.nl/graphql`, bearer token instead of cookies). Field names match `/gql`, so it is most
likely the same schema. Nothing below has been tried against `/gql` yet.

- Introspection works on the mobile endpoint. Their dump,
  [`doc/graphql-schema-20260118.md`](https://github.com/gwillem/appie-go/blob/main/doc/graphql-schema-20260118.md),
  is the best field reference we have. It lacks arguments, list types and enum values.
- `orderRevert(id: Int!) { status errorMessage }` reverts a reopened order to its submitted
  version, by id. appie-go calls it after `orderReopen` to stop the order being the active one.
  The web bundles use `orderActiveDelete` (no id) instead.
- `Order` also has `submitted`, `lastUserChangeTime`, `isExpired`, `submitValidation`,
  `minimumValue` and `productsClosingTime`.
- `Fulfillment` also has `reopenable`, `modifiable`, `cancellable`, `isAfterCutOff`,
  `statusCode`, `statusDescription` and `cancellationReason`.
- `orderFulfillments(status: OPEN)` returns only upcoming orders.
- `orderValueLimits(orderId: Int!) { minimumOrderValue { amount } submittable }` is AH's own
  minimum-value check. Could replace the hardcoded €45 Bezorgbundel minimum.
- `BasketItem` also has `allocatedQuantity` and `isClosed`.
- The active order sets the delivery date AH uses to decide which bonus offers apply. Leaving
  an order reopened can show the wrong offers.

## Consequences for the extension

- Switching orders = revert or finish the active one, then `orderReopen` the other one
  (verified: `orderActiveDelete` then `orderReopen` works without a page load in between).
  Reverting loses changes, so the extension must say so.
- Moving items from A to B can't be one atomic action: each order has to be reopened, edited and
  checked out in turn. What can be automated: reading A's lines, adding them to the active
  basket, and removing them when A is the active one.
