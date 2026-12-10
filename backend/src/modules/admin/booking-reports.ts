// Admin Booking & Passenger Reports: filtered dataset, reconciled financials, summary metrics,
// and category classification (shared by the UI preview and .xlsx / .csv exports).

import prisma from "@/lib/db/prisma";
import { airportTransferAmountsCents } from "@/modules/bookings/airport-transfer";
import { tripOf } from "@/modules/bookings/trip";
import { resolveShuttlePickupTime } from "@/modules/shuttles/shuttle-timing";
import {
  addDaysMountain,
  dateOnly,
  formatDateOnly,
  formatTimeOfDay,
  startOfMountainDay,
  todayInMountainTime,
} from "@/lib/utils/time";
import { tourDisplayName } from "@site/tourNames";

export const REPORT_PERIODS = ["7d", "14d", "15d", "month", "custom"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export const REPORT_DATE_FIELDS = ["tour", "booked"] as const;
export type ReportDateField = (typeof REPORT_DATE_FIELDS)[number];

export const REPORT_CATEGORIES = [
  { key: "SHARED_BANFF", label: "Shared Banff & Yoho" },
  { key: "SHARED_ICEFIELD", label: "Shared Columbia Icefield" },
  { key: "TWO_DAY", label: "Two-Day Rockies Explorer" },
  { key: "THREE_DAY", label: "Three-Day Rockies Discovery" },
  { key: "FOUR_DAY", label: "Four-Day Rockies & Jasper" },
  { key: "PRIVATE_BANFF", label: "Private Banff & Yoho" },
  { key: "PRIVATE_ICEFIELD", label: "Private Columbia Icefield" },
  { key: "AIRPORT_TRANSFERS", label: "Airport Transfers" },
  { key: "SHUTTLES", label: "Shuttles" },
  { key: "HISTORICAL_OTHER", label: "Other / Historical" },
] as const;

export type ReportCategoryKey = (typeof REPORT_CATEGORIES)[number]["key"];

export const REPORT_CATEGORY_LABEL: Record<ReportCategoryKey, string> = Object.fromEntries(
  REPORT_CATEGORIES.map((c) => [c.key, c.label]),
) as Record<ReportCategoryKey, string>;

export class ReportValidationError extends Error {
  status = 400;
}

export interface ReportFilterInput {
  period?: ReportPeriod;
  dateField?: ReportDateField;
  month?: string; // YYYY-MM
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
  categories?: string[]; // ReportCategoryKey[] or ["ALL"]
  status?: string; // "ALL" | BookingStatus
  page?: number;
  limit?: number;
}

export interface ResolvedDateRange {
  period: ReportPeriod;
  dateField: ReportDateField;
  from: string;
  to: string;
  month: string;
}

const YYYY_MM_DD = /^\d{4}-\d{2}-\d{2}$/;
const YYYY_MM = /^\d{4}-\d{2}$/;

/** Last YYYY-MM-DD calendar date of a YYYY-MM month. */
function lastDayOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return formatDateOnly(new Date(Date.UTC(y, m, 0)));
}

/** Resolves period preset or custom range into inclusive YYYY-MM-DD Mountain Time dates. */
export function resolveReportDateRange(input: ReportFilterInput, now: Date = new Date()): ResolvedDateRange {
  const period: ReportPeriod = input.period ?? "month";
  const dateField: ReportDateField = input.dateField ?? "tour";
  const todayStr = todayInMountainTime(now);
  const defaultMonth = todayStr.slice(0, 7);

  if (period === "7d") {
    return { period, dateField, from: addDaysMountain(todayStr, -6), to: todayStr, month: defaultMonth };
  }
  if (period === "14d") {
    return { period, dateField, from: addDaysMountain(todayStr, -13), to: todayStr, month: defaultMonth };
  }
  if (period === "15d") {
    return { period, dateField, from: addDaysMountain(todayStr, -14), to: todayStr, month: defaultMonth };
  }
  if (period === "month") {
    const month = input.month ?? defaultMonth;
    if (!YYYY_MM.test(month)) throw new ReportValidationError("Invalid month format (expected YYYY-MM).");
    const mNum = Number(month.slice(5, 7));
    if (mNum < 1 || mNum > 12) throw new ReportValidationError("Invalid month value.");
    return { period, dateField, from: `${month}-01`, to: lastDayOfMonth(month), month };
  }

  // Custom date range
  if (!input.from || !input.to || !YYYY_MM_DD.test(input.from) || !YYYY_MM_DD.test(input.to)) {
    throw new ReportValidationError("Custom date range requires both From and To dates (YYYY-MM-DD).");
  }
  if (input.from > input.to) {
    throw new ReportValidationError("From date must be on or before To date.");
  }
  return { period, dateField, from: input.from, to: input.to, month: input.from.slice(0, 7) };
}

