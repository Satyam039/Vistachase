// Staff admin API. Every route needs a staff session (the site's vc_token cookie, or a Bearer
// token for scripts); some need ADMIN. Inputs are validated, writes are limited to named fields
// and recorded in the audit log, and errors never echo internal messages.

import { airportTransferSummary } from "@/modules/bookings/airport-transfer";
import { activitiesSummary } from "@/modules/bookings/package-activities";
import { resolveShuttlePickupTime } from "@/modules/shuttles/shuttle-timing";
import { dateOnly, formatTimeOfDay, getMountainTimeInstant, timeOfDay, todayInMountainTime } from "@/lib/utils/time";
import { generateBookingReport, REPORT_CATEGORIES, REPORT_DATE_FIELDS, REPORT_PERIODS, ReportValidationError } from "@/modules/admin/booking-reports";
import { buildReportFilename, reportToCsv, reportToXlsx } from "@/modules/admin/booking-report-export";
import { Router, type Request, type Response, type NextFunction } from "express";
import prisma from "@/lib/db/prisma";
import { getAuthenticatedStaff } from "@/lib/auth/admin-guard";
import type { TokenPayload, UserRole } from "@/lib/auth/auth";
import {
  getAdminMetrics,
  getDepartureManifest,
  getDispatchManifest,
  manifestCsv,
  listDepartureInventory,
  setDepartureInventorySource,
  toggleBoardingStatus,
  updateDepartureCapacity,
} from "@/modules/admin/admin.repository";
import { listFlags, markRefunded, OFFLINE_METHODS, quickBook, recordPayment, resolveFlag, staffCancelBooking, staffRefundsViaProvider } from "@/modules/admin/booking-admin";
import { approveBooking, approveCancellation, declineCancellation, listRequests } from "@/modules/admin/booking-requests";
import { createDepartures, departureProducts, listDepartures, setDepartureStatus, updateDeparture } from "@/modules/admin/departure-admin";
import { createStop, listStops, updateStop } from "@/modules/admin/pickup-admin";
import { LiveChatError, staffBlockLiveChat, staffCloseLiveChat, staffGetLiveChat, staffListLiveChats, staffLiveChatPending, staffSendLiveChat } from "@/modules/support/live-chat";
import { createPromo, deletePromo, listPromos, updatePromo } from "@/modules/admin/promo-admin";
import { createLink, listLinks, resendLinkEmail, revokeLink } from "@/modules/custom-links/custom-link.repository";
import { createLinkSchema, CUSTOM_LINK_STATUSES } from "@/modules/custom-links/custom-link.schema";
import { sendConfirmationEmail } from "@/modules/bookings/confirmation-email";
import { linkTripBookings, tripOf, tripSummary } from "@/modules/bookings/trip";
import { emailDeliveryConfigured, getEmailProvider } from "@/lib/email/email.provider";
import { renderMasterEmail } from "@/lib/email/email-template";
import { bokunAvailabilitySyncEnabled, bokunConfig, bokunConnected, bokunIsTestAccount } from "@/modules/bokun/config";
import { checkBokunProducts } from "@/modules/bokun/bokun-products";
import { bokunSyncStatus, processBokunSyncTasks, queueBokunNoteUpdate, queueUpcomingBookings, retryBokunSync } from "@/modules/bokun/bokun-sync";
import { syncBokunSeats } from "@/modules/bokun/availability-sync";
import { pullBokunChanges } from "@/modules/bokun/bokun-inbound";
import { bookingOverview, changeBookingDate, dateOptions, updateGuestContact } from "@/modules/admin/booking-manage";
import { applyBookingChange, changeInputSchema, declineChangeRequest, listChangeRequests, planBookingChange, planSummary } from "@/modules/bookings/booking-changes";
import { PRODUCT_MAP } from "@/modules/tours/product-map";
import { hashPassword } from "@/lib/auth/auth";
import { ASSIGNABLE_ROLES, STAFF_LIST_ROLES } from "@/lib/auth/permissions";
import crypto from "node:crypto";
import { siteUrl } from "@/lib/security/signed-links";
import { rateLimitMiddleware } from "@/lib/security/rate-limit-middleware";
import { verifyBookingLink, voucherLink } from "@/lib/security/signed-links";
import { emailSchema, parseOr400, referenceSchema, z } from "@/lib/security/validate";
import net from "node:net";
import { activeBlockWhere, clientIp, forgetBlocklist, isPrivateAddress } from "@/modules/security/visitor-log";

const router = Router();
type StaffRequest = Request & { staff: TokenPayload };

const STAFF: UserRole[] = ["ADMIN", "OPERATOR", "DISPATCHER"];

// The role is read from the database on every request, so a demotion takes effect at once.
function requireStaff(roles: UserRole[] = STAFF) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const staff = await getAuthenticatedStaff(req, roles);
      if (!staff) return res.status(403).json({ success: false, error: "Access denied. Staff privileges required." });
      (req as StaffRequest).staff = staff;
      next();
    } catch (e) {
      next(e);
    }
  };
}

const MANAGERS: UserRole[] = ["ADMIN", "OPERATOR"];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const id = (req: Request) => String(req.params.id);
const staffId = (req: Request) => (req as StaffRequest).staff.userId;

/** Sends a repository result ({ status, error } or { status, ...data }) as the response. */
function send(res: Response, result: { status: number; error?: string } & Record<string, unknown>) {
  const { status, error, ...data } = result;
  return error ? res.status(status).json({ success: false, error }) : res.status(status).json({ success: true, ...data });
}

async function audit(req: Request, action: string, entityType: string, entityId: string, details: Record<string, unknown>) {
  await prisma.auditLog
    .create({ data: { userId: (req as StaffRequest).staff.userId, action, entityType, entityId, details: details as object } })
    .catch((e) => console.error("Audit log write failed:", (e as Error).message));
}

router.use(requireStaff());

// Dashboard and dispatch (frontend app/admin and app/admin/dispatch)
router.get("/metrics", async (_req, res, next) => {
  try {
    res.json({ success: true, metrics: await getAdminMetrics() });
  } catch (e) {
    next(e);
  }
});

router.get("/dispatch", async (req, res, next) => {
  try {
    const q = parseOr400(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }), req.query, res);
    if (!q) return;
    const date = q.date ?? todayInMountainTime();
    res.json({ success: true, date, manifests: await getDispatchManifest(date) });
  } catch (e) {
    next(e);
  }
});

router.post("/dispatch/check-in", async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ bookingId: z.string().min(1).max(64), isBoarded: z.boolean() }), req.body, res);
    if (!body) return;
    const updated = await toggleBoardingStatus(body.bookingId, body.isBoarded);
    await audit(req, body.isBoarded ? "CHECK_IN" : "UNDO_CHECK_IN", "Booking", updated.id, {});
    res.json({ success: true, booking: { id: updated.id, isBoarded: updated.isBoarded } });
  } catch (e) {
    next(e);
  }
});

// Scanning a voucher QR code: verifies its signature, then checks the guest in.
router.post("/checkin", async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ ref: referenceSchema, sig: z.string().max(64) }), req.body, res);
    if (!body) return;
    if (!verifyBookingLink(body.ref, "checkin", body.sig)) return res.status(400).json({ success: false, error: "This QR code is not a valid Vista Chase voucher." });
    const booking = await prisma.booking.findUnique({ where: { bookingReference: body.ref }, include: { tourDeparture: { include: { tour: true, shuttleRoute: true } } } });
    if (!booking) return res.status(404).json({ success: false, error: "Booking not found" });
    if (booking.status !== "CONFIRMED" && booking.status !== "PAID_UNSYNCED") {
      return res.status(409).json({ success: false, error: `This booking is ${booking.status.toLowerCase().replace("_", " ")}.` });
    }
    const updated = await toggleBoardingStatus(booking.id, true);
    await audit(req, "CHECK_IN_QR", "Booking", booking.id, {});
    res.json({
      success: true,
      booking: {
        bookingReference: booking.bookingReference,
        customerName: booking.customerName,
        totalSeats: booking.totalSeats,
        experience: booking.tourDeparture.tour?.title ?? booking.tourDeparture.shuttleRoute?.name,
        date: booking.tourDeparture.date,
        departureTime: booking.tourDeparture.departureTime,
        isBoarded: updated.isBoarded,
      },
    });
  } catch (e) {
    next(e);
  }
});

