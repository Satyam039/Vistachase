// Bookings: create (seats taken, payment started), confirm once paid, fail when payment fails or
// expires, cancel with the refund the policy allows.
//
// Flow: createBooking saves the booking as PENDING_PAYMENT and takes its seats in one transaction,
// then starts a payment for the server-computed total. The mock provider pays at once and the
// booking is confirmed straight away; with Stripe the guest pays in the browser and the Stripe
// webhook calls confirmPaidBooking after checking the amount. Seats are counted only in this
// database (TourDeparture capacity and reservation holds, changed only through
// modules/departures/inventory.ts); no external booking system is called. Status moves go
// through booking-status.ts. All amounts are whole cents. No sales tax is added.
//
// Idempotency: the checkout sends an Idempotency-Key per attempt. A retry with the same key
// (refresh, double-click, dropped response) returns the booking already made instead of a second.

import { startTimeError } from "@/modules/departures/schedule-rules";
import crypto from "node:crypto";
import QRCode from "qrcode";
import { Prisma, type Booking, type Payment } from "@prisma/client";
import prisma from "@/lib/db/prisma";
import { knownCountry } from "@/lib/utils/phone-country";
import { formatDateOnly, formatTimeOfDay, getMountainTimeInstant } from "@/lib/utils/time";
import { bookingClosedError } from "@/modules/departures/booking-window";
import { bokunSeatsError } from "@/modules/bokun/bokun-seats";
import { endBooking, freeExpiredSeats, inventoryError, PENDING_PAYMENT_MINUTES, takeBookedSeats } from "@/modules/departures/inventory";
import { transitionBooking } from "@/modules/bookings/booking-status";
import { getPaymentProvider } from "@/lib/payment/payment.provider";
import { sendConfirmationEmail } from "@/modules/bookings/confirmation-email";
import { ensureBookingTrackingToken } from "@/lib/tracking/operations-sync";
import { getEmailProvider } from "@/lib/email/email.provider";
import { renderMasterEmail } from "@/lib/email/email-template";
import { isVehicleDeparture, partySizeError, seatedGuests, seatsToReserve } from "@/modules/pricing/departure-pricing";
import { airportTransferLabel, airportTransferNote, airportTransferSchema, quoteAirportTransfer, type AirportTransferInput } from "@/modules/bookings/airport-transfer";
import { packageActivitiesNote, type StoredPackageActivity } from "@/modules/bookings/package-activities";
import { activityAddOnsError, activityAddOnsNote, activityParticipantsError, combinedAddOnNote, COMBINED_ADD_ONS, ACTIVITY_ADD_ONS, type ActivityAddOnId, type ActivityGuests } from "@/modules/bookings/activity-add-ons";
import { lookupPromo, normalizeCode, promoAppliesToTourCategories, promoAppliesToTransfer, type ResolvedPromo } from "@/modules/pricing/promo-codes";
import { priceBooking, transferPromoDiscount, type AddOnChoice } from "@/modules/pricing/booking-pricing";
import { referringAffiliateId } from "@/modules/affiliates/affiliate.repository";
import { earnCommission, reverseCommissionForRefund } from "@/modules/affiliates/commission";
import { sendCommissionEarnedEmail } from "@/modules/affiliates/partner-emails";
import { checkinLink, signBookingLink, voucherLink } from "@/lib/security/signed-links";
import { CUSTOMER_BOOKING_SELECT } from "@/modules/bookings/booking-lookup";
import { BALANCE_DUE_DAYS_BEFORE, DEPOSIT_PERCENT, DEPOSIT_MIN_DAYS_BEFORE, depositTerms, firstChargeCents, paymentSummary } from "@/modules/bookings/deposit";
import { policyDecision } from "@/modules/bookings/cancellation-policy";
import { resolveShuttlePickupTime } from "@/modules/shuttles/shuttle-timing";
import { ADMIN_NOTIFICATION_RECIPIENTS } from "@/modules/bookings/confirmation-email";
import { experienceTitle } from "@/modules/bookings/tour-itinerary";
import { pickupError } from "@/modules/bookings/pickup-rules";

export interface CreateBookingInput {
  holdToken?: string;
  departureId: string;
  customerId?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  /** Country picked in the phone field (ISO 3166 two letters); kept in priceSnapshot for Bókun. */
  customerCountry?: string;
  pickupStopId?: string;
  pickupCustomText?: string;
  pickupTime?: string;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  specialRequests?: string;
  /** Add-ons chosen by id (or stored name). Any price sent by a client is ignored. */
  addOns?: AddOnChoice[];
  promoCode?: string;
  /** Referral code from the vc_ref cookie; credited only to an ACTIVE partner. */
  affiliateCode?: string;
  /** Client-generated key for this checkout attempt; a retry with it returns the same booking. */
  idempotencyKey?: string;
  /** Pay everything now (default), or the deposit now and the balance later (modules/bookings/deposit.ts). */
  paymentPlan?: "FULL" | "DEPOSIT";
  /** Private tours only: airport arrival and departure for a transfer (modules/bookings/airport-transfer.ts). */
  airportTransfer?: AirportTransferInput;
  /** Activity add-ons the guest asks for (modules/bookings/activity-add-ons.ts); priced by the team. */
  activityAddOns?: ActivityAddOnId[];
  /** Who joins the activities, with ages; the whole party when not given. */
  activityGuests?: ActivityGuests;
  /** Combined add-ons (Ice Explorer + Skywalk): how many guests join; at most the party. */
  activityParticipants?: number;
  /** Private journeys, Day 1 only: the activities chosen, already checked and priced by package-booking.ts. */
  packageActivities?: StoredPackageActivity[];
  /** Originating surface; defaults to WEBSITE when omitted. */
  source?: "WEBSITE" | "CONCIERGE";
}

/** What the checkout should do next. */
export type NextStep = "PAY" | "CONFIRMED" | "START_AGAIN";

/** Payment state derived from the booking's payment records. */
export type PaymentState = "NOT_REQUIRED" | "PENDING" | "PAID" | "FAILED" | "REFUNDED";

export interface BookingResult {
  success: boolean;
  booking?: {
    id: string;
    bookingReference: string;
    voucherCode: string;
    totalAmount: number; // dollars, for display
    currency: string;
    status: string;
    paymentStatus: PaymentState;
    qrCodeUrl: string | null;
    /** Signed link to the voucher page (also emailed), and its token for API calls. */
    voucherUrl: string;
    voucherToken: string;
    paymentPlan: "FULL" | "DEPOSIT";
    /** DEPOSIT plan only (dollars). */
    depositAmount?: number;
    amountPaid?: number;
    balanceDue?: number;
    balanceDueAt?: Date | null;
    balancePaidAt?: Date | null;
  };
  /** Present when the guest still has to pay in the browser (Stripe Payment Element). */
  payment?: { provider: string; clientSecret: string; amount: number; currency: string };
  nextStep?: NextStep;
  /** True when this answered a retry with the booking an earlier request made. */
  replayed?: boolean;
  error?: string;
}

