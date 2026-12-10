# Staff admin: bookings, departures, pickup stops, manifests, audit log, staff

Everything here lives under `/admin` (frontend) and `/api/admin` (backend, `src/routes/admin.routes.ts`).
Every request checks the signed-in person's **current role in the database**, and every change is
written to the audit log with who made it.

"Operations staff" below means Admin, Operator and Dispatcher. SEO managers, editors and viewers never see
bookings, guests, payments, partners or commissions.

| Screen | Who | What |
| --- | --- | --- |
| Bookings → Bookings | operations staff (actions: Admin, Operator) | Defaults to **Upcoming** (`CONFIRMED` departures today+ in `America/Edmonton`, nearest first), with **Past** & **All Bookings** tabs, tour date filters, passenger counts (`A/C/I`), resolved pickup details, detail modal, edit notes, resend voucher, and **cancel** with refund decision |
| Reports (`/admin/reports`) | Admin, Operator | Download Booking & Passenger Reports: period presets (`Last 7 days`, `14 days`, `15 days`, `Full month`, `Custom`), `Tour date` vs `Booked date`, multi-select categories + `All Tours`, KPI summary (excluding cancelled from confirmed passengers), preview table, and `.xlsx` / `.csv` exports |
| Bookings → Requests | operations staff (actions: Admin, Operator) | Guests' cancellation requests (approve = cancel with a refund choice, or decline with a reason); bookings waiting for payment to **approve** by hand; guests' **change requests** (guests, date, email, names: review shows seats, invoice and refund before Apply, see docs/BOOKING_CHANGES.md) |
| Bookings → Flags | operations staff (actions: Admin, Operator; Mark refunded: Admin) | Payments that didn't match or came late, refunds owed, Quick Book payments due |
| Bookings → Quick Book | Admin, Operator | Book a departure for a guest on the phone or at the desk |
| Departures | operations staff (changes: Admin, Operator) | List, add many dates at once, edit seats and prices, take off sale, manifest |
| Departures → Manifest | operations staff | Printable passenger list per departure, CSV download |
| Pickup stops | operations staff (changes: Admin, Operator) | Add, edit, turn stops on and off |
| Audit log | Admin | Every recorded action, filterable, paged |
| Staff | Admin | Invite staff (one-time password link), give or remove staff roles |

## Three separate areas

| Area | Address | Who |
| --- | --- | --- |
| Admin | `/admin` | Admin, Operator, Dispatcher (Partners, Staff, Audit log and Security: Admin only; Promo codes and Reports: Admin and Operator only) |
| SEO portal | `/seo` (sign in at `/seo/login`) | SEO manager, Editor, Viewer, and Admin. Includes **Tour & destination copy** (`/seo/content`), which used to be Admin → Content |
| Partner dashboard | `/partners/dashboard` (sign in at `/partners/login`) | Partners (AFFILIATE) |

The frontend middleware (`frontend/src/middleware.ts`, rules in `frontend/src/lib/portals.ts`) asks
`/api/auth/me` for the role before drawing any page in these areas: signed-out visitors go to that
area's sign-in page, and other roles go to their own area, so a partner or SEO account never sees
the admin screens. The old `/admin/seo` and `/admin/content` addresses redirect to the SEO portal.
The API refuses the same roles on every route; `backend/tests/portal-separation.test.ts` calls
every staff route as every other role.

## Roles take effect at once

`getAuthenticatedStaff` (`src/lib/auth/admin-guard.ts`) reads the role from the database on every
request instead of trusting the role inside the 7-day sign-in token. Removing someone's staff role
(Staff → "Remove staff access") or deleting the account ends their access on their next request;
they don't need to be signed out. `/api/auth/me` also returns the database role.

## Cancelling and refunds

