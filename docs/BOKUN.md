# Bókun

The website is the booking system guests use. With Bókun connected, every booking is in both: it is confirmed on the website first, then created in Bókun, and a cancellation on the website cancels it in Bókun too. Bókun's seat counts are read into the website calendar every 15 minutes, so seats sold on Bókun's other channels (Viator, GetYourGuide, agents, the Bókun dashboard) can't be sold again here.

Without the Bókun keys nothing calls Bókun and the site works as before.

## Switch it on

1. In Bókun: **Settings → API keys** → create a key. Copy the access key and the secret key. The key belongs to a booking channel; bookings from the website show under that channel in Bókun.
2. On the server, add to `backend/.env` (never paste the keys in chat or commit them):
   ```
   BOKUN_ACCESS_KEY=...
   BOKUN_SECRET_KEY=...
   BOKUN_API_URL=https://api.bokun.io
   ```
   For a Bókun test account use `BOKUN_API_URL=https://api.bokuntest.com`.
3. Restart the API: `pm2 restart vistachase-backend --update-env`. The Bókun jobs start inside the API even when `RUN_JOBS_IN_API` is off.
4. Open **Admin → Bookings → Bókun**. It should say "Connected". Press **Sync now**, then check **Seat sync**: every website departure should match a Bókun start time.
5. Press **Send upcoming bookings** once to add bookings made before Bókun was connected.

## Test account

A Bókun test account (website.bokuntest.com, `BOKUN_API_URL=https://api.bokuntest.com`) has its own product IDs, so the live IDs in `product-map.json` are refused there with "404 Activity not found". To test:

1. Create the tours as products in the test account (or note the ones it already has).
2. **Admin → Bookings → Bókun → Products → Check products** lists the account's products. Pick the matching one for each website tour and copy the `BOKUN_PRODUCT_OVERRIDES=slug:id,...` line it shows into `backend/.env`.
3. Restart the API (`pm2 restart vistachase-backend --update-env`) and press **Retry** on the stopped bookings.

A test account set up in another currency (e.g. INR) books in that currency and refuses our CAD payment. On a test account only, the confirmation is then sent again in Bókun's currency for Bókun's own total, so the test can finish; a live account stops such a booking for a person instead.

With a test account, seat sync is off unless `BOKUN_AVAILABILITY_SYNC=true`, so made-up test seats never replace the real calendar's seat counts. Before going live: remove `BOKUN_PRODUCT_OVERRIDES`, set the live keys and `BOKUN_API_URL=https://api.bokun.io`, restart.

Optional settings: `BOKUN_AVAILABILITY_SYNC=false` keeps sending bookings but stops reading seats; `BOKUN_SYNC_DAYS` (default 90) is how far ahead seats are read.

## Products

Each website product is linked to its Bókun product by `bokunId` in `backend/prisma/catalog/product-map.json`. Only products with a Bókun ID and `bookingMode: "BOKUN"` sync. Activity tickets, custom private tours and multi-day requests have no Bókun booking.

Bókun IDs from the owner's doc (Pricing, 2026-11-04):

| Website product | Bókun ID | Linked |
| --- | --- | --- |
| Banff & Yoho Discovery, shared (`banff-highlights-tour`, start time ID 5931121) | 796650 | yes |
| Columbia Icefield Adventure, shared (`shared-tours-icefields-jasper`, start time IDs 4945517 winter, 4945518 summer) | 856008 | yes |
| Banff & Yoho Discovery, private (`banff-private-tour`, 8am start time ID 4787116) | 1167962 | yes |
| Columbia Icefield Adventure, private (`icefields-jasper-private-tour`, 8am start time ID 4434478) | 1115237 | yes |
| Moraine Lake & Lake Louise shuttle, both website products (start time IDs 6012584, 6012585, 6012588, 6012590, 6012592, 6012593, 6012602) | 1344805 | yes, matched by start time |
| Two-Day Rockies Explorer, shared | 1328342 | no: the package books each day under its own tour's Bókun product |
| Two-Day / Three-Day / Four-Day, private | 1344763 / 1344782 / 1344784 | no: booked on request |

Both shuttle products share Bókun product 1344805; only the first stores it in the database (`Tour.bokunId` is unique), and the Bókun code reads IDs from the map. The Jasper custom private tour (request only) no longer has a Bókun ID: its old one is now the private Columbia Icefield Adventure's.