function newReference() {
  return `VC-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function newVoucherCode() {
  return `VOUCH-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

/** A reason to refuse the booking, thrown inside the transaction so everything rolls back. */
class BookingRefused extends Error {}

export function paymentState(booking: { totalAmount: number }, payments: Pick<Payment, "status">[]): PaymentState {
  if (payments.some((p) => p.status === "REFUNDED")) return "REFUNDED";
  if (payments.some((p) => p.status === "SUCCEEDED")) return "PAID";
  if (payments.some((p) => p.status === "PENDING")) return "PENDING";
  if (payments.some((p) => p.status === "FAILED")) return "FAILED";
  return booking.totalAmount === 0 ? "NOT_REQUIRED" : "PENDING";
}

export function nextStepFor(status: string): NextStep {
  if (status === "CONFIRMED" || status === "PAID_UNSYNCED" || status === "COMPLETED") return "CONFIRMED";
  if (status === "PENDING_PAYMENT") return "PAY";
  return "START_AGAIN";
}

export function bookingDto(booking: Booking, payments: Pick<Payment, "status" | "amount">[]) {
  return {
    id: booking.id,
    bookingReference: booking.bookingReference,
    voucherCode: booking.voucherCode,
    totalAmount: booking.totalAmount / 100,
    currency: booking.currency,
    status: booking.status,
    paymentStatus: paymentState(booking, payments),
    qrCodeUrl: booking.qrCodeUrl,
    voucherUrl: voucherLink(booking.bookingReference),
    voucherToken: signBookingLink(booking.bookingReference, "voucher"),
    ...paymentSummary(booking, payments),
  };
}

/**
 * Answers a retried submission with the booking its first attempt made. A key reused for a
 * different booking (other departure, guest or party) is refused.
 */
async function replayBooking(key: string, input: CreateBookingInput): Promise<BookingResult | null> {
  // A twin request may still be starting its payment; give it a moment to settle (double-click).
  for (let attempt = 0; ; attempt++) {
    const existing = await prisma.booking.findUnique({ where: { idempotencyKey: key }, include: { payments: true } });
    if (!existing) return null;
    const same =
      existing.tourDepartureId === input.departureId &&
      existing.customerEmail.toLowerCase() === input.customerEmail.toLowerCase() &&
      existing.adultsCount === input.adultsCount &&
      existing.childrenCount === input.childrenCount &&
      existing.infantsCount === input.infantsCount;
    if (!same) return { success: false, error: "This checkout was already used for a different booking. Please reload the page and try again." };

    let payment: BookingResult["payment"];
    if (existing.status === "PENDING_PAYMENT" && existing.totalAmount > 0) {
      const pending = existing.payments.find((p) => p.status === "PENDING");
      const provider = getPaymentProvider();
      // Staff bookings paid offline (Quick Book) have no online payment to look up.
      const online = pending && pending.provider !== "offline" ? pending : null;
      const intent = online && provider.retrievePaymentIntent ? await provider.retrievePaymentIntent(online.transactionId) : null;
      if (!intent?.clientSecret || intent.paid) {
        if (attempt < 15) {
          await new Promise((resolve) => setTimeout(resolve, 200));
          continue;
        }
        return { success: false, error: "Your booking is still being set up. Please wait a moment and try again." };
      }
      payment = { provider: provider.name, clientSecret: intent.clientSecret, amount: firstChargeCents(existing) / 100, currency: existing.currency };
    }
    return { success: true, booking: bookingDto(existing, existing.payments), payment, nextStep: nextStepFor(existing.status), replayed: true };
  }
}

function isUniqueViolation(error: unknown, field: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002" &&
    JSON.stringify(error.meta?.target ?? "").includes(field)
  );
}

/** Staff bookings (Quick Book, modules/admin/booking-admin.ts): paid outside the online checkout. */
export interface CreateBookingOptions {
  /** Don't start an online payment: the caller records how the guest paid, then confirms. */
  offlinePayment?: boolean;
  /** Staff may still book after online booking closes, up to the departure time. */
  allowAfterCutoff?: boolean;
  /** Don't start a payment here: the caller pays several bookings together (package-booking.ts). */
  deferPayment?: boolean;
  /** Server-side discount (package deals), used only when the guest gave no promo code. */
  discount?: { percent: number; label: string };
  /**
   * A package's promo code (package-booking.ts), taken off on top of the package price: a percent
   * code from every day, a fixed-amount code from Day 1 only. `countsUse` on Day 1 only, so one
   * package uses the code once (promoUses counts priceSnapshot.promo.code).
   */
  packagePromo?: { promo: ResolvedPromo; countsUse: boolean };
  /** A private package's vehicle limit when above the departure's seats (Four-Day: 14 guests). */
  vehicleMaxGuests?: number;
}