Staff can cancel a pending, confirmed or unsynced booking at any time (the guest's own deadline
doesn't apply). The seats go back on sale at once, exactly as for a guest cancellation.

Refund choice:

- **Policy**: the Booking & Cancellation Policy (`backend/src/modules/bookings/cancellation-policy.ts`): a full
  refund, except private multi-day packages, which keep 20% of the total price.
- **Full**: everything paid.
- **None**: nothing (no-show, or money kept by agreement).

With `STAFF_REFUNDS_VIA_PROVIDER` unset or `false` (the default while payments are not live), **no
money is sent**: the refund is recorded as a **Refund owed** flag. Staff send the money by hand
(e-transfer, card terminal, Stripe dashboard) and press **Mark refunded** with its reference; the
booking becomes REFUNDED and any partner commission is reversed for that amount, once.

With `STAFF_REFUNDS_VIA_PROVIDER=true`, online payments are refunded through the payment provider
(as the guest self-cancel does); whatever couldn't be refunded that way (offline payments, failures)
is still recorded as owed. A cancellation with no refund leaves partner commission as it is.

## Requests: cancellation requests and approving bookings

Change requests (fewer or more guests, another date, a new email, guest names) are a third list on the same screen; see `docs/BOOKING_CHANGES.md`.

**Cancellation requests.** On My trips, guests press **Request cancellation** beside an upcoming
booking (any time before departure, with an optional reason). Nothing changes for the booking: the
request is an open `CANCEL_REQUEST` flag (migration `9d_cancel_requests`) holding the reason and the
refund the policy gives at that moment, and the guest gets a "request received" email (staff are
emailed too when `OPS_ALERT_EMAIL` or `ENQUIRIES_TO` is set). One open request per booking.

- **Approve cancellation** cancels the booking exactly like a staff cancellation (seats back on sale,
  refund recorded as owed or sent through the provider, guest emailed). **By the policy** follows the
  guest's own rules as they stood when the guest asked: nothing back after the deadline (24 hours
  before departure for shared tours and shuttles, 72 for private tours, 72 before Day 1 for private
  packages); otherwise a full refund, or 80% of the total for a private multi-day package. A deposit
  doesn't change this ([DEPOSITS.md](DEPOSITS.md)).
  **Full** and **None** are there for exceptions.
- **Decline** keeps the booking; the reason is emailed to the guest and shown on My trips, and the
  guest may ask again.