Start times (owner's doc, 2026-11-05): each product's Bókun start time IDs are in `product-map.json` (`bokunStartTimeIds`). A website departure is matched to the start with one of those IDs on its day: the one at the same clock time, or the only one that day, so the Icefield's summer and winter starts and the private tours' 8am start match whatever time the website shows. When Bókun returns none of those IDs (a test account), the clock time decides: a website departure at 08:00 is matched to the Bókun start at 08:00 on the same day (a Bókun product with one start a day and no clock time, shown as 00:00, matches any website departure that day).

Tours retired from the owner's product list (2026-11-05: Heart of Banff, the old Banff & Yoho shared tour, Winter Special, Winter Signature and the two custom private tours; `RETIRED_TOUR_SLUGS` in `src/modules/tours/product-map.ts`) are off sale and left out of the seat sync and the products check. Bookings already made for them still sync their cancellations. Bókun's live calendar decides what is on sale: with the live account the seat sync takes a website departure Bókun doesn't offer off sale, and puts it back on sale once Bókun offers it. To close a date, close it in Bókun. **Seat sync** in the Bókun tab lists those departures; a booking already on one of them can't be created in Bókun and is flagged.

## What happens to a booking

| On the website | In Bókun | Code |
|---|---|---|
| Booking confirmed (paid, free, Quick Book, staff approval) | Reserved for external payment, then confirmed with the amount the guest paid. Bókun's confirmation code is saved on the booking (Admin booking detail → "Bókun"). Bókun doesn't email the guest; the website sends the confirmation. | `src/modules/bokun/bokun-sync.ts`, `bokun-booking.ts` |
| Booking cancelled (guest, staff, approved request) | Cancelled in Bókun without a refund (refunds go through Stripe). If it never reached Bókun, nothing is sent. | same |
| Seat hold and booking (before any seats are taken) | Bókun's start for that date and time is read live. No such start, or fewer seats left than the party (after our own bookings Bókun doesn't have yet and other guests' holds), and the website refuses with the seats left. Private: refused when Bókun has no vehicle left. If Bókun doesn't answer within 8 seconds the website's own seats decide. Works on a test account too. | `src/modules/bokun/bokun-seats.ts` |
| Every 15 minutes | Bókun's seats left and seats booked set our seat counts on matching departures. Live account: departures Bókun doesn't offer go off sale, and come back on sale when Bókun offers them. Prices and statuses stay the website's. | `src/modules/bokun/availability-sync.ts` |
| Every 6 hours | The same read for the dates past `BOKUN_SYNC_DAYS`, out to five years (the calendar's range, owner 2026-11-06), a year per request, so far-off dates Bókun doesn't run go off sale too. | `src/jobs/tasks.ts` `syncFarCalendarFromBokun` |

The change for Bókun is queued in the same database transaction as the booking's status change (`BookingSyncTask`), sent a moment later, and retried with backoff (1, 5, 15, 60, 180, 360 minutes) if Bókun can't be reached, then every 6 hours until the trip date (staff get one flag after the sixth try; it clears itself when the booking goes in). A Bókun outage never blocks or loses a website booking.

Fixed without a person:
- Bókun refuses the guest's phone, or says it's missing (some products require one): Vista Chase's office number (+1 825 734 9456, or `BOKUN_CONTACT_PHONE`) goes in as the main contact's phone; the guest's own number is in the booking note. Bókun never messages the guest.
- Bókun refuses another answer (InvalidAnswersException): an invalid nationality or product-question answer is taken out (it's in the booking note) and a missing one is answered with the guest's details or "See booking note", then the booking is sent again (up to three times). Only the name and email are never dropped.
- Phones go in E.164 (`toE164`): spaces and brackets go, a local 0 typed after the country code goes ("+44 07700…" is "+447700…", not Italy's +39), and a code typed twice ("+1 1 403…") is fixed.
- Confirming says the reservation lapsed, was aborted, or "No such booking found": Bókun's booking search is checked for our reference (another code there is confirmed instead); otherwise it is reserved again once and confirmed.
- Bókun didn't answer while creating it: the next try first looks it up in Bókun's booking search by our reference (exact match only). Reserved there: that one is confirmed. Confirmed there: it's marked synced. Lapsed or cancelled there: reserved again. Not shown: it stops for staff (below), so nothing is ever created twice.
- The server restarted mid-create: same lookup on the next try. A booking always goes to Bókun on its own date and start time; when Bókun doesn't have that start, staff are flagged (it's never moved to another day).

## Airport transfers

A private booking's Calgary Airport transfer (owner, 2026-11-18) goes to Bókun as its own booking, one
per one-way transfer (a round trip is two: arrival and departure), so a transfer problem never holds up
the tour's Bókun booking.

| Staying in | Bókun product | Up to 6 guests (confirmed by owner, 2026-11-18) | 7 to 12 guests |
|---|---|---|---|
| Banff | 1356054 | rate 2712881 (CAD 364) | rate 2712882 (CAD 850) |
| Canmore | 1356055 | rate 2712883 (CAD 364) | rate 2712886 (CAD 850) |
| Lake Louise | 1356058 | rate 2712889 (CAD 445) | rate 2712890 (CAD 895) |

- Booked on the flight date, on that day's first open start (the flight time, route and group size are
  in the Bókun booking note). External reference `<booking reference>-ARR` / `-DEP`.
- Confirmed with the transfer's share of what the guest paid; the tour's Bókun booking is confirmed with
  the rest. If Bókun prices the chosen rate per person, one passenger is sent so Bókun's total stays the
  vehicle price.
- Cancelling the website booking cancels the transfers in Bókun too. A transfer Bókun won't take raises
  its own flag ("Bókun airport transfer: ...") in Admin → Bookings → Flags; Retry in the Bókun tab sends
  it again.
- Code: `modules/bookings/airport-transfer.ts` (products, rates, legs) and `modules/bokun/bokun-sync.ts`
  (`CREATE_TRANSFER` / `CANCEL_TRANSFER` tasks). A test account points an area at its own product with
  `BOKUN_PRODUCT_OVERRIDES=airport-transfer-banff:<id>,airport-transfer-canmore:<id>,airport-transfer-lake-louise:<id>`
  (then Bókun's default rate is used).

## Pickup, phone and requests changed after booking

Bókun's API can't rewrite the "Note for booking" written when the booking was created. When staff
change the pickup (stop, hotel/address or time) or special requests (Edit booking), or staff or the
guest change the phone, a `NOTE` task adds a note to the Bókun booking with the current details
(`POST /restapi/v2.0/experienceBooking/{id}/notes`, type GENERAL, max 255 characters; the product
booking id comes from `GET /booking.json/booking/{code}`). Later changes update that same note
(`PUT .../notes/{noteId}`). Bookings not in Bókun yet need nothing: the create reads the booking
when it runs. If Bókun refuses, the booking is untouched and staff get a "Bókun note:" flag with the
text to paste in Bókun; Retry (Admin → Bookings → Bókun) sends it again.

## Changes made in Bókun

Every 15 minutes (and when staff press **Check Bókun now** on a booking) upcoming website bookings that are in Bókun are read back from Bókun (`GET /booking.json/booking/<code>`):

- **Cancelled in Bókun**: cancelled on the website too (seats released, nothing sent back to Bókun). The guest gets the cancellation email; if they paid, staff get a "Bókun:" flag to decide the refund (nothing is refunded automatically).
- **Moved to another date or start time in Bókun**: the booking moves to the website departure of the same tour on that date and time, and the guest gets the date-change email with the updated PDF ticket. If the website has no such departure, staff are flagged instead.
- Party size changes in Bókun are only noted in the booking's Bókun log.

On with the live account. With a test account only when `BOKUN_INBOUND_SYNC=true`; `BOKUN_INBOUND_SYNC=false` turns it off on either. Each change is in the booking's **Bókun Logs** tab. Code: `src/modules/bokun/bokun-inbound.ts`.

A date change made by staff on the website (Manage booking → Change Tour Date) is sent to Bókun as a new booking on the new date (task `CREATE` keyed with the old code), then the old Bókun booking is cancelled (task `CANCEL_OLD`) once the new one is confirmed.

## When something needs a person

A booking stops and gets a flag (**Admin → Bookings → Flags**, note starting "Bókun:") when:
- Bókun has no seats or no matching start time for it;
- Bókun refuses it for something the answers fix above can't cover (wrong product setup, a bad email, the key's channel can't reserve for external payment);
- Bókun didn't answer while creating it and its booking search doesn't show it, so it may still be in Bókun. It is never sent again automatically: look for the booking reference in Bókun first.
- a cancellation is refused by Bókun.

Fix it in Bókun by hand and resolve the flag, or press **Retry** in the Bókun tab. The nightly booking check emails any confirmed booking that isn't in Bókun.

When Bókun has no price for the booking (the rate Bókun uses for that start has no prices, or none for
that many guests of a category, which Bókun answers with "Price not found"), the booking is not
stopped. Before sending, the website reads the prices Bókun lists for the start (`pricesByRate`) and
names the rate and guests to fix ("Bókun has no price for 2 Adult on rate "Icefield Adventure Tour"
(2647047) of product 856008 on 2027-09-05"). The flag says "not added yet", and the booking tries again
every hour until the trip, so it goes in by itself once the price is in Bókun (product → Pricing).
**Retry** runs it straight away.