/** Parses `categories` query parameter (comma-separated string or array) into valid category keys (or null for ALL). */
export function normalizeReportCategories(raw?: string[]): ReportCategoryKey[] | null {
  if (!raw || raw.length === 0) return null;
  const cleaned = raw
    .flatMap((v) => v.split(","))
    .map((v) => v.trim().toUpperCase())
    .filter(Boolean);
  if (cleaned.length === 0 || cleaned.includes("ALL")) return null;
  const validKeys = new Set<string>(REPORT_CATEGORIES.map((c) => c.key));
  const selected = cleaned.filter((k): k is ReportCategoryKey => validKeys.has(k));
  if (selected.length !== cleaned.length) {
    throw new ReportValidationError("Unknown tour category selected.");
  }
  return [...new Set(selected)];
}

/** Primary category bucket for any booking row (mutually exclusive across tour/package/shuttle types). */
export function classifyBookingCategory(input: {
  slug?: string | null;
  category?: string | null;
  shuttleRouteId?: string | null;
  priceSnapshot?: unknown;
}): Exclude<ReportCategoryKey, "AIRPORT_TRANSFERS"> {
  const pkgSlug = (input.priceSnapshot as { package?: { slug?: unknown } } | null)?.package?.slug;
  if (pkgSlug === "two-day-rockies-explorer" || pkgSlug === "two-day-rockies-explorer-private") return "TWO_DAY";
  if (pkgSlug === "three-day-rockies-discovery") return "THREE_DAY";
  if (pkgSlug === "four-day-rockies-and-jasper") return "FOUR_DAY";

  if (input.shuttleRouteId || input.category === "SHUTTLE" || input.slug?.includes("shuttle")) return "SHUTTLES";

  if (input.slug === "banff-highlights-tour") return "SHARED_BANFF";
  if (input.slug === "shared-tours-icefields-jasper") return "SHARED_ICEFIELD";
  if (input.slug === "banff-private-tour") return "PRIVATE_BANFF";
  if (input.slug === "icefields-jasper-private-tour") return "PRIVATE_ICEFIELD";

  return "HISTORICAL_OTHER";
}

export function matchesReportCategories(
  primaryCategory: Exclude<ReportCategoryKey, "AIRPORT_TRANSFERS">,
  hasAirportTransfer: boolean,
  selected: ReportCategoryKey[] | null,
): boolean {
  if (!selected || selected.length === 0) return true;
  if (selected.includes(primaryCategory)) return true;
  if (selected.includes("AIRPORT_TRANSFERS") && hasAirportTransfer) return true;
  return false;
}

export interface FinancialInput {
  status: string;
  totalAmount: number; // cents
  paymentPlan: string;
  depositAmount: number | null;
  priceSnapshot: unknown;
  payments: { amount: number; status: string }[];
  flags: { type: string; status: string; amountCents: number | null }[];
}

export interface BookingFinancials {
  totalAmountCents: number;
  amountPaidCents: number;
  outstandingCents: number;
  refundedCents: number;
  discountCents: number;
  promoCode: string | null;
  transferNetCents: number | null;
  transferDiscountCents: number;
  paymentStatus: "PAID" | "PARTIALLY PAID" | "PENDING" | "FREE ($0)" | "REFUNDED" | "PAID (CANCELLED)" | "NOT PAID";
  isCancelled: boolean;
  isConfirmedActive: boolean;
}

const CANCELLED_STATUSES = new Set(["CANCELLED", "REFUNDED", "EXPIRED"]);
const ACTIVE_STATUSES = new Set(["CONFIRMED", "COMPLETED", "PAID_UNSYNCED"]);