router.post("/departures/capacity", requireStaff(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ departureId: z.string().min(1), newTotalCapacity: z.number().int().min(0).max(100) }), req.body, res);
    if (!body) return;
    const result = await updateDepartureCapacity(body.departureId, body.newTotalCapacity);
    if (!result.success) return res.status(400).json({ success: false, error: result.error });
    await audit(req, "UPDATE_CAPACITY", "TourDeparture", body.departureId, { capacityTotal: body.newTotalCapacity });
    res.json({ success: true, departure: result.departure });
  } catch (e) {
    next(e);
  }
});

// Inventory: staff confirm which departures are real (LOCAL, sold online) or take them off sale
// (UNVERIFIED). Pick departures by id, or by tour and date range. GET lists them with their source.
const inventoryFilter = z
  .object({
    departureIds: z.array(z.string().min(1).max(64)).min(1).max(500).optional(),
    tourSlug: z.string().min(1).max(120).optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .refine((f) => f.departureIds || f.tourSlug, "Give departureIds or a tourSlug");

router.get("/departures/inventory", requireStaff(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
    const query = parseOr400(z.object({ tourSlug: z.string().min(1).max(120), from: day, to: day }), req.query, res);
    if (!query) return;
    const departures = await listDepartureInventory(query.tourSlug, query.from, query.to);
    res.json({ success: true, departures });
  } catch (e) {
    next(e);
  }
});

router.post("/departures/inventory", requireStaff(["ADMIN", "OPERATOR"]), async (req, res, next) => {
  try {
    const body = parseOr400(inventoryFilter.and(z.object({ inventorySource: z.enum(["LOCAL", "UNVERIFIED"]) })), req.body, res);
    if (!body) return;
    const updated = await setDepartureInventorySource(body, body.inventorySource);
    await audit(req, "SET_INVENTORY_SOURCE", "TourDeparture", body.departureIds?.join(",").slice(0, 190) || `tour:${body.tourSlug}`, {
      inventorySource: body.inventorySource,
      tourSlug: body.tourSlug ?? null,
      from: body.from ?? null,
      to: body.to ?? null,
      count: updated,
    });
    res.json({ success: true, updated });
  } catch (e) {
    next(e);
  }
});

// Enquiry inbox
// --- Live chat with guests (modules/support/live-chat.ts). Staff screens poll these.
const liveChatFail = (res: Response, next: NextFunction, e: unknown) =>
  e instanceof LiveChatError ? res.status(e.status).json({ success: false, error: e.message }) : next(e);

router.get("/live-chats", async (_req, res, next) => {
  try {
    res.json({ success: true, ...(await staffListLiveChats()) });
  } catch (e) {
    next(e);
  }
});

router.get("/live-chats/pending", async (_req, res, next) => {
  try {
    res.json({ success: true, ...(await staffLiveChatPending()) });
  } catch (e) {
    next(e);
  }
});

router.get("/live-chats/:id", async (req, res, next) => {
  try {
    res.json({ success: true, chat: await staffGetLiveChat(String(req.params.id)) });
  } catch (e) {
    liveChatFail(res, next, e);
  }
});

router.post("/live-chats/:id/messages", async (req, res, next) => {
  const body = parseOr400(z.object({ body: z.string().trim().min(1).max(2000) }), req.body, res);
  if (!body) return;
  try {
    const { staff } = req as unknown as StaffRequest;
    res.status(201).json({ success: true, chat: await staffSendLiveChat(String(req.params.id), staff, body.body) });
  } catch (e) {
    liveChatFail(res, next, e);
  }
});

router.post("/live-chats/:id/close", async (req, res, next) => {
  try {
    const { staff } = req as unknown as StaffRequest;
    const chat = await staffCloseLiveChat(String(req.params.id), staff);
    await audit(req, "CLOSE_LIVE_CHAT", "LiveChat", chat.id, {});
    res.json({ success: true, chat });
  } catch (e) {
    liveChatFail(res, next, e);
  }
});

// Block on a chat: blocks the guest's email and IP and ends the chat (unblock in Admin → Security).
router.post("/live-chats/:id/block", rateLimitMiddleware("admin_block", { maxRequests: 60, windowSeconds: 600 }), async (req, res, next) => {
  const body = parseOr400(z.object({ reason: z.string().trim().max(200).optional() }), req.body ?? {}, res);
  if (!body) return;
  try {
    const { staff } = req as unknown as StaffRequest;
    const result = await staffBlockLiveChat(String(req.params.id), staff, { staffIp: clientIp(req), reason: body.reason });
    for (const b of result.blocked) await audit(req, "SENDER_BLOCKED", "BlockedSender", b.id, { kind: b.kind, value: b.value, from: "live chat", chatId: result.chat.id });
    res.json({ success: true, ...result });
  } catch (e) {
    liveChatFail(res, next, e);
  }
});

router.get("/enquiries", async (req, res, next) => {
  try {
    const q = parseOr400(z.object({ status: z.enum(["NEW", "REPLIED", "CLOSED"]).optional() }), req.query, res);
    if (!q) return;
    const enquiries = await prisma.enquiry.findMany({ where: q.status ? { status: q.status } : undefined, orderBy: { createdAt: "desc" }, take: 200 });
    res.json({ success: true, enquiries });
  } catch (e) {
    next(e);
  }
});

router.patch("/enquiries/:id", async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ status: z.enum(["NEW", "REPLIED", "CLOSED"]) }), req.body, res);
    if (!body) return;
    const enquiry = await prisma.enquiry.update({ where: { id: String(req.params.id) }, data: { status: body.status } });
    await audit(req, "UPDATE_ENQUIRY", "Enquiry", enquiry.id, body);
    res.json({ success: true, enquiry });
  } catch (e) {
    next(e);
  }
});

// Bookings: search, staff edits (named fields only), resend voucher
const bookingSelect = {
  id: true,
  bookingReference: true,
  status: true,
  customerName: true,
  customerEmail: true,
  customerPhone: true,
  adultsCount: true,
  childrenCount: true,
  infantsCount: true,
  totalSeats: true,
  totalAmount: true,
  currency: true,
  pickupStopId: true,
  pickupStop: { select: { name: true, town: true } },
  pickupTime: true,
  pickupCustomText: true,
  specialRequests: true,
  adminNotes: true,
  isBoarded: true,
  createdAt: true,
  bokunBookingId: true,
  tourDepartureId: true,
  priceSnapshot: true,
  flags: { where: { status: "OPEN" }, select: { id: true, type: true } },
  tourDeparture: {
    select: {
      date: true,
      departureTime: true,
      shuttleRouteId: true,
      tour: { select: { slug: true, title: true, category: true } },
      shuttleRoute: { select: { name: true } },
    },
  },
} as const;

const bookingsQuerySchema = z.object({
  view: z.enum(["upcoming", "past", "all"]).default("upcoming"),
  q: z.string().trim().max(120).optional(),
  status: z.string().max(24).optional(),
  from: day.optional(),
  to: day.optional(),
  departureId: z.string().max(64).optional(),
  flagged: z.enum(["true"]).optional(),
  sort: z.enum(["departure_asc", "departure_desc", "created_desc", "created_asc"]).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(250).default(100),
});

router.get("/bookings", async (req, res, next) => {
  try {
    const q = parseOr400(bookingsQuerySchema, req.query, res);
    if (!q) return;
    const todayStr = todayInMountainTime();
    const todayDate = dateOnly(todayStr);

    // Upcoming view defaults to CONFIRMED unless the caller explicitly asked for another status or ALL.
    const effectiveStatus =
      q.status === "ALL" ? undefined : q.status ? q.status : q.view === "upcoming" ? "CONFIRMED" : undefined;

    const dateFilter: { gte?: Date; lt?: Date; lte?: Date } = {};
    if (q.view === "upcoming") dateFilter.gte = todayDate;
    else if (q.view === "past") dateFilter.lt = todayDate;
    if (q.from) {
      const fromDate = dateOnly(q.from);
      if (!dateFilter.gte || fromDate > dateFilter.gte) dateFilter.gte = fromDate;
    }
    if (q.to) {
      dateFilter.lte = dateOnly(q.to);
    }

    const text = q.q;
    const where = {
      ...(effectiveStatus ? { status: effectiveStatus as never } : {}),
      ...(q.departureId ? { tourDepartureId: q.departureId } : {}),
      ...(q.flagged ? { flags: { some: { status: "OPEN" as const } } } : {}),
      ...(Object.keys(dateFilter).length > 0 ? { tourDeparture: { date: dateFilter } } : {}),
      ...(text
        ? { OR: [{ bookingReference: { contains: text, mode: "insensitive" as const } }, { customerEmail: { contains: text, mode: "insensitive" as const } }, { customerName: { contains: text, mode: "insensitive" as const } }] }
        : {}),
    };

    const effectiveSort = q.sort ?? (q.view === "upcoming" ? "departure_asc" : q.view === "past" ? "departure_desc" : "created_desc");
    const orderBy =
      effectiveSort === "departure_asc"
        ? [{ tourDeparture: { date: "asc" as const } }, { tourDeparture: { departureTime: "asc" as const } }, { createdAt: "asc" as const }]
        : effectiveSort === "departure_desc"
          ? [{ tourDeparture: { date: "desc" as const } }, { tourDeparture: { departureTime: "desc" as const } }, { createdAt: "desc" as const }]
          : effectiveSort === "created_asc"
            ? [{ createdAt: "asc" as const }]
            : [{ createdAt: "desc" as const }];

    const [total, bookings] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.limit,
        take: q.limit,
        select: bookingSelect,
      }),
    ]);

    const rows = bookings.map(({ priceSnapshot, ...b }) => {
      const isShuttle = Boolean(
        b.tourDeparture.shuttleRouteId || b.tourDeparture.tour?.category === "SHUTTLE" || b.tourDeparture.tour?.slug?.includes("shuttle"),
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
        totalAmount: b.totalAmount / 100,
        trip: tripOf(priceSnapshot, b.bookingReference),
      };
    });

    const totalPages = Math.max(1, Math.ceil(total / q.limit));
    res.json({
      success: true,
      view: q.view,
      today: todayStr,
      bookings: rows,
      pagination: { page: q.page, limit: q.limit, total, totalPages, hasMore: q.page < totalPages },
    });
  } catch (e) {
    next(e);
  }
});