export async function createBooking(input: CreateBookingInput, options: CreateBookingOptions = {}): Promise<BookingResult> {
  if (input.adultsCount < 1) return { success: false, error: "At least one adult is required." };
  // Infants take a seat where they pay (departure infantPrice set), and ride free on a lap otherwise.
  const priced = await prisma.tourDeparture.findUnique({ where: { id: input.departureId }, select: { infantPrice: true } });
  const totalSeats = seatedGuests(priced ?? {}, { adults: input.adultsCount, children: input.childrenCount, infants: input.infantsCount });

  if (input.idempotencyKey) {
    const replay = await replayBooking(input.idempotencyKey, input);
    if (replay) return replay;
  }

  // Seats from expired holds and unpaid bookings on this departure come back first.
  await freeExpiredSeats({ departureId: input.departureId });
  // Never more seats than Bókun has left (when Bókun is connected).
  const bokunRefusal = await bokunSeatsError(input.departureId, totalSeats, { holdToken: input.holdToken });
  if (bokunRefusal) return { success: false, error: bokunRefusal };

  let booking: Booking;
  try {
    booking = await prisma.$transaction(async (tx) => {
      const now = new Date();
      let holdRecord = null;
      if (input.holdToken) {
        holdRecord = await tx.reservationHold.findUnique({ where: { holdToken: input.holdToken } });
        if (!holdRecord || holdRecord.status !== "ACTIVE" || holdRecord.expiresAt < now) {
          throw new BookingRefused("Reservation hold expired. Please select your seats again.");
        }
        if (holdRecord.tourDepartureId !== input.departureId) {
          throw new BookingRefused("This reservation hold is for a different departure.");
        }
      }

      const departure = await tx.tourDeparture.findUnique({
        where: { id: input.departureId },
        include: { tour: true, shuttleRoute: true },
      });
      if (!departure || departure.status !== "ACTIVE") throw new BookingRefused("Departure not found");
      const notSellable = inventoryError(departure) ?? startTimeError(departure.tour?.slug, departure.departureTime);
      if (notSellable) throw new BookingRefused(notSellable);
      const closed = options.allowAfterCutoff
        ? getMountainTimeInstant(departure.date, departure.departureTime) <= now && "This departure has already left."
        : bookingClosedError(departure);
      if (closed) throw new BookingRefused(closed);
      if (departure.tour?.bookingMode === "ENQUIRY") {
        throw new BookingRefused("This experience is booked on request. Please send us an enquiry.");
      }

      const partyError = partySizeError(departure, totalSeats, options.vehicleMaxGuests);
      if (partyError) throw new BookingRefused(partyError);

      // Capacity: shared departures take one seat per guest, private ones the whole vehicle
      const isVehicle = isVehicleDeparture(departure);
      if (input.airportTransfer && !isVehicle) throw new BookingRefused("Airport transfers can be added to private tours only.");
      const activityAddOns = Array.from(new Set(input.activityAddOns ?? []));
      const addOnRefusal = activityAddOnsError(activityAddOns, departure.tour?.slug, formatDateOnly(departure.date));
      if (addOnRefusal) throw new BookingRefused(addOnRefusal);
      const participantsRefusal = activityParticipantsError(activityAddOns, input.activityParticipants, totalSeats);
      if (participantsRefusal) throw new BookingRefused(participantsRefusal);
      const combinedAddOns = activityAddOns.filter((id) => COMBINED_ADD_ONS.has(id));
      const ageAddOns = activityAddOns.filter((id) => !COMBINED_ADD_ONS.has(id));
      const reservedSeats = seatsToReserve(departure, totalSeats);

      // The hold is claimed once: a second request with the same hold finds it no longer ACTIVE.
      if (holdRecord) {
        const claimed = await tx.reservationHold.updateMany({
          where: { id: holdRecord.id, status: "ACTIVE", expiresAt: { gte: now } },
          data: { status: "CONVERTED" },
        });
        if (claimed.count === 0) throw new BookingRefused("Reservation hold expired. Please select your seats again.");
      }
      if (!(await takeBookedSeats(tx, departure.id, reservedSeats, holdRecord?.seatsCount ?? 0))) {
        const fresh = await tx.tourDeparture.findUniqueOrThrow({ where: { id: departure.id } });
        const available = fresh.capacityTotal - (fresh.capacityBooked + Math.max(0, fresh.capacityHeld - (holdRecord?.seatsCount ?? 0)));
        throw new BookingRefused(
          isVehicle
            ? "This private vehicle is already booked for this departure."
            : available <= 0
              ? "Tickets Sold Out. This departure is fully booked (0 seats are available)."
              : `Requested ${totalSeats} seats, but only ${Math.max(0, available)} seats are available.`,
        );
      }

      // Promo code: checked again here (dates, on/off, use limit, and scope). One booking at a
      // time per code, so two guests can't both take the last use. A code we don't know is ignored
      // (it may be a partner's voucher code, which only credits the partner).
      const tourCategory = departure.tour?.category ?? (departure.shuttleRouteId ? "SHUTTLE" : undefined);
      const hasTransferInput = Boolean(input.airportTransfer);
      let promo: ResolvedPromo | null = null;
      if (input.promoCode?.trim()) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"promo:" + normalizeCode(input.promoCode)}))`;
        const found = await lookupPromo(input.promoCode, tx, now, { categories: [tourCategory], hasAirportTransfer: hasTransferInput });
        if (found.ok) promo = found.promo;
        else if (found.reason !== "unknown") throw new BookingRefused(`${found.error} Please remove it and try again.`);
      }
      const promoAppliesToTours = promo ? promoAppliesToTourCategories(promo.appliesTo, [tourCategory]) : false;
      const totals = priceBooking(departure, { adults: input.adultsCount, children: input.childrenCount, infants: input.infantsCount }, input.addOns, promoAppliesToTours ? promo : null, options.discount?.percent);
      // A package's promo code, after the package price (owner, 2026-11-20).
      let packagePromo: (ResolvedPromo & { discountCents: number; appliesToTours: boolean; appliesToTransfer: boolean }) | null = null;
      if (options.packagePromo) {
        let p = options.packagePromo.promo;
        if (options.packagePromo.countsUse) {
          // Checked again under the code's lock, like a single booking, so two guests can't take the last use.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"promo:" + normalizeCode(p.code)}))`;
          const found = await lookupPromo(p.code, tx, now, { categories: [tourCategory], hasAirportTransfer: hasTransferInput });
          if (!found.ok) throw new BookingRefused(`${found.error} Please remove it and try again.`);
          p = found.promo;
        }
        const pkgAppliesToTours = promoAppliesToTourCategories(p.appliesTo, [tourCategory]);
        const pkgAppliesToTransfer = promoAppliesToTransfer(p.appliesTo);
        const left = totals.fareCents - totals.discountCents;
        const extra = !pkgAppliesToTours
          ? 0
          : p.amountOffCents
            ? options.packagePromo.countsUse
              ? Math.min(p.amountOffCents, left)
              : 0
            : Math.round((left * (p.percentOff ?? 0)) / 100);
        if (extra > 0) {
          totals.discountCents += extra;
          totals.totalCents -= extra;
        }
        packagePromo = { ...p, discountCents: extra, appliesToTours: pkgAppliesToTours, appliesToTransfer: pkgAppliesToTransfer };
      }
      // Airport transfer (private tours): charged with the tour when it has a price, never discounted
      // by the package's own 10%. Transfer-only or combined promos may discount it.
      const partySize = input.adultsCount + input.childrenCount + input.infantsCount;
      if (input.airportTransfer && partySize < 2) {
        throw new BookingRefused("Airport transfer is available only for bookings with two or more guests.");
      }
      // Priced here, never from the page: per transfer by where the guest stays, a round trip is two.
      let transfer: ReturnType<typeof airportTransferSchema.parse> | null = null;
      if (input.airportTransfer) {
        const parsed = airportTransferSchema.safeParse(input.airportTransfer);
        if (!parsed.success) throw new BookingRefused(parsed.error.issues[0]?.message ?? "Check your airport transfer details.");
        transfer = parsed.data;
        if (!transfer.area) throw new BookingRefused("Choose where you're staying (Banff, Canmore or Lake Louise) for the airport transfer price.");
      }
      const transferQuote = transfer ? quoteAirportTransfer(transfer, partySize) : null;
      const transferCents = transferQuote?.totalCents ?? null;
      if (transfer && transferQuote?.unitCents != null) {
        totals.addOns.push({ name: airportTransferLabel(transfer), priceCents: transferQuote.unitCents, quantity: transferQuote.transfers });
        totals.addOnsCents += transferQuote.unitCents * transferQuote.transfers;
        totals.totalCents += transferQuote.unitCents * transferQuote.transfers;
      }
      // If a transfer-only code was given on a booking without a priced transfer (e.g. >14 guests TBC), refuse it.
      if (((packagePromo && !packagePromo.appliesToTours && options.packagePromo?.countsUse) || (promo && !promoAppliesToTours)) && (transferCents == null || transferCents <= 0)) {
        throw new BookingRefused("This promo code applies to eligible priced airport transfers only. Contact our team for a custom transfer quote.");
      }
      // The promo code also comes off the airport transfer when AIRPORT_TRANSFER is in scope (owner, 2026-11-27).
      const transferCoupon: (ResolvedPromo & { alreadyOffCents: number }) | null = packagePromo
        ? packagePromo.appliesToTransfer && (options.packagePromo!.countsUse || !packagePromo.amountOffCents)
          ? { ...packagePromo, alreadyOffCents: packagePromo.discountCents }
          : null
        : promo && promoAppliesToTransfer(promo.appliesTo)
          ? { ...promo, alreadyOffCents: totals.discountCents }
          : null;
      const transferDiscountCents = transferCents != null && transferCoupon ? transferPromoDiscount(transferCents, transferCoupon, transferCoupon.alreadyOffCents) : 0;
      if (transferDiscountCents > 0) {
        totals.addOns.push({ name: `Promo ${transferCoupon!.code}: airport transfer discount`, priceCents: -transferDiscountCents, quantity: 1 });
        totals.addOnsCents -= transferDiscountCents;
        totals.totalCents -= transferDiscountCents;
      }
      // Private journeys' activities: charged with Day 1 once priced, never discounted.
      const packageActivities = input.packageActivities ?? [];
      if (packageActivities.length > 0 && !isVehicle) throw new BookingRefused("Add-on activities can be added to private journeys only.");
      for (const a of packageActivities) {
        if (a.priceCents == null) continue;
        totals.addOns.push({ name: `${a.name} (activity)`, priceCents: a.priceCents, quantity: 1 });
        totals.addOnsCents += a.priceCents;
        totals.totalCents += a.priceCents;
      }
      // Deposit: online checkout only (staff bookings record their own payment), far enough ahead.
      // Package days (deferPayment) take one too; package-booking.ts charges every day's deposit at once.
      const deposit =
        input.paymentPlan === "DEPOSIT" && !options.offlinePayment
          ? depositTerms(totals.totalCents, getMountainTimeInstant(departure.date, departure.departureTime), now)
          : null;
      if (input.paymentPlan === "DEPOSIT" && !options.offlinePayment && !deposit) {
        throw new BookingRefused(
          `A ${DEPOSIT_PERCENT}% deposit is available for departures at least ${DEPOSIT_MIN_DAYS_BEFORE} days away. Please choose to pay in full.`,
        );
      }
      const bookingReference = newReference();
      // Exactly what the booking was priced with, so later price changes never alter it.
      const priceSnapshot = {
        version: 1,
        pricedAt: now.toISOString(),
        currency: departure.currency,
        pricing: isVehicle ? "PER_VEHICLE" : "PER_GUEST",
        adultUnitCents: departure.price,
        childUnitCents: isVehicle ? null : (departure.childPrice ?? departure.price),
        infantUnitCents: isVehicle ? null : departure.infantPrice,
        party: { adults: input.adultsCount, children: input.childrenCount, infants: input.infantsCount },
        fareCents: totals.fareCents,
        promo: packagePromo
          ? options.packagePromo!.countsUse
            ? {
                code: packagePromo.code,
                percent: packagePromo.appliesToTours ? (packagePromo.percentOff ?? 0) : 0,
                ...(packagePromo.appliesToTours && packagePromo.amountOffCents ? { amountOffCents: packagePromo.amountOffCents } : {}),
                ...(packagePromo.appliesToTransfer && !packagePromo.appliesToTours ? { transferOnly: true } : {}),
                appliesTo: packagePromo.appliesTo,
                promoDiscountCents: packagePromo.discountCents,
                ...(transferDiscountCents > 0 ? { transferDiscountCents } : {}),
                packageDiscount: { label: options.discount?.label, percent: totals.discountPercent },
              }
            : {
                code: options.discount?.label,
                percent: totals.discountPercent,
                ...(packagePromo.discountCents > 0
                  ? {
                      packagePromo: {
                        code: packagePromo.code,
                        percent: packagePromo.percentOff ?? 0,
                        promoDiscountCents: packagePromo.discountCents,
                      },
                    }
                  : {}),
              }
          : promo && (totals.discountCents > 0 || transferDiscountCents > 0)
            ? {
                code: promo.code,
                percent: promoAppliesToTours ? totals.discountPercent : 0,
                ...(promoAppliesToTours && promo.amountOffCents ? { amountOffCents: promo.amountOffCents } : {}),
                ...(!promoAppliesToTours && transferDiscountCents > 0 ? { transferOnly: true } : {}),
                appliesTo: promo.appliesTo,
                ...(transferDiscountCents > 0 ? { transferDiscountCents } : {}),
              }
            : totals.discountCents > 0
              ? { code: options.discount?.label, percent: totals.discountPercent }
              : null,
        discountCents: totals.discountCents,
        addOns: totals.addOns,
        addOnsCents: totals.addOnsCents,
        taxCents: 0,
        totalCents: totals.totalCents,
        inventorySource: departure.inventorySource,
        customerCountry: knownCountry(input.customerCountry) ?? undefined,
        ...(input.source === "CONCIERGE" ? { bookingSource: "CONCIERGE" } : {}),
        // priceCents null: the team confirms the price (13+ guests); otherwise it is in addOns.
        // type, transfers (2 for a round trip), unitCents (one way) and priceCents (all transfers).
        ...(transfer && transferQuote
          ? {
              airportTransfer: {
                ...transfer,
                guests: partySize,
                transfers: transferQuote.transfers,
                unitCents: transferQuote.unitCents,
                priceCents: transferCents,
                ...(transferDiscountCents > 0 ? { discountCents: transferDiscountCents, promoCode: transferCoupon!.code } : {}),
              },
            }
          : {}),
        // Each activity with who joins it; priceCents null = the team confirms the price.
        ...(packageActivities.length > 0 ? { packageActivities } : {}),
        // Requested, not charged: the price varies and the team confirms it.
        ...(activityAddOns.length > 0
          ? {
              // A combined add-on is a ticket request (status REQUESTED) for a number of participants,
              // invoiced separately by staff; it never becomes part of the tour payment.
              activityAddOns: activityAddOns.map((id) =>
                COMBINED_ADD_ONS.has(id)
                  ? { id, name: ACTIVITY_ADD_ONS[id], priceCents: null, status: "REQUESTED", participants: input.activityParticipants, invoicedSeparately: true }
                  : { id, name: ACTIVITY_ADD_ONS[id], priceCents: null },
              ),
              ...(input.activityGuests ? { activityGuests: input.activityGuests } : {}),
            }
          : {}),
      };

      const stop = input.pickupStopId ? await tx.shuttleStop.findUnique({ where: { id: input.pickupStopId } }) : null;
      const isShuttle = Boolean(
        departure.shuttleRouteId ||
        departure.shuttleRoute ||
        departure.tour?.category === "SHUTTLE" ||
        departure.tour?.slug?.includes("shuttle"),
      );
      // Shared tours: no Lake Louise pickup; shuttles & shared tours: listed stops only; private custom addresses: Canmore/Banff only.
      const pickupRefusal = pickupError(departure.tour, stop, input.pickupCustomText, {
        isShuttle,
        allowCustomPickup: options.offlinePayment,
      });
      if (pickupRefusal) throw new BookingRefused(pickupRefusal);
      const resolvedPickupTime = resolveShuttlePickupTime({
        departureTime: formatTimeOfDay(departure.departureTime),
        town: stop?.town,
        stopName: stop?.name,
        customText: input.pickupCustomText,
        storedPickupTime: input.pickupTime,
        isShuttle,
      });

      const created = await tx.booking.create({
        data: {
          bookingReference,
          idempotencyKey: input.idempotencyKey,
          customerId: input.customerId,
          // A partner's own coupon credits that partner (it beats a referral link); otherwise the link.
          affiliateId: await referringAffiliateId((promo ?? packagePromo)?.affiliateCode ?? input.affiliateCode, { customerId: input.customerId, customerEmail: input.customerEmail }),
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          customerPhone: input.customerPhone,
          tourDepartureId: input.departureId,
          pickupStopId: input.pickupStopId,
          pickupCustomText: input.pickupCustomText,
          pickupTime: resolvedPickupTime,
          adultsCount: input.adultsCount,
          childrenCount: input.childrenCount,
          infantsCount: input.infantsCount,
          totalSeats,
          subtotal: totals.fareCents - totals.discountCents,
          tax: 0,
          addOnsTotal: totals.addOnsCents,
          totalAmount: totals.totalCents,
          currency: departure.currency,
          status: "PENDING_PAYMENT",
          priceSnapshot,
          paymentPlan: deposit ? "DEPOSIT" : "FULL",
          depositAmount: deposit?.depositCents ?? null,
          balanceDueAt: deposit?.balanceDueAt ?? null,
          paymentExpiresAt: new Date(now.getTime() + PENDING_PAYMENT_MINUTES * 60_000),
          specialRequests:
            transfer || activityAddOns.length > 0 || packageActivities.length > 0
              ? [
                  transfer ? airportTransferNote(transfer, partySize) : null,
                  packageActivities.length > 0 ? packageActivitiesNote(packageActivities) : null,
                  ...combinedAddOns.map((id) => combinedAddOnNote(id, input.activityParticipants ?? 0, totalSeats)),
                  ageAddOns.length > 0
                    ? activityAddOnsNote(ageAddOns, input.activityGuests ?? { adults: input.adultsCount, children: input.childrenCount, infants: input.infantsCount })
                    : null,
                  input.specialRequests,
                ]
                  .filter(Boolean)
                  .join("\n")
              : input.specialRequests,
          voucherCode: newVoucherCode(),
          // Staff scan this to check the guest in; it carries a signature, not the guest's details.
          qrCodeUrl: await QRCode.toDataURL(checkinLink(bookingReference), { margin: 1, width: 300 }),
          items: { create: totals.addOns.map((a) => ({ name: a.name, price: a.priceCents, quantity: a.quantity })) },
        },
      });

      if (holdRecord) await tx.reservationHold.update({ where: { id: holdRecord.id }, data: { bookingId: created.id } });
      await tx.auditLog.create({
        data: {
          action: "BOOKING_CREATED",
          entityType: "Booking",
          entityId: created.id,
          details: { status: "PENDING_PAYMENT", totalCents: totals.totalCents, seats: reservedSeats, viaHold: Boolean(holdRecord), ...(deposit ? { depositCents: deposit.depositCents } : {}) },
        },
      });
      return created;
    });
  } catch (error) {
    // A twin request with the same key won the race (or claimed the hold first): answer with its booking.
    if (input.idempotencyKey && (error instanceof BookingRefused || isUniqueViolation(error, "idempotencyKey"))) {
      const replay = await replayBooking(input.idempotencyKey, input);
      if (replay) return replay;
    }
    if (error instanceof BookingRefused) return { success: false, error: error.message };
    throw error;
  }

  if (options.offlinePayment || options.deferPayment) return { success: true, booking: bookingDto(booking, []), nextStep: "PAY" };

  // Start the payment outside the transaction (network call). Free bookings (100% promo) skip it.
  // A DEPOSIT booking is charged only its deposit now.
  const provider = getPaymentProvider();
  const charge = firstChargeCents(booking);
  const kind = booking.paymentPlan === "DEPOSIT" ? "DEPOSIT" : "FULL";
  let intent: Awaited<ReturnType<typeof provider.createPaymentIntent>> | null = null;
  if (charge > 0) {
    try {
      intent = await provider.createPaymentIntent({
        amount: charge,
        currency: booking.currency,
        bookingReference: booking.bookingReference,
        customerEmail: booking.customerEmail,
        metadata: { kind },
      });
    } catch (error) {
      console.error("Payment could not be started:", (error as Error).message);
      await failPendingBooking(booking.bookingReference, "payment could not be started");
      return { success: false, error: "We couldn't start the payment. Please try again." };
    }
    await prisma.payment.create({
      data: {
        bookingId: booking.id,
        amount: charge,
        currency: booking.currency,
        provider: provider.name,
        transactionId: intent.intentId,
        kind,
        status: "PENDING",
      },
    });
  }

  // Only a completed payment (instant mock, or nothing to pay) confirms here; Stripe confirms via its webhook.
  const paidNow = !intent || intent.paid;
  const finalBooking = paidNow ? (await confirmPaidBooking(booking.bookingReference)) ?? booking : booking;
  const payments = await prisma.payment.findMany({ where: { bookingId: booking.id }, select: { status: true, amount: true } });

  return {
    success: true,
    booking: bookingDto(finalBooking, payments),
    payment:
      intent && !paidNow
        ? { provider: provider.name, clientSecret: intent.clientSecret, amount: charge / 100, currency: booking.currency }
        : undefined,
    nextStep: nextStepFor(finalBooking.status),
  };
}