/** Reconciles total, paid, refunded, discount, transfer net, and outstanding balance in cents. */
export function computeBookingFinancials(input: FinancialInput): BookingFinancials {
  const isCancelled = CANCELLED_STATUSES.has(input.status);
  const isConfirmedActive = ACTIVE_STATUSES.has(input.status);

  const succeededCents = input.payments
    .filter((p) => p.status === "SUCCEEDED")
    .reduce((sum, p) => sum + p.amount, 0);
  const refundedPaymentsCents = input.payments
    .filter((p) => p.status === "REFUNDED")
    .reduce((sum, p) => sum + p.amount, 0);
  const resolvedRefundDueCents = input.flags
    .filter((f) => f.type === "REFUND_DUE" && f.status === "RESOLVED")
    .reduce((sum, f) => sum + (f.amountCents ?? 0), 0);

  const refundedCents =
    resolvedRefundDueCents > 0 && (input.status === "REFUNDED" || input.status === "CANCELLED")
      ? resolvedRefundDueCents
      : refundedPaymentsCents;

  // When a booking moved to REFUNDED with a partial keep-fee recorded in REFUND_DUE flag,
  // retain the kept fee in amountPaidCents.
  const amountPaidCents =
    input.status === "REFUNDED" && resolvedRefundDueCents > 0 && refundedPaymentsCents > resolvedRefundDueCents
      ? refundedPaymentsCents - resolvedRefundDueCents
      : succeededCents;

  const outstandingCents = isCancelled ? 0 : Math.max(0, input.totalAmount - succeededCents);

  const snap = input.priceSnapshot as {
    discountCents?: number;
    promo?: { code?: string | null; transferDiscountCents?: number; promoDiscountCents?: number } | null;
  } | null;

  const transfer = airportTransferAmountsCents(input.priceSnapshot);
  const promoCode = snap?.promo?.code ?? null;
  const discountCents = (snap?.discountCents ?? 0) + (transfer.discountCents ?? 0);

  let paymentStatus: BookingFinancials["paymentStatus"];
  if (input.status === "REFUNDED" || (isCancelled && refundedCents > 0)) {
    paymentStatus = "REFUNDED";
  } else if (isCancelled && amountPaidCents > 0) {
    paymentStatus = "PAID (CANCELLED)";
  } else if (isCancelled) {
    paymentStatus = "NOT PAID";
  } else if (input.totalAmount === 0 && input.status !== "PENDING_PAYMENT") {
    paymentStatus = "FREE ($0)";
  } else if (succeededCents >= input.totalAmount) {
    paymentStatus = "PAID";
  } else if (succeededCents > 0) {
    paymentStatus = "PARTIALLY PAID";
  } else {
    paymentStatus = "PENDING";
  }

  return {
    totalAmountCents: input.totalAmount,
    amountPaidCents,
    outstandingCents,
    refundedCents,
    discountCents,
    promoCode,
    transferNetCents: transfer.netCents,
    transferDiscountCents: transfer.discountCents,
    paymentStatus,
    isCancelled,
    isConfirmedActive,
  };
}

export interface ReportBookingRow {
  id: string;
  bookingReference: string;
  bookedAt: string; // ISO string
  bookedDateMT: string; // YYYY-MM-DD Mountain Time
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  tourName: string;
  tripReference: string | null;
  tripDayLabel: string | null;
  categoryKey: Exclude<ReportCategoryKey, "AIRPORT_TRANSFERS">;
  categoryLabel: string;
  hasAirportTransfer: boolean;
  airportTransferSummary: string | null;
  tourDate: string; // YYYY-MM-DD
  departureTime: string | null;
  pickupLocation: string;
  pickupTime: string | null;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  totalPassengers: number;
  totalSeats: number;
  paymentPlan: string;
  totalAmountCents: number;
  amountPaidCents: number;
  outstandingCents: number;
  refundedCents: number;
  discountCents: number;
  promoCode: string | null;
  transferNetCents: number | null;
  currency: string;
  paymentStatus: BookingFinancials["paymentStatus"];
  bookingStatus: string;
  bookingSource: string;
  bokunBookingId: string | null;
  bokunSyncStatus: string;
  isCancelled: boolean;
  isConfirmedActive: boolean;
}

export interface ReportSummary {
  totalBookings: number;
  confirmedBookings: number;
  pendingBookings: number;
  cancelledBookings: number;
  confirmedAdults: number;
  confirmedChildren: number;
  confirmedInfants: number;
  confirmedTotalPassengers: number;
  totalBookingValueCents: number;
  amountCollectedCents: number;
  outstandingBalanceCents: number;
  refundedAmountCents: number;
  airportTransferBookings: number;
  currency: string;
}