const bookingEdit = z
  .object({
    pickupTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
    pickupStopId: z.string().max(64).nullable().optional(),
    pickupCustomText: z.string().trim().max(200).nullable().optional(),
    specialRequests: z.string().trim().max(1000).nullable().optional(),
    adminNotes: z.string().trim().max(2000).nullable().optional(),
  })
  .strict(); // status, prices and contact details change only through their own flows

router.patch("/bookings/:id", async (req, res, next) => {
  try {
    const body = parseOr400(bookingEdit, req.body, res);
    if (!body) return;
    const before = await prisma.booking.findUnique({ where: { id: String(req.params.id) }, select: { pickupTime: true, pickupStopId: true, pickupCustomText: true, specialRequests: true } });
    const booking = await prisma.booking.update({ where: { id: String(req.params.id) }, data: body, select: bookingSelect });
    await audit(req, "UPDATE_BOOKING", "Booking", booking.id, body);
    // Pickup or requests changed: the Bókun booking's note follows (bokun-sync.ts, NOTE task).
    const noteFields = ["pickupTime", "pickupStopId", "pickupCustomText", "specialRequests"] as const;
    if (before && noteFields.some((k) => body[k] !== undefined && (body[k] ?? null) !== (before[k] ?? null))) await queueBokunNoteUpdate(booking.id);
    res.json({ success: true, booking: { ...booking, totalAmount: booking.totalAmount / 100 } });
  } catch (e) {
    next(e);
  }
});

router.post("/bookings/:id/resend-voucher", async (req, res, next) => {
  try {
    const booking = await prisma.booking.findUnique({ where: { id: String(req.params.id) } });
    if (!booking) return res.status(404).json({ success: false, error: "Booking not found" });
    // A confirmed booking gets the full confirmation again, with the PDF itinerary of its trip.
    if (booking.status === "CONFIRMED" || booking.status === "COMPLETED") {
      const sent = await sendConfirmationEmail(booking.bookingReference, { force: true });
      if (sent !== "sent") return res.status(502).json({ success: false, error: "The email couldn't be sent. The error is on the booking; try again shortly." });
      await audit(req, "RESEND_VOUCHER", "Booking", booking.id, { withItinerary: true });
      return res.json({ success: true });
    }
    const link = voucherLink(booking.bookingReference);
    const voucherEmail = renderMasterEmail({
      site: siteUrl(),
      subject: `Your Vista Chase voucher: ${booking.bookingReference}`,
      preheader: `View your digital voucher for booking ${booking.bookingReference}`,
      title: "Your Booking Voucher",
      greeting: `Hi ${booking.customerName.replace(/[<>&]/g, "")},`,
      paragraphs: [
        `Here is your voucher for booking <strong>${booking.bookingReference}</strong>. Please present it to your driver or guide at pickup.`,
      ],
      cta: {
        label: "Open Your Voucher",
        url: link,
      },
      fallbackText: "If the button doesn't work, open your voucher directly using this link:",
      fallbackUrl: link,
      plainTextLines: [
        `Your Vista Chase Voucher: ${booking.bookingReference}`,
        "",
        `Hi ${booking.customerName},`,
        "",
        `View your booking voucher: ${link}`,
      ],
    });
    await getEmailProvider().sendEmail({
      to: booking.customerEmail,
      subject: voucherEmail.subject,
      html: voucherEmail.html,
      text: voucherEmail.text,
    });
    await audit(req, "RESEND_VOUCHER", "Booking", booking.id, {});
    res.json({ success: true });
  } catch (e) {
    next(e);
  }
});

// Link bookings into one multi-day trip (a private multi-day tour booked day by day with Quick
// Book): one reference, one confirmation email and one PDF itinerary for all days (trip.ts).
const tripSchema = z.object({
  references: z.array(referenceSchema).min(2).max(14),
  title: z.string().trim().min(3).max(120),
  notifyGuest: z.boolean().default(false),
});

router.post("/trips", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(tripSchema, req.body, res);
    if (!body) return;
    const linked = await linkTripBookings(body.references, body.title);
    if ("error" in linked) return res.status(400).json({ success: false, error: linked.error });
    for (const bookingId of linked.ids) await audit(req, "LINK_TRIP", "Booking", bookingId, { title: body.title, references: linked.references });
    const email = body.notifyGuest ? await sendConfirmationEmail(linked.references[0], { force: true }) : null;
    res.json({ success: true, reference: linked.references[0], references: linked.references, email });
  } catch (e) {
    next(e);
  }
});

// Booking detail: payments, open and closed flags, and the booking's own audit trail.
router.get("/bookings/:id", async (req, res, next) => {
  try {
    const booking = await prisma.booking.findUnique({
      where: { id: id(req) },
      select: {
        ...bookingSelect,
        adultsCount: true, childrenCount: true, infantsCount: true, pickupStopId: true, tourDepartureId: true, paymentExpiresAt: true,
        pickupStop: { select: { name: true, town: true } },
        items: { select: { name: true, price: true, quantity: true } },
        payments: { select: { id: true, amount: true, currency: true, provider: true, status: true, createdAt: true } },
        flags: { orderBy: { createdAt: "desc" } },
        confirmationEmailSentAt: true,
        confirmationEmailError: true,
        externalSyncStatus: true,
      },
    });
    if (!booking) return res.status(404).json({ success: false, error: "Booking not found" });
    const trip = tripOf(booking.priceSnapshot, booking.bookingReference);
    const history = await prisma.auditLog.findMany({
      where: { entityType: "Booking", entityId: booking.id },
      orderBy: { createdAt: "asc" },
      take: 100,
      include: { user: { select: { name: true, email: true } } },
    });
    res.json({
      success: true,
      booking: {
        ...booking,
        priceSnapshot: undefined,
        // e.g. "Round trip (Calgary Airport (YYC) to Banff and back), ..., 2 x CAD 850.00 = CAD 1,700.00"
        airportTransfer: airportTransferSummary(booking.priceSnapshot),
        // e.g. "Banff Gondola for 2 adults, 1 child (price confirmed by our team); ..."
        activities: activitiesSummary(booking.priceSnapshot),
        trip: trip ? await tripSummary(trip) : null,
        // False while EMAIL_PROVIDER/RESEND_API_KEY aren't set: emails are only written to the server log.
        emailDelivery: emailDeliveryConfigured(),
        totalAmount: booking.totalAmount / 100,
        items: booking.items.map((i) => ({ ...i, price: i.price / 100 })),
        payments: booking.payments.map((p) => ({ ...p, amount: p.amount / 100 })),
        flags: booking.flags.map((f) => ({ ...f, amount: f.amountCents != null ? f.amountCents / 100 : null })),
      },
      history,
      refundsViaProvider: staffRefundsViaProvider(),
    });
  } catch (e) {
    next(e);
  }
});