export interface VerifiedPayment {
  /** Amount the provider says was paid, in cents. */
  amount: number;
  currency: string;
  /** The provider's payment (intent) id. */
  transactionId?: string;
}

/**
 * Marks a paid booking confirmed (idempotent) and emails the voucher. Called right after an
 * instant payment, or by the Stripe webhook with the amount Stripe reports. A payment that
 * doesn't match the booking's total, or that arrives after the booking expired or was cancelled,
 * never confirms it: it is recorded and flagged for staff (nightly reconciliation lists it).
 */
export async function confirmPaidBooking(reference: string, verified?: VerifiedPayment) {
  const booking = await prisma.booking.findUnique({
    where: { bookingReference: reference },
    include: { tourDeparture: { include: { tour: true, shuttleRoute: true } }, pickupStop: true },
  });
  if (!booking) return null;
  const transactionId = verified?.transactionId;
  if ((booking.status === "CONFIRMED" || booking.status === "COMPLETED") && transactionId) {
    await settleAfterStaffApproval(booking, transactionId);
    return booking;
  }
  if (!["PENDING_PAYMENT", "EXPIRED", "CANCELLED"].includes(booking.status)) return booking; // already handled (webhook retries)

  // A DEPOSIT booking is confirmed by its deposit; anything else by its total.
  const expected = firstChargeCents(booking);
  if (verified && (verified.amount !== expected || verified.currency.toUpperCase() !== booking.currency.toUpperCase())) {
    await flagBooking(booking.id, "PAYMENT_AMOUNT_MISMATCH", `Payment ${transactionId ?? ""} of ${verified.amount} ${verified.currency.toUpperCase()} doesn't match the amount due ${expected} ${booking.currency}; not confirmed.`, booking.adminNotes);
    return booking;
  }

  if (booking.status === "EXPIRED" || booking.status === "CANCELLED") {
    if (!transactionId) return booking;
    // Money arrived for a booking whose seats were already released: keep the record true and
    // leave it to staff to refund or rebook by hand.
    const recorded = await prisma.payment.updateMany({
      where: { bookingId: booking.id, transactionId, status: { in: ["PENDING", "FAILED"] } },
      data: { status: "SUCCEEDED" },
    });
    if (recorded.count > 0) {
      await flagBooking(booking.id, "LATE_PAYMENT", `Payment ${transactionId} succeeded after the booking was ${booking.status.toLowerCase()}; seats were released. Refund or rebook by hand.`, booking.adminNotes);
    }
    return booking;
  }

  const confirmedNow = await prisma.$transaction(async (tx) => {
    const moved = await transitionBooking(tx, booking.id, ["PENDING_PAYMENT"], "CONFIRMED", { transactionId: transactionId ?? null });
    if (!moved) return null;
    await tx.payment.updateMany({
      where: { bookingId: booking.id, status: "PENDING" },
      data: { status: "SUCCEEDED", ...(transactionId ? { transactionId } : {}) },
    });
    // Partner commission is earned only here, on a verified payment, in the same transaction. A
    // DEPOSIT booking earns it when the balance is paid (deposit-payments.ts), on the full total.
    if (booking.paymentPlan === "DEPOSIT") return { commission: null };
    return { commission: await earnCommission(tx, booking.id, verified?.amount ?? booking.totalAmount) };
  });
  const updated = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
  if (!confirmedNow) return updated; // a concurrent call confirmed (and emailed) it
  await ensureBookingTrackingToken({
    id: updated.id,
    status: updated.status,
    trackingToken: updated.trackingToken,
    trackingTokenExpiresAt: updated.trackingTokenExpiresAt,
    tourDate: booking.tourDeparture?.date,
  }).catch((e) => console.error("Tracking token mint failed:", (e as Error).message));
  if (confirmedNow.commission) notifyCommissionEarned(confirmedNow.commission.affiliateId, booking.bookingReference, confirmedNow.commission.amountCents, booking.currency);

  // One email with the PDF itinerary; a multi-day trip's goes out when its last day confirms.
  // Awaited so the claim and any failure are recorded before this returns; it never throws here.
  await sendConfirmationEmail(booking.bookingReference).catch((e) => console.error("Confirmation email failed:", (e as Error).message));

  return updated;
}

