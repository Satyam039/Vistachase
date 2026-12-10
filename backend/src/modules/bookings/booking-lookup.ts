import prisma from "@/lib/db/prisma";
import { signBookingLink } from "@/lib/security/signed-links";
import { emailSchema, z } from "@/lib/security/validate";
import { formatTimeOfDay } from "@/lib/utils/time";
import { paymentSummary } from "@/modules/bookings/deposit";
import { syncPendingPayments } from "@/modules/bookings/payment-sync";
import { tripOf } from "@/modules/bookings/trip";
import { resolveShuttlePickupTime } from "@/modules/shuttles/shuttle-timing";

/** Accepts VC-... references, VOUCH-... codes, and Bókun confirmation IDs. */
export const lookupReferenceSchema = z
  .string()
  .trim()
  .min(4, "Enter your booking reference from your confirmation email.")
  .max(40, "Booking reference is too long.")
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]{3,39}$/, "Enter a valid booking reference (letters, numbers, and hyphens only).")
  .transform((v) => v.toUpperCase());

export const bookingLookupSchema = z.object({
  reference: lookupReferenceSchema,
  email: emailSchema,
});

export const CUSTOMER_BOOKING_SELECT = {
  id: true,
  bookingReference: true,
  voucherCode: true,
  customerName: true,
  customerEmail: true,
  totalSeats: true,
  adultsCount: true,
  childrenCount: true,
  infantsCount: true,
  totalAmount: true,
  currency: true,
  status: true,
  createdAt: true,
  pickupTime: true,
  pickupCustomText: true,
  tourDeparture: {
    select: {
      id: true,
      date: true,
      departureTime: true,
      shuttleRouteId: true,
      tour: { select: { id: true, title: true, slug: true, featuredImage: true, category: true } },
      shuttleRoute: { select: { id: true, name: true, origin: true, destination: true } },
    },
  },
  pickupStop: { select: { id: true, name: true, address: true, town: true } },
  review: { select: { id: true, rating: true, title: true, body: true } },
  paymentPlan: true,
  depositAmount: true,
  balanceDueAt: true,
  balancePaidAt: true,
  payments: { select: { status: true, amount: true } },
  priceSnapshot: true,
  flags: {
    where: { type: "CANCEL_REQUEST" as const },
    orderBy: { createdAt: "desc" as const },
    take: 1,
    select: { status: true, resolution: true, createdAt: true, resolvedAt: true },
  },
} as const;

type CustomerBookingRow = NonNullable<Awaited<ReturnType<typeof findCustomerBookingRow>>>;