// Manage booking page (modules/admin/booking-manage.ts): overview, change tour date, edit guest
// details and a Bókun check for one booking. Added alongside the routes above, which are unchanged.
router.get("/bookings/:id/overview", async (req, res, next) => {
  try {
    const overview = await bookingOverview(id(req));
    if (!overview) return res.status(404).json({ success: false, error: "Booking not found" });
    const me = await prisma.user.findUnique({ where: { id: staffId(req) }, select: { name: true, email: true, role: true } });
    res.json({ success: true, overview, staff: me });
  } catch (e) {
    next(e);
  }
});

router.get("/bookings/:id/date-options", async (req, res, next) => {
  try {
    const q = parseOr400(z.object({ from: day.optional(), to: day.optional() }), req.query, res);
    if (!q) return;
    send(res, await dateOptions(id(req), q));
  } catch (e) {
    next(e);
  }
});

router.post("/bookings/:id/change-date", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(
      z.object({ departureId: z.string().min(1).max(64), reason: z.string().trim().min(3).max(500), notifyGuest: z.boolean().default(true) }),
      req.body,
      res,
    );
    if (!body) return;
    send(res, await changeBookingDate(id(req), body, staffId(req)));
  } catch (e) {
    next(e);
  }
});

router.post("/bookings/:id/guest", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(
      z
        .object({
          customerName: z.string().trim().min(2).max(120).optional(),
          customerEmail: emailSchema.optional(),
          customerPhone: z.string().trim().min(6).max(32).regex(/^[+()\d\s.-]+$/, "Use digits, spaces and + ( ) - only").optional(),
        })
        .strict(),
      req.body,
      res,
    );
    if (!body) return;
    send(res, await updateGuestContact(id(req), body, staffId(req)));
  } catch (e) {
    next(e);
  }
});

router.post("/bookings/:id/bokun-check", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    if (!bokunConnected()) return res.status(409).json({ success: false, error: "Bókun isn't connected yet." });
    const booking = await prisma.booking.findUnique({ where: { id: id(req) }, select: { id: true, bokunBookingId: true } });
    if (!booking) return res.status(404).json({ success: false, error: "Booking not found" });
    // Not in Bókun yet: send whatever is waiting (or stopped) for it.
    const outbound = booking.bokunBookingId ? null : await processBokunSyncTasks({ bookingId: booking.id });
    const inbound = booking.bokunBookingId ? await pullBokunChanges({ bookingId: booking.id }) : null;
    res.json({ success: true, outbound, inbound });
  } catch (e) {
    next(e);
  }
});

// Staff cancellation: no guest deadline; seats are released and the refund decision is recorded
// (sent through the payment provider only when STAFF_REFUNDS_VIA_PROVIDER=true).
const cancelSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  refund: z.enum(["POLICY", "FULL", "NONE"]),
  notifyGuest: z.boolean().default(true),
});

router.post("/bookings/:id/cancel", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(cancelSchema, req.body, res);
    if (!body) return;
    const result = await staffCancelBooking(id(req), body, staffId(req));
    if (result.status !== 200) return send(res, result);
    send(res, { ...result, paid: result.paidCents / 100, refundOwed: result.refundOwedCents / 100, refunded: result.refundedCents / 100, refundDue: result.refundDueCents / 100 });
  } catch (e) {
    next(e);
  }
});

// Requests (docs/ADMIN.md): guests' cancellation requests, and bookings waiting for staff approval.
router.get("/requests", async (_req, res, next) => {
  try {
    const [requests, changes] = await Promise.all([listRequests(), listChangeRequests()]);
    res.json({ success: true, ...requests, changes, refundsViaProvider: staffRefundsViaProvider() });
  } catch (e) {
    next(e);
  }
});

router.post("/requests/:id/approve", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(
      z.object({ refund: z.enum(["POLICY", "FULL", "NONE"]), note: z.string().trim().max(500).optional(), notifyGuest: z.boolean().default(true) }),
      req.body,
      res,
    );
    if (!body) return;
    const result = await approveCancellation(id(req), body, staffId(req));
    if (result.status !== 200 || !("paidCents" in result)) return send(res, result);
    send(res, { ...result, paid: result.paidCents / 100, refundOwed: result.refundOwedCents / 100, refunded: result.refundedCents / 100, refundDue: result.refundDueCents / 100 });
  } catch (e) {
    next(e);
  }
});

// Booking changes (modules/bookings/booking-changes.ts): preview, apply (seats, invoice, refund or
// amount due, Bókun) and decline a guest's change request.
router.post("/bookings/:id/change/preview", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(changeInputSchema, req.body, res);
    if (!body) return;
    const plan = await planBookingChange(id(req), body);
    if (plan.status !== 200) return send(res, plan);
    send(res, { status: 200, preview: planSummary(plan) });
  } catch (e) {
    next(e);
  }
});

router.post("/bookings/:id/change", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(changeInputSchema, req.body, res);
    if (!body) return;
    send(res, await applyBookingChange(id(req), body, staffId(req)));
  } catch (e) {
    next(e);
  }
});

router.post("/requests/:id/decline-change", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ reason: z.string().trim().min(3).max(500), notifyGuest: z.boolean().default(true) }), req.body, res);
    if (!body) return;
    send(res, await declineChangeRequest(id(req), body, staffId(req)));
  } catch (e) {
    next(e);
  }
});

router.post("/requests/:id/decline", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ reason: z.string().trim().min(3).max(500), notifyGuest: z.boolean().default(true) }), req.body, res);
    if (!body) return;
    send(res, await declineCancellation(id(req), body, staffId(req)));
  } catch (e) {
    next(e);
  }
});

// Approve a booking left waiting for payment (card failed or unfinished) or paid but unsynced.
router.post("/bookings/:id/approve", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(
      z.object({
        payment: z.object({ method: z.enum([...OFFLINE_METHODS, "UNPAID"]), reference: z.string().trim().max(120).optional() }),
        notifyGuest: z.boolean().default(true),
      }),
      req.body,
      res,
    );
    if (!body) return;
    send(res, await approveBooking(id(req), body, staffId(req)));
  } catch (e) {
    next(e);
  }
});

// Quick Book: staff book for a guest on the phone or at the desk, paid offline or still due.
const quickBookSchema = z.object({
  departureId: z.string().min(1).max(64),
  customerName: z.string().trim().min(2).max(120),
  customerEmail: emailSchema,
  customerPhone: z.string().trim().min(7).max(32),
  pickupStopId: z.string().max(64).optional(),
  pickupCustomText: z.string().trim().max(200).optional(),
  pickupTime: clock.optional(),
  adultsCount: z.number().int().min(1).max(30),
  childrenCount: z.number().int().min(0).max(30).default(0),
  infantsCount: z.number().int().min(0).max(10).default(0),
  specialRequests: z.string().trim().max(1000).optional(),
  addOns: z.array(z.object({ id: z.string().max(40).optional(), name: z.string().max(120).optional() })).max(10).default([]),
  promoCode: z.string().trim().max(40).optional(),
  payment: z.object({ method: z.enum([...OFFLINE_METHODS, "UNPAID"]), reference: z.string().trim().max(120).optional() }),
  notifyGuest: z.boolean().default(true),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/).optional(),
});

router.post("/quick-book", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(quickBookSchema, req.body, res);
    if (!body) return;
    send(res, await quickBook(body, staffId(req)));
  } catch (e) {
    next(e);
  }
});

// Flags: payments that didn't match or came late, refunds owed, Quick Book payments due.
const FLAG_TYPES = ["PAYMENT_AMOUNT_MISMATCH", "LATE_PAYMENT", "REFUND_DUE", "PAYMENT_DUE", "CANCEL_REQUEST", "OTHER"] as const;

router.get("/flags", async (req, res, next) => {
  try {
    const q = parseOr400(z.object({ status: z.enum(["OPEN", "RESOLVED"]).optional(), type: z.enum(FLAG_TYPES).optional(), bookingId: z.string().max(64).optional() }), req.query, res);
    if (!q) return;
    res.json({ success: true, ...(await listFlags(q)), refundsViaProvider: staffRefundsViaProvider() });
  } catch (e) {
    next(e);
  }
});

router.post("/flags/:id/resolve", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ resolution: z.string().trim().min(3).max(500) }), req.body, res);
    if (!body) return;
    send(res, await resolveFlag(id(req), body.resolution, staffId(req)));
  } catch (e) {
    next(e);
  }
});

router.post("/flags/:id/mark-refunded", requireStaff(["ADMIN"]), async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ reference: z.string().trim().min(2).max(120), note: z.string().trim().max(500).optional() }), req.body, res);
    if (!body) return;
    send(res, await markRefunded(id(req), body, staffId(req)));
  } catch (e) {
    next(e);
  }
});