/** "Friday, 13 March 2026" in Banff time. */
export function balanceDueLabel(at: Date | null) {
  if (!at) return `${BALANCE_DUE_DAYS_BEFORE} days before departure`;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(at);
}

/** Notes a problem on the booking for staff, in the audit log and as an open flag (Admin → Bookings → Flags). */
export async function flagBooking(bookingId: string, action: "PAYMENT_AMOUNT_MISMATCH" | "LATE_PAYMENT", note: string, existingNotes: string | null) {
  console.warn(`Booking ${bookingId} flagged: ${action}`);
  await prisma.$transaction([
    prisma.booking.update({ where: { id: bookingId }, data: { adminNotes: [existingNotes, note].filter(Boolean).join("\n") } }),
    prisma.auditLog.create({ data: { action, entityType: "Booking", entityId: bookingId, details: { note } } }),
    prisma.bookingFlag.create({ data: { bookingId, type: action, note } }),
  ]);
}

/**
 * A card payment that finished after staff approved the booking by hand (admin "Approve", which
 * marks the unfinished online payment FAILED). It pays a PAYMENT_DUE left open by the approval;
 * otherwise the guest has paid twice and staff are flagged to refund one. Webhook retries find no
 * FAILED row to move and do nothing.
 */
async function settleAfterStaffApproval(booking: { id: string; adminNotes: string | null; currency: string }, transactionId: string) {
  const moved = await prisma.payment.updateMany({ where: { bookingId: booking.id, transactionId, status: "FAILED" }, data: { status: "SUCCEEDED" } });
  if (moved.count === 0) return;
  const due = await prisma.bookingFlag.findFirst({ where: { bookingId: booking.id, type: "PAYMENT_DUE", status: "OPEN" } });
  const payment = await prisma.payment.findUnique({ where: { transactionId }, select: { amount: true } });
  if (due && payment && payment.amount < (due.amountCents ?? 0)) {
    // Part of what's due (a deposit-sized card payment): the flag keeps the rest.
    await prisma.bookingFlag.update({
      where: { id: due.id },
      data: { amountCents: (due.amountCents ?? 0) - payment.amount, note: `${due.note} Paid ${(payment.amount / 100).toFixed(2)} ${booking.currency} online (${transactionId}).` },
    });
    return;
  }
  if (due) {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.bookingFlag.updateMany({
        where: { id: due.id, status: "OPEN" },
        data: { status: "RESOLVED", resolvedAt: new Date(), resolution: `Paid online (${transactionId}).` },
      });
      if (claimed.count === 1) {
        const paid = await tx.payment.aggregate({ where: { bookingId: booking.id, status: "SUCCEEDED" }, _sum: { amount: true } });
        await earnCommission(tx, booking.id, paid._sum.amount ?? 0);
      }
    });
    return;
  }
  await flagBooking(booking.id, "LATE_PAYMENT", `Payment ${transactionId} succeeded after staff approved the booking and recorded another payment: the guest may have paid twice. Refund one by hand.`, booking.adminNotes);
}

