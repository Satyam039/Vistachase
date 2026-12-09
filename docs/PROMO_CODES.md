# Promo codes

Guests type a code on the checkout's **Review & pay** step and press **Apply**. A valid code shows
"Code SUMMER10 applied: 10% off. You save CAD 44.00." and the summary and the payment use the
discounted total. The server prices every booking again, so the browser can't change the discount.

## Partner coupons (affiliate account → Coupons)

Owner, 2026-11-22: each partner makes their own coupons in their affiliate account
(`/affiliate/coupons`): coupon code, percentage discount (at most `PARTNER_COUPON_MAX_PERCENT`,
default 20), start date, end date, Activate/Deactivate, and **Where does it apply** (below). A
booking made with a partner's coupon is credited to that partner (it beats a referral link), so
they earn commission as usual. A partner sees and changes only their own coupons; the code can't
change once made; coupons stop working while the partner is pending, suspended or rejected. They
are `PromoCode` rows with `affiliateId` set, so staff also see them in Admin → Promo codes and can
turn one off. API: `GET/POST /api/affiliates/me/coupons`, `PATCH/DELETE /api/affiliates/me/coupons/:id`.

## Creating codes (Admin → Promo codes)

`/admin/promo-codes`. Admins create, edit, turn off and delete codes; operators can see them.

- **Code**: 3–40 letters, numbers, `-` or `_`. Not case-sensitive (`summer10` = `SUMMER10`).
- **Discount**: percent off (1–100) or a CAD amount off per booking. It comes off the tour fare and
  the airport transfer (see below), never off add-on activities; a fixed amount never takes the price
  below 0. A 100% code makes a
  free booking that is confirmed without payment.
- **Where does it apply**: shared tours, private tours, shuttles, and/or airport transfers (`SHARED`, `PRIVATE`, `SHUTTLE`, `AIRPORT_TRANSFER`; one, several, or all four).
  Checked when the guest presses Apply and again when the booking is made, by the tour's category and
  whether a priced airport transfer is present; a package counts each day's tour (unless the code
  is `AIRPORT_TRANSFER`-only). Codes saved before this setting existed (empty list) work everywhere;
  `PROMO_CODES` setting codes work everywhere. Activity tickets and other categories aren't covered by
  a limited code.
- **Start date / End date** (optional): Banff time, the whole last day included. The day the guest
  books counts, not the tour date.
- **Use limit** (optional): bookings made with the code. Unpaid bookings that expire and cancelled
  or refunded bookings give their use back. Two guests can't both take the last use.
- **On/Off**: turned-off codes are refused at once.

Every change is in the audit log. Deleting a code doesn't change bookings already made with it
(the code and discount are kept in `Booking.priceSnapshot.promo`).

## Codes from the server setting

`PROMO_CODES` in `backend/.env` (`"CODE:percent,CODE:percent"`) still works and is listed read-only
on the same screen. A code created in Admin with the same name wins, so staff can turn one off
without editing the server. `TESTVISTA100` (100% off) works only when `NODE_ENV` isn't `production`.

## What a guest sees when a code fails

"Invalid or expired promo code", "This promo code has expired.", "…isn't active yet.", "…is no
longer active." or "…has already been fully used." If a code stops working between Apply and
Complete booking, the booking is refused with that message (the guest removes the code and books
at full price), never charged a different amount than shown.

Partner (affiliate) voucher codes typed in the same box are accepted and credit the partner, but
take nothing off.

## Bókun

Bookings with a code go to Bókun as before; the confirmation sends the amount actually paid, so
Bókun may show the discount as an open balance. Promo codes made in Bókun itself are not read by
the site: create the same code here.

Code: `backend/src/modules/pricing/promo-codes.ts` (lookup), `backend/src/modules/admin/promo-admin.ts`
(admin), `backend/src/routes/pricing.routes.ts` (`POST /api/pricing/quote`), migration `9i_promo_codes`.

## Packages (2-, 3- and 4-day)

The package checkout has its own promo box (owner, 2026-11-20). The code comes off **on top of the
package price**: a percent code from every day, a fixed-amount code from Day 1 only (at most that
day's package price). Activities are never discounted; airport transfers are (next section). One package uses the
code once: only Day 1's `priceSnapshot.promo.code` carries it (the other days keep the package label
and note the code under `promo.packagePromo`). The page checks the code with `POST /api/pricing/promo`;
the server checks it again, under the code's lock, when Day 1 is booked.

## Airport transfers (owner, 2026-11-27; transfer-only scope 9u)

A promo code can apply to tours plus airport transfers (legacy empty scope, or a code combining `PRIVATE` + `AIRPORT_TRANSFER`), or be restricted exclusively to `AIRPORT_TRANSFER`:

- **`AIRPORT_TRANSFER`-only codes (100% or partial)**: Accepted only when the booking has a priced Calgary airport transfer on an eligible private tour/journey (refused on shared tours, shuttles, and private bookings without a transfer). Discounts **only** the airport transfer fee (so a 100% `AIRPORT_TRANSFER` coupon brings the transfer payable to `$0.00` without discounting tour fares). Recorded in `priceSnapshot.promo` with `transferOnly: true` and `transferDiscountCents`; re-pricing (`repriceBooking`) keeps tour fares undiscounted.
- **Combined tour + transfer codes**: Percent codes discount each day/transfer by that percentage; fixed-amount codes discount Day 1's fare first and apply any remainder up to the transfer price. Still counts as one use of the code. The package deal's own 10% never applies to the transfer.

The booking keeps the transfer's full price as its item and adds a negative item "Promo CODE: airport transfer discount". `priceSnapshot.airportTransfer` gets `discountCents` and `promoCode`, `transferLegs()` tracks per-leg `netCents` (so Bókun transfer sync records `CAD 0.00 paid` for 100%-discounted transfers), and emails/PDFs/admin show the discounted total. Code: `promoAppliesToTransfer()` in `backend/src/modules/pricing/promo-codes.ts`, `transferPromoDiscount()` in `backend/src/modules/pricing/booking-pricing.ts`, used in `booking.repository.ts`.