router.post("/flags/:id/record-payment", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ method: z.enum(OFFLINE_METHODS), reference: z.string().trim().max(120).optional() }), req.body, res);
    if (!body) return;
    send(res, await recordPayment(id(req), body, staffId(req)));
  } catch (e) {
    next(e);
  }
});

// Departures: list, add, edit price and seats, take off sale or put back on sale.
router.get("/departures", async (req, res, next) => {
  try {
    const q = parseOr400(
      z.object({ tourSlug: z.string().max(120).optional(), routeSlug: z.string().max(120).optional(), from: day.optional(), to: day.optional(), status: z.enum(["ACTIVE", "FULL", "CANCELLED"]).optional() }),
      req.query,
      res,
    );
    if (!q) return;
    if (q.from && q.to && q.from > q.to) return res.status(400).json({ success: false, error: "The start date is after the end date." });
    res.json({ success: true, ...(await listDepartures(q)) });
  } catch (e) {
    next(e);
  }
});

router.get("/departures/products", async (_req, res, next) => {
  try {
    res.json({ success: true, ...(await departureProducts()) });
  } catch (e) {
    next(e);
  }
});

const dollars = z.number().min(0).max(100_000);
const newDepartures = z
  .object({
    tourSlug: z.string().max(120).optional(),
    routeSlug: z.string().max(120).optional(),
    dates: z.array(day).min(1).max(92),
    times: z.array(clock).min(1).max(8),
    returnTime: clock.nullable().optional(),
    capacityTotal: z.number().int().min(1).max(100),
    price: dollars,
    childPrice: dollars.nullable().optional(),
    infantPrice: dollars.nullable().optional(),
  })
  .refine((d) => Boolean(d.tourSlug) !== Boolean(d.routeSlug), "Choose a tour or a shuttle route");

router.post("/departures", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(newDepartures, req.body, res);
    if (!body) return;
    const result = await createDepartures(body);
    if (result.status === 201) {
      await audit(req, "CREATE_DEPARTURES", "TourDeparture", (result.created[0] ?? "none").slice(0, 190), { ...body, created: result.created.length, skipped: result.skipped });
    }
    send(res, result);
  } catch (e) {
    next(e);
  }
});

const departureEdit = z
  .object({ capacityTotal: z.number().int().min(0).max(100).optional(), price: dollars.optional(), childPrice: dollars.nullable().optional(), infantPrice: dollars.nullable().optional(), returnTime: clock.nullable().optional() })
  .strict(); // date and time are fixed: cancel the departure and add a new one instead

router.patch("/departures/:id", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(departureEdit, req.body, res);
    if (!body) return;
    const result = await updateDeparture(id(req), body);
    if (result.status === 200) await audit(req, "UPDATE_DEPARTURE", "TourDeparture", id(req), { changes: body, before: result.before });
    send(res, result);
  } catch (e) {
    next(e);
  }
});

router.post("/departures/:id/status", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(z.object({ status: z.enum(["ACTIVE", "CANCELLED"]), reason: z.string().trim().max(500).optional() }), req.body, res);
    if (!body) return;
    const result = await setDepartureStatus(id(req), body.status);
    if (result.status === 200) await audit(req, body.status === "CANCELLED" ? "CANCEL_DEPARTURE" : "REOPEN_DEPARTURE", "TourDeparture", id(req), { reason: body.reason ?? null, previous: result.previous });
    send(res, result);
  } catch (e) {
    next(e);
  }
});

// Passenger manifest for one departure: JSON for the printable page, or ?format=csv.
router.get("/departures/:id/manifest", async (req, res, next) => {
  try {
    const manifest = await getDepartureManifest(id(req));
    if (!manifest) return res.status(404).json({ success: false, error: "Departure not found" });
    await audit(req, req.query.format === "csv" ? "EXPORT_MANIFEST" : "VIEW_MANIFEST", "TourDeparture", manifest.departureId, {});
    res.setHeader("Cache-Control", "no-store");
    if (req.query.format === "csv") {
      const name = `manifest-${manifest.date}-${(manifest.departureTime ?? "").replace(":", "")}.csv`;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
      return res.send("﻿" + manifestCsv(manifest));
    }
    res.json({ success: true, manifest });
  } catch (e) {
    next(e);
  }
});

// Pickup stops: every stop (turned-off ones too); changes are audited.
router.get("/pickup-stops", async (_req, res, next) => {
  try {
    res.json({ success: true, stops: await listStops() });
  } catch (e) {
    next(e);
  }
});

const stopSchema = z.object({
  name: z.string().trim().min(2).max(120),
  town: z.string().trim().min(2).max(60),
  address: z.string().trim().min(3).max(200),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  instructions: z.string().trim().max(1000).default(""),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  isActive: z.boolean().optional(),
});

router.post("/pickup-stops", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(stopSchema, req.body, res);
    if (!body) return;
    const result = await createStop(body);
    if (result.status === 201) await audit(req, "CREATE_PICKUP_STOP", "ShuttleStop", result.stop.id, body);
    send(res, result);
  } catch (e) {
    next(e);
  }
});

router.patch("/pickup-stops/:id", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const body = parseOr400(stopSchema.partial().strict(), req.body, res);
    if (!body) return;
    const result = await updateStop(id(req), body);
    if (result.status !== 200) return send(res, result);
    const before = Object.fromEntries(Object.keys(body).map((k) => [k, result.before[k as keyof typeof result.before]]));
    await audit(req, "UPDATE_PICKUP_STOP", "ShuttleStop", result.stop.id, { changes: body, before });
    send(res, { status: 200, stop: result.stop });
  } catch (e) {
    next(e);
  }
});

// Custom booking links (Admin → Custom booking links / Custom booking data): admins and operators
// build a private trip and send the customer a link to pay (modules/custom-links).
router.get("/custom-links", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const q = parseOr400(z.object({ status: z.enum(CUSTOM_LINK_STATUSES).optional(), q: z.string().trim().max(120).optional() }), req.query, res);
    if (!q) return;
    res.json({ success: true, links: await listLinks(q) });
  } catch (e) {
    next(e);
  }
});

router.post("/custom-links", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const parsed = createLinkSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const fields = Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message]));
      return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message ?? "Please check the form.", fields });
    }
    const result = await createLink(parsed.data, staffId(req));
    if (result.status !== 201) return res.status(result.status).json({ success: false, error: result.error, fields: result.fields });
    await audit(req, "CREATE_CUSTOM_LINK", "CustomBookingLink", result.link.id, {
      reference: result.link.reference,
      customerEmail: result.link.customerEmail,
      totalCents: result.link.totalCents,
      emailed: result.emailed,
    });
    res.status(201).json({ success: true, ...result, status: undefined });
  } catch (e) {
    next(e);
  }
});

router.post("/custom-links/:id/revoke", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const result = await revokeLink(id(req));
    if (result.status === 200) await audit(req, "REVOKE_CUSTOM_LINK", "CustomBookingLink", id(req), { reference: result.link.reference });
    send(res, result);
  } catch (e) {
    next(e);
  }
});

router.post("/custom-links/:id/email", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const result = await resendLinkEmail(id(req));
    if (result.status === 200) await audit(req, "EMAIL_CUSTOM_LINK", "CustomBookingLink", id(req), { reference: result.link.reference });
    send(res, result);
  } catch (e) {
    next(e);
  }
});

// Promo codes (Admin → Promo codes): staff see them; admins create, change and delete them.
router.get("/promo-codes", requireStaff(MANAGERS), async (_req, res, next) => {
  try {
    // Active partners, for "Give this code to a partner".
    const partners = await prisma.affiliate.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } });
    res.json({ success: true, ...(await listPromos()), partners });
  } catch (e) {
    next(e);
  }
});

const promoSchema = z
  .object({
    code: z.string().trim().regex(/^[A-Za-z0-9_-]{3,40}$/, "Use 3 to 40 letters, numbers, - or _ (no spaces)."),
    kind: z.enum(["PERCENT", "AMOUNT"]),
    value: z.number().positive(),
    isActive: z.boolean().optional(),
    startsOn: day.nullable().optional(),
    endsOn: day.nullable().optional(),
    maxUses: z.number().int().min(1).max(100_000).nullable().optional(),
    note: z.string().trim().max(300).optional(),
    // "Where does it apply": any subset of SHARED, PRIVATE, SHUTTLE, AIRPORT_TRANSFER.
    appliesTo: z
      .array(z.enum(["SHARED", "PRIVATE", "SHUTTLE", "AIRPORT_TRANSFER"]))
      .min(1, "Choose where the coupon applies: shared tours, private tours, shuttles or airport transfers.")
      .max(4)
      .optional(),
    // A partner's coupon (owner, 2026-11-26: only the Vista Chase team makes coupon codes): bookings
    // made with it are credited to this partner.
    affiliateId: z.string().min(1).max(40).nullable().optional(),
  })
  .strict();