/** Payment failed or was never completed: cancel the pending booking and release its seats (once). */
export async function failPendingBooking(reference: string, reason: string) {
  const booking = await prisma.booking.findUnique({ where: { bookingReference: reference } });
  if (!booking || booking.status !== "PENDING_PAYMENT") return false;
  return await prisma.$transaction(async (tx) => {
    const ended = await endBooking(tx, booking, ["PENDING_PAYMENT"], "CANCELLED", reason);
    if (ended) {
      await tx.booking.update({ where: { id: booking.id }, data: { adminNotes: [booking.adminNotes, `Payment not completed: ${reason}`].filter(Boolean).join("\n") } });
    }
    return ended;
  });
}

/** Expires bookings whose payment window has passed and frees their seats (run by the jobs). */
export async function expireUnpaidBookings(now = new Date()) {
  return (await freeExpiredSeats({ now })).bookings;
}

export async function getBookingByReference(reference: string) {
  const normalized = reference.trim().toUpperCase();
  const booking = await prisma.booking.findUnique({
    where: { bookingReference: normalized },
    include: {
      tourDeparture: { include: { tour: true, shuttleRoute: true } },
      pickupStop: true,
      items: true,
      payments: true,
      review: true,
    },
  });
  if (booking) {
    const isShuttle = Boolean(
      booking.tourDeparture.shuttleRouteId ||
      booking.tourDeparture.shuttleRoute ||
      booking.tourDeparture.tour?.category === "SHUTTLE" ||
      booking.tourDeparture.tour?.slug?.includes("shuttle"),
    );
    booking.pickupTime = resolveShuttlePickupTime({
      departureTime: formatTimeOfDay(booking.tourDeparture.departureTime),
      town: booking.pickupStop?.town,
      stopName: booking.pickupStop?.name,
      customText: booking.pickupCustomText,
      storedPickupTime: booking.pickupTime,
      isShuttle,
    });
  }
  return booking;
}