- Any cancellation (staff or the guest's own) closes an open request. Requests can't be closed with
  the generic **Resolve** on the Flags tab.

My trips no longer cancels on the spot: `INSTANT_SELF_CANCEL` in
`frontend/src/app/account/trips/page.tsx` brings back instant cancellation 72+ hours out. The
`POST /api/bookings/cancel` endpoint is unchanged.

**Approve booking.** A booking left `PENDING_PAYMENT` (the card payment failed or was never
finished) or `PAID_UNSYNCED` is listed under **Waiting for approval** and has **Approve booking**
on its detail. Approving confirms it and keeps its seats: paid by cash, e-transfer, card terminal or
other (an offline payment for what is still owed is recorded, commission earned), or **Not paid yet**
(a **Payment due** flag, as for Quick Book). The unfinished online payment is marked FAILED; if the
card payment goes through afterwards, it settles an open Payment due flag, or, when staff already
recorded a payment, raises a **Paid after expiry** flag saying the guest may have paid twice.
To turn a pending booking down, cancel it from its detail instead.

## Manage booking page

**Admin → Bookings → open a booking → Open full page** (`/admin/bookings/<id>`) shows one booking the way the owner's "Admin Booking Management" reference lays it out. It is added next to the existing list and detail panel, which work as before.

- Top: lead guest name, email, phone, booking reference, tour, tour date and time, guests; the Bókun status (Synced / Sending / Not in Bókun, Bókun ID, last synced, **Check Bókun now**); the signed-in staff member's name and role.
- Actions (managers): **Change Tour Date**, **Cancel Booking** (the same staff cancellation as before, refund by policy / full / none, cancellation email with the refund line), **Edit Booking** (lead guest name, email, phone, pickup time and note, special requests), **View Payments**, **Booking History**, **Resend voucher**.
- Tabs: Booking Overview (photo, pickup, departs, status, created / updated, source, Bókun ID, approve, admin notes), Guest Details, Payments, Change History (who did what), Bókun Logs (what was sent to Bókun and what came back).

**Change Tour Date** moves the booking to another departure of the same tour: seats are taken on the new one and released on the old one in one step, a guest's open "Change request" flag is closed, a deposit's balance due date follows the new date, and the price stays as booked (the screen says when the new departure's price differs). With Bókun connected, Bókun's seats on the new start are checked first; the booking is then created in Bókun on the new date and only after that is the old Bókun booking cancelled (if the new date can't go in, the old one is kept and staff are flagged). The guest gets "Your Tour Date Has Been Updated" with the updated PDF ticket attached and a Download Updated Ticket button; support gets a "[Date Changed]" notice. Code: `backend/src/modules/admin/booking-manage.ts`.

## Quick Book

Books a LOCAL, active departure for a guest with the server's price (same pricing, seat checks and
party limits as the website; staff may book after online booking closes, up to departure time).

- **Cash, e-transfer, card terminal, other**: an offline payment (provider `offline`) is recorded
  and the booking is confirmed with the usual confirmation email (optional).
- **Not paid yet**: the booking is confirmed without payment, a **Payment due** flag is raised and
  the guest's email shows the amount due. **Record payment** on the flag records it later. Cancelling
  the booking closes the flag.

Quick Book never calls Stripe. Each form carries an idempotency key, so a double submit makes one
booking.

## Flags

`BookingFlag` rows (migration `6_admin_controls`). Raised by the system when a payment's amount
doesn't match the booking (PAYMENT_AMOUNT_MISMATCH) or money arrives after the booking expired or was
cancelled (LATE_PAYMENT), and by staff actions (REFUND_DUE, PAYMENT_DUE). The migration copies the
flags recorded before it (audit log rows) as open flags. Mismatch and late-payment flags are closed
with **Resolve** and a note of what was done (refunded in Stripe, rebooked, …).

## Departures

- **Add**: a tour or shuttle route, a date range with weekdays, one or more times, seats, price
  (per guest, or per vehicle for private tours) and child price. New departures are LOCAL (sold
  online). Ones that already exist are skipped, never changed.
- **Edit**: seats (never below booked + held), price, child price, return time. Existing bookings
  keep the price they were sold at (`priceSnapshot`). The date and time can't change: take the
  departure off sale and add a new one.
- **Take off sale** (CANCELLED) only when it has no active bookings or seat holds: cancel or move
  the bookings first. Departures are never deleted, so the deploy's schedule seed
  (`scripts/seed-departures.ts`, insert-missing only) never adds a cancelled one back.

## Pickup stops

Turned-off stops disappear from the checkout and the AI concierge's stop list. Stops are never
deleted (bookings point to them). The deploy's pickup seed adds a listed stop only when no stop has
its name or its address, so keep the address when renaming a seeded stop. The public pickup finder
page still reads its fixed list in `src/lib/maps/maps.provider.ts`.

## Manifests

`GET /api/admin/departures/:id/manifest` (JSON for the printable page, `?format=csv` for a
spreadsheet). Travelling bookings only (confirmed, unsynced, completed), in pickup order, with
contact, party, pickup, add-ons, requests, payment due and boarded. Viewing and exporting are
audited because manifests carry guest contact details. CSV cells that a spreadsheet would run as a
formula are prefixed with `'`.

## Audit log

`GET /api/admin/audit-logs`: filters for action, record type and id, person (or "system"), booking
reference and Mountain Time dates; 100 rows a page, newest first (`before` = last id shown).

## Migration safety

- **Before a deploy restarts the API**, `scripts/backup-before-migrate.js` checks for migrations not
  yet applied. If there are any, it saves `pg_dump --format=custom` to
  `~/backups/pre-migrate-<time>-<migrations>.dump` (`BACKUP_DIR`), keeps the newest 10
  (`MIGRATION_BACKUPS_KEEP`), and **stops the deploy before anything is built or restarted if the
  backup fails** (the live site keeps the previous release). The server needs `pg_dump`
  (`sudo apt install postgresql-client`, same major version as the database or newer).
  `MIGRATE_WITHOUT_BACKUP=true` in `backend/.env` skips it on purpose.
- Restore: `pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" <file>` (stop the API first).
- **CI** runs `scripts/check-migrations.js`: a migration that drops, renames, truncates, deletes rows,
  changes a column type or makes a column required fails the build unless the file carries
  `-- migration-safety: allow <reason>`. CI also checks that the migrations match `schema.prisma`.
- Applied migrations are never edited (Prisma checksums them).