/** The partner a coupon is given to must exist and be active (suspended partners' codes are refused at checkout anyway). */
async function promoPartnerError(affiliateId: string | null | undefined) {
  if (!affiliateId) return null;
  const partner = await prisma.affiliate.findUnique({ where: { id: affiliateId }, select: { status: true } });
  if (!partner) return "Partner not found.";
  return partner.status === "ACTIVE" ? null : "That partner isn't active, so their coupon wouldn't work. Approve or reactivate them first.";
}

const promoValueError = (b: { kind?: string; value?: number }) =>
  b.kind === "PERCENT" && (!Number.isInteger(b.value) || (b.value ?? 0) > 100)
    ? "A percent discount must be a whole number from 1 to 100."
    : b.kind === "AMOUNT" && (b.value ?? 0) > 10_000
      ? "A fixed discount can be at most CAD 10,000."
      : null;

router.post("/promo-codes", requireStaff(["ADMIN"]), async (req, res, next) => {
  try {
    const body = parseOr400(promoSchema, req.body, res);
    if (!body) return;
    const bad = promoValueError(body) ?? (await promoPartnerError(body.affiliateId));
    if (bad) return res.status(400).json({ success: false, error: bad });
    const result = await createPromo(body);
    if (result.status === 201) await audit(req, "CREATE_PROMO_CODE", "PromoCode", result.promo.id, body);
    send(res, result);
  } catch (e) {
    next(e);
  }
});

router.patch("/promo-codes/:id", requireStaff(["ADMIN"]), async (req, res, next) => {
  try {
    const body = parseOr400(promoSchema.partial(), req.body, res);
    if (!body) return;
    const bad = promoValueError(body) ?? (await promoPartnerError(body.affiliateId));
    if (bad) return res.status(400).json({ success: false, error: bad });
    const result = await updatePromo(id(req), body);
    if (result.status !== 200) return send(res, result);
    await audit(req, "UPDATE_PROMO_CODE", "PromoCode", result.promo.id, { changes: body, code: result.before.code });
    send(res, { status: 200, promo: result.promo });
  } catch (e) {
    next(e);
  }
});

router.delete("/promo-codes/:id", requireStaff(["ADMIN"]), async (req, res, next) => {
  try {
    const result = await deletePromo(id(req));
    if (result.status === 200) await audit(req, "DELETE_PROMO_CODE", "PromoCode", result.promo.id, { code: result.promo.code });
    send(res, result);
  } catch (e) {
    next(e);
  }
});

// Admin only: audit log and staff list (no password hashes or tokens)
// Filters: action, entity (type and id), staff member, date range (Mountain Time days); newest
// first, 100 a page, `before` = the id of the last row shown.
const auditQuery = z.object({
  action: z.string().trim().max(60).optional(),
  entityType: z.string().trim().max(40).optional(),
  entityId: z.string().trim().max(200).optional(),
  userId: z.string().trim().max(64).optional(),
  q: z.string().trim().max(120).optional(),
  from: day.optional(),
  to: day.optional(),
  before: z.string().max(64).optional(),
});

function startOfMountainDay(value: string, plusDays = 0) {
  const d = dateOnly(value);
  d.setUTCDate(d.getUTCDate() + plusDays);
  return getMountainTimeInstant(d, timeOfDay("00:00"));
}

router.get("/audit-logs", requireStaff(["ADMIN"]), async (req, res, next) => {
  try {
    const q = parseOr400(auditQuery, req.query, res);
    if (!q) return;
    // A booking reference finds that booking's rows.
    const booking = q.q ? await prisma.booking.findFirst({ where: { bookingReference: { equals: q.q, mode: "insensitive" } }, select: { id: true } }) : null;
    const where = {
      ...(q.action ? { action: q.action } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.userId ? { userId: q.userId === "system" ? null : q.userId } : {}),
      ...(q.q ? { entityId: booking?.id ?? q.q } : {}),
      ...(q.from || q.to
        ? { createdAt: { ...(q.from ? { gte: startOfMountainDay(q.from) } : {}), ...(q.to ? { lt: startOfMountainDay(q.to, 1) } : {}) } }
        : {}),
    };
    const page = await prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 101,
      ...(q.before ? { cursor: { id: q.before }, skip: 1 } : {}),
      include: { user: { select: { id: true, name: true, email: true, role: true } } },
    });
    const [actions, entityTypes, people] = q.before
      ? [[], [], []]
      : await Promise.all([
          prisma.auditLog.groupBy({ by: ["action"], _count: true, orderBy: { action: "asc" } }),
          prisma.auditLog.groupBy({ by: ["entityType"], _count: true, orderBy: { entityType: "asc" } }),
          prisma.user.findMany({ where: { auditLogs: { some: {} } }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
        ]);
    res.json({
      success: true,
      logs: page.slice(0, 100),
      next: page.length > 100 ? page[99].id : null,
      filters: { actions: actions.map((a) => a.action), entityTypes: entityTypes.map((e) => e.entityType), people },
    });
  } catch (e) {
    next(e);
  }
});

router.get("/staff", requireStaff(["ADMIN"]), async (_req, res, next) => {
  try {
    const staff = await prisma.user.findMany({
      where: { role: { in: STAFF_LIST_ROLES as never } },
      orderBy: { createdAt: "desc" },
      select: { id: true, email: true, name: true, phone: true, role: true, lockedUntil: true, createdAt: true, resetTokenExpiry: true },
    });
    // "Invited" = has never chosen a password; the link itself is never sent back here.
    const invited = new Set(
      (await prisma.auditLog.findMany({ where: { action: "STAFF_INVITED", entityId: { in: staff.map((s) => s.id) } }, select: { entityId: true } })).map((a) => a.entityId),
    );
    const passwordSet = new Set(
      (await prisma.auditLog.findMany({ where: { action: "STAFF_PASSWORD_SET", entityId: { in: [...invited] } }, select: { entityId: true } })).map((a) => a.entityId),
    );
    res.json({
      success: true,
      staff: staff.map(({ resetTokenExpiry, ...s }) => ({ ...s, pendingInvite: invited.has(s.id) && !passwordSet.has(s.id), linkExpires: resetTokenExpiry })),
      emailConfigured: emailDeliveryConfigured(),
    });
  } catch (e) {
    next(e);
  }
});

const roleChange = z.object({ role: z.enum([...ASSIGNABLE_ROLES, "CUSTOMER"]) });
const INVITE_HOURS = 72;
const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

/**
 * A one-time "choose your password" link (the same token the password-reset page uses; only its
 * hash is stored). It is emailed when email is set up, and returned once to the admin so they can
 * pass it on themselves. It is never logged or written to the audit log.
 */
async function issueSetupLink(user: { id: string; email: string; name: string }, purpose: "invite" | "reset") {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + INVITE_HOURS * 60 * 60 * 1000);
  await prisma.user.update({ where: { id: user.id }, data: { resetToken: sha256(token), resetTokenExpiry: expires } });
  const link = `${siteUrl()}/reset-password?token=${token}`;
  let emailed = false;
  if (emailDeliveryConfigured()) {
    const name = user.name.replace(/[<>&]/g, "");
    const setupEmail = renderMasterEmail({
      site: siteUrl(),
      subject: purpose === "invite" ? "Your Vista Chase staff account" : "Set a new Vista Chase password",
      preheader: purpose === "invite" ? "An account has been created for you on the Vista Chase dashboard." : "Set a new password for your Vista Chase account.",
      title: purpose === "invite" ? "Welcome to the Team" : "Set Your Password",
      greeting: `Hi ${name},`,
      paragraphs: [
        purpose === "invite"
          ? "An account has been created for you on the Vista Chase team dashboard."
          : "An administrator requested a new password link for your account.",
        `Click the button below to choose your password. This link works once and expires in ${INVITE_HOURS} hours:`,
      ],
      cta: {
        label: "Choose Your Password",
        url: link,
      },
      fallbackText: "If the button doesn't work, copy and paste this link into your browser:",
      fallbackUrl: link,
      disclaimer: `This setup link works once and expires in ${INVITE_HOURS} hours.`,
      plainTextLines: [
        purpose === "invite" ? "Your Vista Chase Staff Account" : "Set a New Vista Chase Password",
        "",
        `Hi ${name},`,
        "",
        `Choose your password: ${link}`,
        `This link works once and expires in ${INVITE_HOURS} hours.`,
      ],
    });
    const result = await getEmailProvider()
      .sendEmail({
        to: user.email,
        subject: setupEmail.subject,
        html: setupEmail.html,
        text: setupEmail.text,
      })
      .catch(() => ({ success: false }));
    emailed = !!result.success;
  }
  return { link, emailed, expires };
}