export interface BookingReportResult {
  range: ResolvedDateRange;
  categories: ReportCategoryKey[] | null;
  summary: ReportSummary;
  rows: ReportBookingRow[];
  totalRows: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Formats an instant into YYYY-MM-DD in America/Edmonton. */
function dateInMountain(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Edmonton",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Resolves Staff Quick Book, Partner affiliate, AI Concierge, or Website source without N+1 queries. */
export function resolveReportSource(input: {
  quickBookBy?: string | null;
  affiliateName?: string | null;
  priceSnapshot: unknown;
}): string {
  if (input.quickBookBy !== undefined) {
    return input.quickBookBy ? `Quick Book (${input.quickBookBy})` : "Quick Book";
  }
  if (input.affiliateName) return `Partner: ${input.affiliateName}`;
  const snapSource = (input.priceSnapshot as { bookingSource?: unknown } | null)?.bookingSource;
  if (snapSource === "CONCIERGE") return "Concierge";
  return "Website";
}

/** Computes aggregate summary across all matched rows; confirmed passengers exclude cancelled/refunded/expired. */
export function summarizeReportRows(rows: ReportBookingRow[]): ReportSummary {
  const summary: ReportSummary = {
    totalBookings: rows.length,
    confirmedBookings: 0,
    pendingBookings: 0,
    cancelledBookings: 0,
    confirmedAdults: 0,
    confirmedChildren: 0,
    confirmedInfants: 0,
    confirmedTotalPassengers: 0,
    totalBookingValueCents: 0,
    amountCollectedCents: 0,
    outstandingBalanceCents: 0,
    refundedAmountCents: 0,
    airportTransferBookings: 0,
    currency: rows[0]?.currency ?? "CAD",
  };

  for (const r of rows) {
    if (r.isConfirmedActive) {
      summary.confirmedBookings += 1;
      summary.confirmedAdults += r.adultsCount;
      summary.confirmedChildren += r.childrenCount;
      summary.confirmedInfants += r.infantsCount;
      summary.confirmedTotalPassengers += r.totalPassengers;
      summary.totalBookingValueCents += r.totalAmountCents;
      summary.outstandingBalanceCents += r.outstandingCents;
      if (r.hasAirportTransfer) summary.airportTransferBookings += 1;
    } else if (r.bookingStatus === "PENDING_PAYMENT") {
      summary.pendingBookings += 1;
      summary.outstandingBalanceCents += r.outstandingCents;
    } else {
      summary.cancelledBookings += 1;
    }
    summary.amountCollectedCents += r.amountPaidCents;
    summary.refundedAmountCents += r.refundedCents;
  }

  return summary;
}

/** Loads filtered bookings, reconciles payments/sources/transfers, and returns summary + paginated or full rows. */
export async function generateBookingReport(
  input: ReportFilterInput,
  options: { paginate?: boolean } = {},
): Promise<BookingReportResult> {
  const range = resolveReportDateRange(input);
  const selectedCategories = normalizeReportCategories(input.categories);
  const paginate = options.paginate ?? false;
  const page = Math.max(1, input.page ?? 1);
  const limit = Math.min(200, Math.max(1, input.limit ?? 50));

  const statusFilter =
    input.status && input.status !== "ALL"
      ? { status: input.status as never }
      : {};

  const dateWhere =
    range.dateField === "tour"
      ? { tourDeparture: { date: { gte: dateOnly(range.from), lte: dateOnly(range.to) } } }
      : { createdAt: { gte: startOfMountainDay(range.from, 0), lt: startOfMountainDay(range.to, 1) } };

  const rawBookings = await prisma.booking.findMany({
    where: {
      ...statusFilter,
      ...dateWhere,
    },
    orderBy:
      range.dateField === "tour"
        ? [{ tourDeparture: { date: "asc" } }, { tourDeparture: { departureTime: "asc" } }, { createdAt: "asc" }]
        : [{ createdAt: "desc" }],
    select: {
      id: true,
      bookingReference: true,
      bokunBookingId: true,
      externalSyncStatus: true,
      customerName: true,
      customerEmail: true,
      customerPhone: true,
      pickupCustomText: true,
      pickupTime: true,
      adultsCount: true,
      childrenCount: true,
      infantsCount: true,
      totalSeats: true,
      totalAmount: true,
      currency: true,
      status: true,
      paymentPlan: true,
      depositAmount: true,
      priceSnapshot: true,
      createdAt: true,
      affiliate: { select: { name: true } },
      pickupStop: { select: { name: true, town: true } },
      tourDeparture: {
        select: {
          date: true,
          departureTime: true,
          shuttleRouteId: true,
          tour: { select: { title: true, slug: true, category: true } },
          shuttleRoute: { select: { name: true } },
        },
      },
      payments: { select: { amount: true, status: true } },
      flags: { select: { type: true, status: true, amountCents: true } },
    },
  });

  // Batch lookup Quick Book attribution without N+1 queries
  const quickBookLogs =
    rawBookings.length > 0
      ? await prisma.auditLog.findMany({
          where: {
            entityType: "Booking",
            action: "QUICK_BOOK",
            entityId: { in: rawBookings.map((b) => b.id) },
          },
          select: { entityId: true, user: { select: { name: true } } },
        })
      : [];
  const quickBookMap = new Map<string, string | null>();
  for (const log of quickBookLogs) {
    quickBookMap.set(log.entityId, log.user?.name ?? null);
  }

  const allRows: ReportBookingRow[] = [];

  for (const b of rawBookings) {
    const dep = b.tourDeparture;
    const categoryKey = classifyBookingCategory({
      slug: dep.tour?.slug,
      category: dep.tour?.category,
      shuttleRouteId: dep.shuttleRouteId,
      priceSnapshot: b.priceSnapshot,
    });
    const transferInfo = airportTransferAmountsCents(b.priceSnapshot);
    const hasAirportTransfer = transferInfo.summary !== null;

    if (!matchesReportCategories(categoryKey, hasAirportTransfer, selectedCategories)) {
      continue;
    }

    const trip = tripOf(b.priceSnapshot, b.bookingReference);
    const fin = computeBookingFinancials({
      status: b.status,
      totalAmount: b.totalAmount,
      paymentPlan: b.paymentPlan,
      depositAmount: b.depositAmount,
      priceSnapshot: b.priceSnapshot,
      payments: b.payments,
      flags: b.flags,
    });

    const isShuttle = categoryKey === "SHUTTLES";
    const depTimeStr = formatTimeOfDay(dep.departureTime);
    const resolvedPickupTime =
      resolveShuttlePickupTime({
        departureTime: depTimeStr,
        town: b.pickupStop?.town,
        stopName: b.pickupStop?.name,
        customText: b.pickupCustomText,
        storedPickupTime: b.pickupTime,
        isShuttle,
      }) ?? b.pickupTime;

    const pickupParts = [
      b.pickupStop ? `${b.pickupStop.name}${b.pickupStop.town ? ` (${b.pickupStop.town})` : ""}` : null,
      b.pickupCustomText?.trim() || null,
    ].filter(Boolean);

    const tourName = dep.tour
      ? tourDisplayName(dep.tour)
      : dep.shuttleRoute?.name ?? "Vista Chase Tour";

    const quickBookUser = quickBookMap.has(b.id) ? quickBookMap.get(b.id) : undefined;
    const totalPassengers = b.adultsCount + b.childrenCount + b.infantsCount;

    allRows.push({
      id: b.id,
      bookingReference: b.bookingReference,
      bookedAt: b.createdAt.toISOString(),
      bookedDateMT: dateInMountain(b.createdAt),
      customerName: b.customerName,
      customerEmail: b.customerEmail,
      customerPhone: b.customerPhone,
      tourName,
      tripReference: trip?.reference ?? null,
      tripDayLabel: trip ? `${trip.title} (Day ${trip.day}/${trip.days})` : null,
      categoryKey,
      categoryLabel: REPORT_CATEGORY_LABEL[categoryKey],
      hasAirportTransfer,
      airportTransferSummary: transferInfo.summary,
      tourDate: formatDateOnly(dep.date),
      departureTime: depTimeStr,
      pickupLocation: pickupParts.join(" · ") || "—",
      pickupTime: resolvedPickupTime,
      adultsCount: b.adultsCount,
      childrenCount: b.childrenCount,
      infantsCount: b.infantsCount,
      totalPassengers,
      totalSeats: b.totalSeats,
      paymentPlan: b.paymentPlan,
      totalAmountCents: fin.totalAmountCents,
      amountPaidCents: fin.amountPaidCents,
      outstandingCents: fin.outstandingCents,
      refundedCents: fin.refundedCents,
      discountCents: fin.discountCents,
      promoCode: fin.promoCode,
      transferNetCents: fin.transferNetCents,
      currency: b.currency,
      paymentStatus: fin.paymentStatus,
      bookingStatus: b.status,
      bookingSource: resolveReportSource({
        ...(quickBookUser !== undefined ? { quickBookBy: quickBookUser } : {}),
        affiliateName: b.affiliate?.name,
        priceSnapshot: b.priceSnapshot,
      }),
      bokunBookingId: b.bokunBookingId,
      bokunSyncStatus: b.externalSyncStatus,
      isCancelled: fin.isCancelled,
      isConfirmedActive: fin.isConfirmedActive,
    });
  }

  const summary = summarizeReportRows(allRows);
  const totalRows = allRows.length;
  const totalPages = paginate ? Math.max(1, Math.ceil(totalRows / limit)) : 1;
  const rows = paginate ? allRows.slice((page - 1) * limit, page * limit) : allRows;

  return {
    range,
    categories: selectedCategories,
    summary,
    rows,
    totalRows,
    page: paginate ? page : 1,
    limit: paginate ? limit : totalRows,
    totalPages,
  };
}