async function findCustomerBookingRow(reference: string) {
  return prisma.booking.findFirst({
    where: {
      OR: [
        { bookingReference: { equals: reference, mode: "insensitive" } },
        { bokunBookingId: { equals: reference, mode: "insensitive" } },
        { voucherCode: { equals: reference, mode: "insensitive" } },
      ],
    },
    select: CUSTOMER_BOOKING_SELECT,
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Shared serializer for /api/account/trips and POST /api/bookings/lookup: never leaks adminNotes
 * or raw tracking tokens, and attaches signed voucher/review tokens for guest actions.
 */
export async function toCustomerTripDtos(rows: CustomerBookingRow[]) {
  const now = new Date();
  const tokenRows =
    rows.length > 0
      ? await prisma.booking.findMany({
          where: {
            id: { in: rows.map((r) => r.id) },
            status: "CONFIRMED",
            trackingToken: { not: null },
            trackingTokenExpiresAt: { gt: now },
          },
          select: { id: true, trackingToken: true },
        })
      : [];
  const tokenByBookingId = new Map(tokenRows.map((r) => [r.id, r.trackingToken]));

  return rows.map(({ payments, flags, priceSnapshot, ...b }) => {
    const activeTrackingToken = tokenByBookingId.get(b.id) ?? null;
    const isShuttle = Boolean(
      b.tourDeparture.shuttleRouteId ||
        b.tourDeparture.shuttleRoute ||
        b.tourDeparture.tour?.category === "SHUTTLE" ||
        b.tourDeparture.tour?.slug?.includes("shuttle"),
    );
    const pickupTime = resolveShuttlePickupTime({
      departureTime: formatTimeOfDay(b.tourDeparture.departureTime),
      town: b.pickupStop?.town,
      stopName: b.pickupStop?.name,
      customText: b.pickupCustomText,
      storedPickupTime: b.pickupTime,
      isShuttle,
    });
    return {
      ...b,
      pickupTime,
      activeTrackingToken,
      voucherToken: signBookingLink(b.bookingReference, "voucher"),
      reviewToken: signBookingLink(b.bookingReference, "review"),
      trip: tripOf(priceSnapshot, b.bookingReference),
      cancelRequest: flags[0]
        ? {
            status:
              flags[0].status === "OPEN"
                ? ("PENDING" as const)
                : flags[0].resolution?.startsWith("Declined")
                  ? ("DECLINED" as const)
                  : ("CLOSED" as const),
            reason: flags[0].resolution?.startsWith("Declined: ") ? flags[0].resolution.slice("Declined: ".length) : null,
            requestedAt: flags[0].createdAt,
            answeredAt: flags[0].resolvedAt,
          }
        : null,
      totalAmount: b.totalAmount / 100,
      ...paymentSummary(b, payments),
    };
  });
}

export type GuestLookupResult =
  | { ok: true; bookings: Awaited<ReturnType<typeof toCustomerTripDtos>> }
  | { ok: false; status: 403 | 404; code: "NOT_FOUND" | "EMAIL_MISMATCH"; error: string };

/**
 * Unauthenticated guest booking lookup: verifies reference (VC-..., voucher code, or Bókun ID)
 * and booking email case-insensitively without leaking PII on mismatch.
 */
export async function lookupGuestBookings(rawRef: string, rawEmail: string): Promise<GuestLookupResult> {
  const ref = rawRef.trim().toUpperCase();
  const email = rawEmail.trim().toLowerCase();

  let primary = await findCustomerBookingRow(ref);
  if (!primary) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      error: "No booking was found with that reference number. Please check your confirmation email and try again.",
    };
  }
  if (primary.customerEmail.toLowerCase() !== email) {
    return {
      ok: false,
      status: 403,
      code: "EMAIL_MISMATCH",
      error: "The email address does not match this booking record.",
    };
  }
  if (primary.status === "EXPIRED") {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      error: "This reservation was not completed in time and has expired.",
    };
  }

  if (primary.payments.some((p) => p.status === "PENDING") && (await syncPendingPayments(primary.bookingReference))) {
    primary = (await findCustomerBookingRow(primary.bookingReference)) ?? primary;
  }

  const trip = tripOf(primary.priceSnapshot, primary.bookingReference);
  let rows: CustomerBookingRow[] = [primary];
  if (trip && trip.references.length > 1) {
    let siblings = await prisma.booking.findMany({
      where: {
        bookingReference: { in: trip.references },
        status: { not: "EXPIRED" },
        customerEmail: { equals: primary.customerEmail, mode: "insensitive" },
      },
      select: CUSTOMER_BOOKING_SELECT,
      orderBy: { createdAt: "asc" },
    });
    const pendingRefs = siblings.filter((s) => s.payments.some((p) => p.status === "PENDING")).map((s) => s.bookingReference);
    if (pendingRefs.length > 0) {
      let updated = false;
      for (const r of pendingRefs) {
        if (await syncPendingPayments(r)) updated = true;
      }
      if (updated) {
        siblings = await prisma.booking.findMany({
          where: {
            bookingReference: { in: trip.references },
            status: { not: "EXPIRED" },
            customerEmail: { equals: primary.customerEmail, mode: "insensitive" },
          },
          select: CUSTOMER_BOOKING_SELECT,
          orderBy: { createdAt: "asc" },
        });
      }
    }
    if (siblings.length > 0) rows = siblings;
  }

  return { ok: true, bookings: await toCustomerTripDtos(rows) };
}