/**
 * Making an existing account staff: if the account isn't staff yet and its email was never
 * verified, whoever registered it may not own the address (anyone can sign up with a future staff
 * member's email). So its password is replaced, every sign-in on it ends, and the real owner gets a
 * one-time link by email to choose a password, exactly like a new invite. Returns the link, or
 * null when nothing needed securing.
 */
async function secureNewStaffAccount(req: Request, userId: string, previousRole: string) {
  if ((STAFF_LIST_ROLES as string[]).includes(previousRole)) return null;
  const account = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true, emailVerified: true } });
  if (!account || account.emailVerified) return null;
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(crypto.randomBytes(32).toString("hex")), sessionsValidAfter: new Date() },
  });
  await audit(req, "STAFF_INVITED", "User", userId, { email: account.email, reason: "unverified account made staff" });
  return issueSetupLink(account, "invite");
}

// Gives an account a staff role. With a name and no existing account, it creates the account
// (no password yet) and returns a one-time link for the person to choose their own password.
// Access follows the role from the next request; role CUSTOMER ends staff access at once.
router.post("/staff", requireStaff(["ADMIN"]), rateLimitMiddleware("staff_invite", { maxRequests: 30, windowSeconds: 3600 }), async (req, res, next) => {
  try {
    const body = parseOr400(
      z.object({ email: emailSchema, role: z.enum(ASSIGNABLE_ROLES), name: z.string().trim().min(2).max(80).optional() }).strict(),
      req.body,
      res,
    );
    if (!body) return;
    const existing = await prisma.user.findFirst({ where: { email: { equals: body.email, mode: "insensitive" } }, select: { id: true, role: true } });
    if (!existing) {
      if (!body.name) return res.status(404).json({ success: false, error: "No account uses this email. Add their name to create one and send an invite link." });
      // An unguessable hash nobody knows: the account can't be signed into until the link is used.
      const passwordHash = await hashPassword(crypto.randomBytes(32).toString("hex"));
      const user = await prisma.user.create({
        data: { email: body.email.toLowerCase(), name: body.name, role: body.role, passwordHash, emailVerified: false },
        select: { id: true, email: true, name: true, role: true },
      });
      await audit(req, "STAFF_INVITED", "User", user.id, { role: body.role, email: user.email });
      const setup = await issueSetupLink(user, "invite");
      return res.status(201).json({ success: true, user, invited: true, setupLink: setup.link, emailed: setup.emailed, linkExpires: setup.expires });
    }
    if (existing.id === staffId(req)) return res.status(400).json({ success: false, error: "You can't change your own role." });
    if (existing.role === "AFFILIATE") return res.status(400).json({ success: false, error: "This is a partner account. Use a separate account for staff work." });
    const user = await prisma.user.update({ where: { id: existing.id }, data: { role: body.role }, select: { id: true, email: true, name: true, role: true } });
    await audit(req, "CHANGE_ROLE", "User", user.id, { role: body.role, previous: existing.role });
    const setup = await secureNewStaffAccount(req, existing.id, existing.role);
    res.json({ success: true, user, invited: !!setup, ...(setup ? { setupLink: setup.link, emailed: setup.emailed, linkExpires: setup.expires } : {}) });
  } catch (e) {
    next(e);
  }
});

// A fresh one-time password link for a staff member (lost invite, forgotten password).
router.post("/staff/:id/setup-link", requireStaff(["ADMIN"]), rateLimitMiddleware("staff_invite", { maxRequests: 30, windowSeconds: 3600 }), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: String(req.params.id) }, select: { id: true, email: true, name: true, role: true } });
    if (!user || !(STAFF_LIST_ROLES as string[]).includes(user.role)) return res.status(404).json({ success: false, error: "Staff account not found" });
    const setup = await issueSetupLink(user, "reset");
    await audit(req, "STAFF_SETUP_LINK_ISSUED", "User", user.id, { emailed: setup.emailed });
    res.json({ success: true, setupLink: setup.link, emailed: setup.emailed, linkExpires: setup.expires });
  } catch (e) {
    next(e);
  }
});

router.patch("/staff/:id", requireStaff(["ADMIN"]), async (req, res, next) => {
  try {
    const body = parseOr400(roleChange, req.body, res);
    if (!body) return;
    if (String(req.params.id) === (req as StaffRequest).staff.userId) return res.status(400).json({ success: false, error: "You can't change your own role." });
    const previous = await prisma.user.findUnique({ where: { id: String(req.params.id) }, select: { role: true } });
    if (!previous) return res.status(404).json({ success: false, error: "Account not found" });
    if (previous.role === "AFFILIATE") return res.status(400).json({ success: false, error: "This is a partner account; change it on the Partners page." });
    const user = await prisma.user.update({ where: { id: String(req.params.id) }, data: { role: body.role }, select: { id: true, email: true, role: true } });
    await audit(req, "CHANGE_ROLE", "User", user.id, { ...body, previous: previous.role });
    const setup = body.role === "CUSTOMER" ? null : await secureNewStaffAccount(req, user.id, previous.role);
    res.json({ success: true, user, ...(setup ? { invited: true, setupLink: setup.link, emailed: setup.emailed, linkExpires: setup.expires } : {}) });
  } catch (e) {
    next(e);
  }
});

// Bókun (docs/BOKUN.md): connection, bookings waiting for or stuck on their way to Bókun, and the
// latest seat sync. Sync, send-upcoming and retry are for managers.
router.get("/bokun", async (_req, res, next) => {
  try {
    const connected = bokunConnected();
    res.json({
      success: true,
      connected,
      apiUrl: bokunConfig().apiUrl,
      testAccount: bokunIsTestAccount(),
      seatSync: bokunAvailabilitySyncEnabled(),
      products: PRODUCT_MAP.filter((p) => p.bookingMode === "BOKUN").map((p) => ({ slug: p.slug, bokunId: p.bokunId })),
      ...(await bokunSyncStatus()),
    });
  } catch (e) {
    next(e);
  }
});

// The connected account's Bókun products, and whether each website product's Bókun ID is among
// them (a test account has different IDs than the live one: docs/BOKUN.md "Test account").
router.get("/bokun/products", async (_req, res, next) => {
  try {
    if (!bokunConnected()) return res.status(409).json({ success: false, error: "Bókun isn't connected yet." });
    const check = await checkBokunProducts();
    res.json({ success: true, ...check });
  } catch (e) {
    if ((e as { status?: number }).status) return res.status(502).json({ success: false, error: `Bókun didn't list its products: ${(e as Error).message.slice(0, 300)}` });
    next(e);
  }
});

router.post("/bokun/sync", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    if (!bokunConnected()) return res.status(409).json({ success: false, error: "Bókun isn't connected yet: add BOKUN_ACCESS_KEY and BOKUN_SECRET_KEY to the server's .env and restart." });
    const bookings = await processBokunSyncTasks();
    const seats = bokunAvailabilitySyncEnabled() ? await syncBokunSeats() : { skipped: bokunIsTestAccount() ? "Seat sync is off for a Bókun test account (BOKUN_AVAILABILITY_SYNC=true turns it on)." : "Seat sync is off (BOKUN_AVAILABILITY_SYNC=false)." };
    await audit(req, "BOKUN_SYNC", "Bokun", "manual", { bookings, seats });
    res.json({ success: true, bookings, seats });
  } catch (e) {
    next(e);
  }
});

router.post("/bokun/queue-upcoming", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const result = await queueUpcomingBookings();
    if (result.status === 200) await audit(req, "BOKUN_QUEUE_UPCOMING", "Bokun", "manual", { queued: result.queued });
    send(res, result);
  } catch (e) {
    next(e);
  }
});

router.post("/bokun/retry/:id", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    if (!bokunConnected()) return res.status(409).json({ success: false, error: "Bókun isn't connected yet." });
    const result = await retryBokunSync(id(req));
    if (result.status === 200) await audit(req, "BOKUN_RETRY", "Booking", id(req), {});
    send(res, result);
  } catch (e) {
    next(e);
  }
});

// ---------------------------------------------------------------------------------------------
// Security (admins only): who sent each public form, with IP and location, and the blocklist
// (modules/security/visitor-log.ts). Every block and unblock is written to the audit log.