/** Cancels a booking for its owner (the caller has already proved ownership). */
export async function cancelBooking(reference: string, customerEmail?: string) {
  const booking = await prisma.booking.findUnique({
    where: { bookingReference: reference },
    include: { tourDeparture: { include: { tour: true, shuttleRoute: true } }, payments: true },
  });
  if (!booking) return { success: false, error: "Booking reference not found" };
  if (!customerEmail || booking.customerEmail.toLowerCase() !== customerEmail.toLowerCase()) {
    return { success: false, error: "Unauthorized: Booking belongs to another account or email not provided" };
  }
  if (booking.status === "CANCELLED" || booking.status === "REFUNDED" || booking.status === "EXPIRED") {
    return { success: false, error: "Booking is already cancelled" };
  }

  // Booking & Cancellation Policy (cancellation-policy.ts): 24 hours for shared tours and shuttles,
  // 72 for private tours (80% back on private packages), in Mountain Time.
  const policy = await policyDecision(booking);
  if (!policy.eligible) {
    return {
      success: false,
      error: `Cancellation window closed. This booking can be cancelled for a refund up to ${policy.cutoffHours} hours before ${policy.keepPercent > 0 ? "the earliest booked service of the package" : "departure"}; that is ${Math.max(0, Math.round(policy.hoursLeft))} hours away.`,
    };
  }

  // The status move is the claim, so a double-submitted cancel releases the seats once.
  const cancelledNow = await prisma.$transaction((tx) =>
    endBooking(tx, booking, ["PENDING_PAYMENT", "CONFIRMED", "PAID_UNSYNCED"], "CANCELLED", "cancelled by guest"),
  );
  if (!cancelledNow) return { success: false, error: "Booking is already cancelled" };
  // The guest cancelled it themselves, so an open request to staff is answered.
  await prisma.bookingFlag.updateMany({
    where: { bookingId: booking.id, type: "CANCEL_REQUEST", status: "OPEN" },
    data: { status: "RESOLVED", resolvedAt: new Date(), resolution: "Guest cancelled the booking themselves." },
  });
  const updated = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });

  // Outside the transaction: the payment provider is a network call.
  let refundedCents = 0;
  let failedCents = 0;
  const failures: string[] = [];
  // The policy refund, taken from the balance payment first (what is kept stays on the deposit).
  let budget = policy.refundCents;
  const succeeded = booking.payments.filter((p) => p.status === "SUCCEEDED").sort((a, b) => (a.kind === "BALANCE" ? -1 : 0) - (b.kind === "BALANCE" ? -1 : 0));
  for (const payment of succeeded) {
    const amount = Math.min(payment.amount, budget);
    budget -= amount;
    if (amount <= 0) continue;
    try {
      const refund = await getPaymentProvider().refundPayment(payment.transactionId, amount, { bookingReference: booking.bookingReference });
      if (refund.success) {
        refundedCents += amount;
        // A payment only partly refunded (the deposit kept) stays SUCCEEDED for what was kept.
        if (amount >= payment.amount) await prisma.payment.update({ where: { id: payment.id }, data: { status: "REFUNDED" } });
        // Keyed by the provider's refund id, so the Stripe webhook for this refund is a no-op.
        await reverseCommissionForRefund(booking.id, refund.refundId, amount, "guest cancelled").catch((e) =>
          console.error(`Commission reversal failed for ${booking.bookingReference}:`, (e as Error).message),
        );
      } else {
        failedCents += amount;
        failures.push("declined by the payment provider");
      }
    } catch (error) {
      failedCents += amount;
      failures.push((error as Error).message);
      console.error(`Refund failed for ${booking.bookingReference}:`, (error as Error).message);
    }
  }
  // A refund that didn't go through is owed by hand: staff see it under Flags ("Refund owed") and
  // close it with Mark refunded once the money is sent.
  if (failedCents > 0) {
    await prisma.bookingFlag.create({
      data: {
        bookingId: booking.id,
        type: "REFUND_DUE",
        amountCents: failedCents,
        note: `Refund $${(failedCents / 100).toFixed(2)} ${booking.currency} owed: the guest cancelled online and the automatic refund failed (${failures.join("; ").slice(0, 300)}).`,
      },
    });
  }
  if (refundedCents > 0) {
    await prisma.$transaction((tx) => transitionBooking(tx, booking.id, ["CANCELLED"], "REFUNDED", { refundedCents }));
  }
  const final = refundedCents > 0 ? await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } }) : updated;

  const cancelEmail = renderMasterEmail({
    subject: `Your Vista Chase booking is cancelled: ${booking.bookingReference}`,
    preheader: `Booking ${booking.bookingReference} for ${experienceTitle(booking.tourDeparture)} has been cancelled.`,
    title: "Booking Cancelled",
    greeting: `Hi ${booking.customerName.replace(/[<>&]/g, "")},`,
    paragraphs: [
      `Your booking <strong>${booking.bookingReference}</strong> for <strong>${escapeHtml(experienceTitle(booking.tourDeparture))}</strong> on ${formatDateOnly(booking.tourDeparture.date)} has been cancelled.`,
      ...(refundedCents > 0
        ? [`We have refunded <strong>$${(refundedCents / 100).toFixed(2)} ${booking.currency}</strong> to your original payment method; it usually arrives within 5–10 business days.`]
        : []),
      ...(failedCents > 0
        ? [`Your refund of <strong>$${(failedCents / 100).toFixed(2)} ${booking.currency}</strong> couldn't be sent automatically. Our team has been notified and will send it to your original payment method.`]
        : []),
      policy.keepPercent > 0
        ? `This is a private multi-day package: ${policy.keepPercent}% of the total price is non-refundable, and everything else you paid is refunded.`
        : "Cancelled within the policy deadline, so everything you paid is refunded.",
    ],
    disclaimer: "If you have any questions, simply reply to this email or call our team at +1 (825) 734-9456.",
    plainTextLines: [
      `Your Vista Chase booking ${booking.bookingReference} is cancelled.`,
      "",
      `Hi ${booking.customerName},`,
      "",
      `Booking ${booking.bookingReference} for ${experienceTitle(booking.tourDeparture)} on ${formatDateOnly(booking.tourDeparture.date)} has been cancelled.`,
      ...(refundedCents > 0 ? [`Refunded: $${(refundedCents / 100).toFixed(2)} ${booking.currency}`] : []),
      "",
      "Questions? Call +1 (825) 734-9456 or email support@vistachase.com",
    ],
  });

  getEmailProvider()
    .sendEmail({
      to: booking.customerEmail,
      subject: cancelEmail.subject,
      html: cancelEmail.html,
      text: cancelEmail.text,
    })
    .catch((e) => console.error("Cancellation email failed:", (e as Error).message));

  // Send admin cancellation notification with CC to the 3 admin email addresses
  const adminCancelHtml = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; color: #1e293b;">
      <h2 style="color: #dc2626; margin-top: 0; margin-bottom: 16px; border-bottom: 2px solid #dc2626; padding-bottom: 8px;">
        Booking Cancelled · ${escapeHtml(booking.bookingReference)}
      </h2>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tbody>
          <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 8px 0; font-weight: bold; width: 180px;">Booking Reference:</td><td style="padding: 8px 0; font-weight: bold; color: #dc2626;">${escapeHtml(booking.bookingReference)}</td></tr>
          <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 8px 0; font-weight: bold;">Status:</td><td style="padding: 8px 0;"><span style="background-color: #fee2e2; color: #b91c1c; padding: 2px 8px; border-radius: 4px; font-weight: bold;">${escapeHtml(final.status)}</span></td></tr>
          <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 8px 0; font-weight: bold;">Customer Name:</td><td style="padding: 8px 0;">${escapeHtml(booking.customerName)}</td></tr>
          <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 8px 0; font-weight: bold;">Customer Email:</td><td style="padding: 8px 0;"><a href="mailto:${escapeHtml(booking.customerEmail)}" style="color: #0f766e;">${escapeHtml(booking.customerEmail)}</a></td></tr>
          <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 8px 0; font-weight: bold;">Customer Phone:</td><td style="padding: 8px 0;">${escapeHtml(booking.customerPhone)}</td></tr>
          <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 8px 0; font-weight: bold;">Experience:</td><td style="padding: 8px 0;">${escapeHtml(experienceTitle(booking.tourDeparture))}</td></tr>
          <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 8px 0; font-weight: bold;">Departure Date:</td><td style="padding: 8px 0;">${formatDateOnly(booking.tourDeparture.date)}</td></tr>
          <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 8px 0; font-weight: bold;">Seats Released:</td><td style="padding: 8px 0;">${booking.totalSeats}</td></tr>
          <tr style="border-bottom: 1px solid #f1f5f9;"><td style="padding: 8px 0; font-weight: bold;">Amount Refunded:</td><td style="padding: 8px 0; font-weight: bold;">$${(refundedCents / 100).toFixed(2)} ${booking.currency}</td></tr>
        </tbody>
      </table>
    </div>`;

  getEmailProvider()
    .sendEmail({
      to: ADMIN_NOTIFICATION_RECIPIENTS.to,
      cc: ADMIN_NOTIFICATION_RECIPIENTS.cc,
      subject: `[Booking Cancelled] ${booking.bookingReference} - ${booking.customerName}`,
      html: adminCancelHtml,
      text: `Booking Cancelled: ${booking.bookingReference}\nCustomer: ${booking.customerName} (${booking.customerEmail}, ${booking.customerPhone})\nSeats Released: ${booking.totalSeats}\nRefunded: $${(refundedCents / 100).toFixed(2)} ${booking.currency}\nStatus: ${final.status}`,
    })
    .catch((e) => console.error("Admin cancellation email notification failed:", (e as Error).message));

  return { success: true, booking: final, refundedAmount: refundedCents / 100, refundOwedAmount: failedCents / 100, message: "Reservation cancelled and capacity released." };
}

/**
 * My trips: bookings the account made while signed in, plus those made with its email once the
 * email is verified (same rule as ownsBooking). Only the fields the trips page shows: never staff
 * notes or tracking tokens; payment rows and the price snapshot are reduced by the route.
 */
export async function getCustomerBookings(account: { userId: string; email: string; emailVerified: boolean }) {
  return await prisma.booking.findMany({
    // Expired checkouts were never paid for, so they aren't the guest's trips.
    where: {
      status: { not: "EXPIRED" },
      OR: [{ customerId: account.userId }, ...(account.emailVerified ? [{ customerEmail: { equals: account.email, mode: "insensitive" as const } }] : [])],
    },
    select: CUSTOMER_BOOKING_SELECT,
    orderBy: { createdAt: "desc" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Tell the partner a referred booking earned commission (fire and forget). */
function notifyCommissionEarned(affiliateId: string, reference: string, amountCents: number, currency: string) {
  prisma.affiliate
    .findUnique({ where: { id: affiliateId }, include: { user: { select: { email: true, name: true } } } })
    .then((a) => {
      if (a) sendCommissionEarnedEmail({ email: a.user.email, contactName: a.user.name, bookingReference: reference, amount: amountCents / 100, currency });
    })
    .catch((e) => console.error("Commission email failed:", (e as Error).message));
}