const securityQuery = z.object({
  outcome: z.enum(["ACCEPTED", "SPAM", "REFUSED", "BLOCKED", "FLAGGED"]).optional(),
  form: z.string().trim().regex(/^[A-Z_]{2,30}$/).optional(),
  q: z.string().trim().max(200).optional(),
  before: z.string().max(64).optional(),
});

router.get("/security/events", requireStaff(["ADMIN"]), async (req, res, next) => {
  try {
    const q = parseOr400(securityQuery, req.query, res);
    if (!q) return;
    const search = q.q?.toLowerCase();
    const where = {
      ...(q.outcome === "FLAGGED" ? { outcome: { in: ["SPAM", "REFUSED", "BLOCKED"] } } : q.outcome ? { outcome: q.outcome } : {}),
      ...(q.form ? { form: q.form } : {}),
      ...(search
        ? { OR: [{ ip: search }, { email: { contains: search } }, { city: { contains: q.q, mode: "insensitive" as const } }, { country: { contains: q.q, mode: "insensitive" as const } }] }
        : {}),
    };
    const page = await prisma.securityEvent.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 101,
      ...(q.before ? { cursor: { id: q.before }, skip: 1 } : {}),
    });
    const since = new Date(Date.now() - 7 * 24 * 60 * 60_000);
    const [blocked, topIps, counts] = await Promise.all([
      prisma.blockedSender.findMany({ where: activeBlockWhere(), select: { kind: true, value: true, id: true } }),
      q.before
        ? Promise.resolve([])
        : prisma.securityEvent.groupBy({
            by: ["ip"],
            where: { createdAt: { gte: since }, outcome: { in: ["SPAM", "REFUSED", "BLOCKED"] } },
            _count: { _all: true },
            orderBy: { _count: { ip: "desc" } },
            take: 10,
          }),
      q.before
        ? Promise.resolve([])
        : prisma.securityEvent.groupBy({ by: ["outcome"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    ]);
    const blockedId = new Map(blocked.map((b) => [`${b.kind}:${b.value}`, b.id]));
    // A location for each top IP, from its latest row that has one.
    const places = topIps.length
      ? await prisma.securityEvent.findMany({
          where: { ip: { in: topIps.map((t) => t.ip) }, OR: [{ city: { not: null } }, { country: { not: null } }] },
          distinct: ["ip"],
          orderBy: { createdAt: "desc" },
          select: { ip: true, city: true, region: true, country: true },
        })
      : [];
    const placeOf = new Map(places.map((p) => [p.ip, p]));
    res.json({
      success: true,
      yourIp: clientIp(req),
      events: page.slice(0, 100).map((e) => ({
        ...e,
        ipBlockId: blockedId.get(`IP:${e.ip}`) ?? null,
        emailBlockId: e.email ? blockedId.get(`EMAIL:${e.email}`) ?? null : null,
      })),
      next: page.length > 100 ? page[99].id : null,
      topIps: topIps.map((t) => ({ ip: t.ip, count: t._count._all, ...(placeOf.get(t.ip) ?? {}), ipBlockId: blockedId.get(`IP:${t.ip}`) ?? null })),
      last7Days: Object.fromEntries(counts.map((c) => [c.outcome, c._count._all])),
    });
  } catch (e) {
    next(e);
  }
});

router.get("/security/blocked", requireStaff(["ADMIN"]), async (_req, res, next) => {
  try {
    const rows = await prisma.blockedSender.findMany({ orderBy: { createdAt: "desc" }, take: 1000 });
    const ids = [...new Set(rows.map((r) => r.createdById).filter((v): v is string => !!v))];
    const people = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } }) : [];
    const who = new Map(people.map((p) => [p.id, p.name || p.email]));
    res.json({ success: true, blocked: rows.map((r) => ({ ...r, createdBy: r.createdById ? who.get(r.createdById) ?? null : null })) });
  } catch (e) {
    next(e);
  }
});

const blockSchema = z.object({
  kind: z.enum(["IP", "EMAIL"]),
  value: z.string().trim().min(3).max(200),
  reason: z.string().trim().max(200).optional(),
});

router.post("/security/blocked", requireStaff(["ADMIN"]), rateLimitMiddleware("admin_block", { maxRequests: 60, windowSeconds: 600 }), async (req, res, next) => {
  try {
    const body = parseOr400(blockSchema, req.body, res);
    if (!body) return;
    let value = body.value;
    if (body.kind === "IP") {
      value = value.replace(/^::ffff:/i, "").toLowerCase();
      if (!net.isIP(value)) return res.status(400).json({ success: false, error: "That isn't an IP address." });
      if (isPrivateAddress(value)) return res.status(400).json({ success: false, error: "That's a private or server address. Blocking it could block every visitor." });
      if (value === clientIp(req)) return res.status(400).json({ success: false, error: "That's your own IP address right now. Blocking it would block you." });
    } else {
      value = value.toLowerCase();
      if (!emailSchema.safeParse(value).success) return res.status(400).json({ success: false, error: "That isn't an email address." });
      const staffUser = await prisma.user.findUnique({ where: { email: value }, select: { role: true } });
      if (staffUser && staffUser.role !== "CUSTOMER" && staffUser.role !== "AFFILIATE") {
        return res.status(400).json({ success: false, error: "That email belongs to a staff account." });
      }
    }
    const row = await prisma.blockedSender.upsert({
      where: { kind_value: { kind: body.kind, value } },
      create: { kind: body.kind, value, reason: body.reason || null, createdById: staffId(req) },
      // A manual block is permanent, also over an automatic one that would lapse.
      update: { reason: body.reason || undefined, auto: false, expiresAt: null, createdById: staffId(req) },
    });
    forgetBlocklist();
    await audit(req, "SENDER_BLOCKED", "BlockedSender", row.id, { kind: body.kind, value, reason: body.reason ?? null });
    res.status(201).json({ success: true, blocked: row });
  } catch (e) {
    next(e);
  }
});

router.delete("/security/blocked/:id", requireStaff(["ADMIN"]), async (req, res, next) => {
  try {
    const row = await prisma.blockedSender.findUnique({ where: { id: id(req) } });
    if (!row) return res.status(404).json({ success: false, error: "That block was already removed." });
    await prisma.blockedSender.delete({ where: { id: row.id } });
    forgetBlocklist();
    await audit(req, "SENDER_UNBLOCKED", "BlockedSender", row.id, { kind: row.kind, value: row.value });
    res.json({ success: true });
  } catch (e) {
    next(e);
  }
});

const reportCategoriesParam = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v]));

const reportQuerySchema = z.object({
  period: z.enum(REPORT_PERIODS).default("month"),
  dateField: z.enum(REPORT_DATE_FIELDS).default("tour"),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  from: day.optional(),
  to: day.optional(),
  categories: reportCategoriesParam,
  status: z.enum(["ALL", "CONFIRMED", "COMPLETED", "PAID_UNSYNCED", "PENDING_PAYMENT", "CANCELLED", "REFUNDED", "EXPIRED"]).default("ALL"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const reportExportQuerySchema = reportQuerySchema.extend({
  format: z.enum(["csv", "xlsx"]).default("xlsx"),
});

router.get("/reports/bookings", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const q = parseOr400(reportQuerySchema, req.query, res);
    if (!q) return;
    const report = await generateBookingReport(q, { paginate: true });
    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: true,
      availableCategories: REPORT_CATEGORIES,
      ...report,
    });
  } catch (e) {
    if (e instanceof ReportValidationError) {
      return res.status(400).json({ success: false, error: e.message });
    }
    next(e);
  }
});

router.get("/reports/bookings/export", requireStaff(MANAGERS), async (req, res, next) => {
  try {
    const q = parseOr400(reportExportQuerySchema, req.query, res);
    if (!q) return;
    const report = await generateBookingReport(q, { paginate: false });
    const filename = buildReportFilename(report, q.format);

    await audit(req, "EXPORT_BOOKING_REPORT", "BookingReport", `${report.range.from}_${report.range.to}`, {
      format: q.format,
      period: report.range.period,
      dateField: report.range.dateField,
      from: report.range.from,
      to: report.range.to,
      categories: report.categories ?? ["ALL"],
      status: q.status,
      totalRows: report.totalRows,
    });

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

    if (q.format === "csv") {
      const csv = reportToCsv(report);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      return res.send(csv);
    }

    const buf = await reportToXlsx(report);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Length", String(buf.byteLength));
    return res.end(buf);
  } catch (e) {
    if (e instanceof ReportValidationError) {
      return res.status(400).json({ success: false, error: e.message });
    }
    next(e);
  }
});

export default router;
