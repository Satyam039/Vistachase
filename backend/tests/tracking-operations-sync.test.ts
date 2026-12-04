import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";

process.env.JWT_SECRET ||= "test-jwt-secret-for-unit-tests-only-32chars";
process.env.VOUCHER_SECRET ||= "test-voucher-secret-for-unit-tests-only";
process.env.OPERATIONS_SYNC_SECRET = "test-ops-sync-secret-123456";

const mockBookingFindMany = vi.fn();
const mockBookingFindUnique = vi.fn();
const mockBookingUpdate = vi.fn();
const mockBookingUpdateMany = vi.fn();
const mockVehicleFindFirst = vi.fn();
const mockVehicleFindUnique = vi.fn();
const mockVehicleUpsert = vi.fn();
const mockVehicleCreate = vi.fn();
const mockVehicleUpdate = vi.fn();
const mockDriverFindFirst = vi.fn();
const mockDriverFindMany = vi.fn();
const mockOperationRunUpsert = vi.fn();
const mockOperationRunFindUnique = vi.fn();
const mockRunBookingUpsert = vi.fn();
const mockRunBookingDeleteMany = vi.fn();
const mockTrackingSessionUpsert = vi.fn();
const mockTrackingSessionUpdateMany = vi.fn();
const mockVehiclePositionCreate = vi.fn();
const mockVehiclePositionFindFirst = vi.fn();
const mockSendEmail = vi.fn();
const mockGetBookingByReference = vi.fn();

vi.mock("@/lib/db/prisma", () => ({
  default: {
    booking: {
      findMany: mockBookingFindMany,
      findUnique: mockBookingFindUnique,
      findFirst: vi.fn(),
      update: mockBookingUpdate,
      updateMany: mockBookingUpdateMany,
    },
    vehicle: {
      findFirst: mockVehicleFindFirst,
      findUnique: mockVehicleFindUnique,
      upsert: mockVehicleUpsert,
      create: mockVehicleCreate,
      update: mockVehicleUpdate,
    },
    driver: { findFirst: mockDriverFindFirst, findMany: mockDriverFindMany },
    operationRun: {
      upsert: mockOperationRunUpsert,
      findUnique: mockOperationRunFindUnique,
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
    },
    runBooking: { upsert: mockRunBookingUpsert, deleteMany: mockRunBookingDeleteMany },
    trackingSession: {
      upsert: mockTrackingSessionUpsert,
      findUnique: vi.fn(),
      updateMany: mockTrackingSessionUpdateMany,
    },
    vehiclePosition: { create: mockVehiclePositionCreate, findFirst: mockVehiclePositionFindFirst },
    bookingFlag: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    $transaction: vi.fn(async (cb: any) => cb({
      booking: { update: mockBookingUpdate, updateMany: mockBookingUpdateMany },
    })),
  },
}));

vi.mock("@/lib/email/email.provider", () => ({
  getEmailProvider: () => ({ sendEmail: mockSendEmail }),
}));

vi.mock("@/modules/bookings/booking.repository", () => ({
  getBookingByReference: mockGetBookingByReference,
  paymentState: () => "PAID",
  balanceDueLabel: () => "December 1, 2026",
  cancelBooking: vi.fn(),
  createBooking: vi.fn(),
}));

vi.mock("@/modules/bookings/trip", () => ({
  tripBookings: vi.fn(),
  tripOf: vi.fn(() => null),
  tripSummary: vi.fn(),
}));

vi.mock("@/modules/bookings/voucher-pdf", () => ({
  itineraryPdf: vi.fn(async () => new Uint8Array([37, 80, 68, 70])),
  voucherPdf: vi.fn(async () => new Uint8Array([37, 80, 68, 70])),
}));

vi.mock("@/modules/bookings/staff-booking-notice", () => ({
  sendStaffBookingNotice: vi.fn(async () => {}),
}));

function signSyncPayload(payload: object, secret: string, timestampSec: number): string {
  const raw = JSON.stringify(payload);
  const sig = crypto.createHmac("sha256", secret).update(`${timestampSec}.${raw}`).digest("hex");
  return `sha256=${sig}`;
}

async function buildSyncApp() {
  const { default: trackingRoutes } = await import("@/routes/tracking.routes");
  const app = express();
  app.use(
    express.json({
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString("utf8");
      },
    })
  );
  app.use("/api/track", trackingRoutes);
  return app;
}

describe("Mornby Operations sync & persistent booking tracking links", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    process.env.OPERATIONS_SYNC_SECRET = "test-ops-sync-secret-123456";
    const { resetOperationsSyncReplayCache } = await import("@/lib/tracking/operations-sync");
    resetOperationsSyncReplayCache();
  });

  it("rejects missing, forged, replayed, or expired HMAC signatures on POST /api/track/operations/sync", async () => {
    const app = await buildSyncApp();

    const payload = {
      operationId: "mornby:group:42",
      tourDate: "2026-12-01",
      tourTime: "08:00",
      tourName: "Banff Highlights",
      vanIndex: 1,
      status: "ongoing",
      guideFirstName: "Marc",
      vehicle: { name: "Sprinter #4", plate: "7VC-894", seats: 14 },
      bookingReferences: ["VC-2026-98412"],
      position: { latitude: 51.1645, longitude: -115.5619, heading: 270, speedKmh: 62, accuracyMeters: 10 },
    };

    const nowSec = Math.floor(Date.now() / 1000);
    const badSig = await request(app)
      .post("/api/track/operations/sync")
      .set("x-operations-timestamp", String(nowSec))
      .set("x-operations-signature", "sha256=deadbeef")
      .send(payload);
    expect(badSig.status).toBe(403);

    const expiredSec = nowSec - 600;
    const expiredReq = await request(app)
      .post("/api/track/operations/sync")
      .set("x-operations-timestamp", String(expiredSec))
      .set("x-operations-signature", signSyncPayload(payload, process.env.OPERATIONS_SYNC_SECRET!, expiredSec))
      .send(payload);
    expect(expiredReq.status).toBe(403);

    const futureSec = nowSec + 120;
    const futureReq = await request(app)
      .post("/api/track/operations/sync")
      .set("x-operations-timestamp", String(futureSec))
      .set("x-operations-signature", signSyncPayload(payload, process.env.OPERATIONS_SYNC_SECRET!, futureSec))
      .send(payload);
    expect(futureReq.status).toBe(403);

    delete process.env.OPERATIONS_SYNC_SECRET;
    process.env.TELEMATICS_WEBHOOK_SECRET = "must-not-fallback-to-telematics";
    const unconfigured = await request(app)
      .post("/api/track/operations/sync")
      .set("x-operations-timestamp", String(nowSec))
      .set("x-operations-signature", signSyncPayload(payload, "must-not-fallback-to-telematics", nowSec))
      .send(payload);
    expect(unconfigured.status).toBe(503);
  });

  it("syncs matched Bokun & Vistachase bookings, mints missing tracking tokens, broadcasts SSE ping, and blocks replay", async () => {
    const { trackingHub } = await import("@/lib/tracking/tracking.hub");
    const app = await buildSyncApp();

    const payload = {
      operationId: "mornby:group:42",
      tourDate: "2026-12-01",
      tourTime: "08:00",
      tourName: "Banff Highlights",
      vanIndex: 1,
      status: "ongoing",
      guideFirstName: "Marc",
      vehicle: { name: "Sprinter #4", plate: "ALBERTA • 7VC-894", seats: 14 },
      bookingReferences: ["VC-2026-98412", "bokun:BKN-7788:991"],
      position: { latitude: 51.1645, longitude: -115.5619, heading: 270, speedKmh: 62, accuracyMeters: 10 },
    };

    mockBookingFindMany.mockResolvedValue([
      {
        id: "bk_1",
        bookingReference: "VC-2026-98412",
        tourDepartureId: "dep_1",
        status: "CONFIRMED",
        trackingToken: null,
        trackingTokenExpiresAt: null,
        tourDeparture: { date: new Date("2026-12-01T00:00:00.000Z") },
      },
      {
        id: "bk_2",
        bookingReference: "VC-2026-98499",
        bokunBookingId: "BKN-7788",
        tourDepartureId: "dep_1",
        status: "CONFIRMED",
        trackingToken: "f".repeat(64),
        trackingTokenExpiresAt: new Date(Date.now() + 86400_000),
        tourDeparture: { date: new Date("2026-12-01T00:00:00.000Z") },
      },
    ]);
    mockVehicleFindFirst.mockResolvedValue({
      id: "veh_4",
      name: "Sprinter #4",
      licensePlate: "ALBERTA • 7VC-894",
      isActive: true,
    });
    mockDriverFindMany.mockResolvedValue([{ id: "drv_1" }]);
    mockOperationRunUpsert.mockResolvedValue({ id: "sync_run_42", status: "IN_PROGRESS", vehicleId: "veh_4" });
    mockRunBookingDeleteMany.mockResolvedValue({ count: 0 });
    mockRunBookingUpsert.mockResolvedValue({});
    mockBookingUpdate.mockResolvedValue({});
    mockTrackingSessionUpsert.mockResolvedValue({});
    mockTrackingSessionUpdateMany.mockResolvedValue({ count: 0 });
    mockOperationRunFindUnique.mockResolvedValue({
      id: "sync_run_42",
      date: new Date("2026-12-01T00:00:00.000Z"),
      trackingSession: null,
      bookings: [],
    });
    mockVehiclePositionFindFirst.mockResolvedValue(null);
    mockVehiclePositionCreate.mockResolvedValue({
      id: "pos_sync_1",
      vehicleId: "veh_4",
      runId: "sync_run_42",
      latitude: 51.1645,
      longitude: -115.5619,
      heading: 270,
      speedKmh: 62,
      accuracyMeters: 10,
      source: "OPERATIONS_SYNC",
      timestamp: new Date("2026-12-01T12:00:00.000Z"),
    });

    const events: unknown[] = [];
    const unsub = trackingHub.subscribeVehicle("veh_4", (ev) => events.push(ev));

    const nowSec = Math.floor(Date.now() / 1000);
    const sig = signSyncPayload(payload, process.env.OPERATIONS_SYNC_SECRET!, nowSec);
    const res = await request(app)
      .post("/api/track/operations/sync")
      .set("x-operations-timestamp", String(nowSec))
      .set("x-operations-signature", sig)
      .send(payload);
    unsub();

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.matchedBookings).toBe(2);
    expect(mockRunBookingDeleteMany).toHaveBeenCalledTimes(1);
    expect(mockBookingFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "CONFIRMED",
          OR: [
            { bookingReference: { in: expect.arrayContaining(["VC-2026-98412", "BKN-7788"]) } },
            { bokunBookingId: { in: expect.arrayContaining(["VC-2026-98412", "BKN-7788"]) } },
          ],
        }),
      })
    );
    expect(mockBookingUpdate).toHaveBeenCalledTimes(1);
    expect(mockBookingUpdate.mock.calls[0][0].data.trackingToken).toMatch(/^[0-9a-f]{64}$/);
    expect(mockVehiclePositionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ vehicleId: "veh_4", runId: "sync_run_42", source: "OPERATIONS_SYNC" }),
      })
    );
    expect(events).toHaveLength(1);

    // Exact replay within the valid window is rejected
    const replay = await request(app)
      .post("/api/track/operations/sync")
      .set("x-operations-timestamp", String(nowSec))
      .set("x-operations-signature", sig)
      .send(payload);
    expect(replay.status).toBe(403);

    // Completed sync deactivates active tracking sessions for the run
    const completedPayload = { ...payload, status: "completed", position: null };
    const completedRes = await request(app)
      .post("/api/track/operations/sync")
      .set("x-operations-timestamp", String(nowSec + 1))
      .set("x-operations-signature", signSyncPayload(completedPayload, process.env.OPERATIONS_SYNC_SECRET!, nowSec + 1))
      .send(completedPayload);
    expect(completedRes.status).toBe(200);
    expect(mockTrackingSessionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ runId: "sync_run_42", isActive: true }),
        data: expect.objectContaining({ isActive: false }),
      })
    );
  });

  it("exposes trackingToken on signed GET /api/bookings voucher reads and confirmation emails", async () => {
    const { signBookingLink } = await import("@/lib/security/signed-links");
    const { default: bookingsRoutes } = await import("@/routes/bookings.routes");
    const { tripBookings } = await import("@/modules/bookings/trip");
    const { sendConfirmationEmail } = await import("@/modules/bookings/confirmation-email");

    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use("/api/bookings", bookingsRoutes);

    const tokenHex = "a".repeat(64);
    const baseBooking = {
      id: "bk_v1",
      bookingReference: "VC-2026-98412",
      status: "CONFIRMED",
      customerName: "Sarah Jenkins",
      customerEmail: "sarah@example.com",
      customerPhone: "+1-403-555-0192",
      adultsCount: 2,
      childrenCount: 0,
      infantsCount: 0,
      totalSeats: 2,
      pickupTime: "08:15",
      pickupCustomText: null,
      specialRequests: null,
      voucherCode: "VC-VOUCHER",
      qrCodeUrl: null,
      subtotal: 20000,
      addOnsTotal: 0,
      totalAmount: 20000,
      currency: "CAD",
      paymentPlan: "FULL",
      balanceDueAt: null,
      balancePaidAt: null,
      priceSnapshot: null,
      trackingToken: tokenHex,
      trackingTokenExpiresAt: new Date(Date.now() + 86400_000),
      payments: [{ status: "SUCCEEDED", amount: 20000, currency: "CAD" }],
      items: [],
      tourDeparture: {
        date: new Date("2026-12-05T00:00:00.000Z"),
        departureTime: new Date("1970-01-01T08:30:00.000Z"),
        returnTime: new Date("1970-01-01T17:00:00.000Z"),
        tour: { title: "Banff Highlights", slug: "banff-highlights-tour", featuredImage: null, category: "SHARED" },
        shuttleRoute: null,
      },
      pickupStop: { name: "Fairmont Banff Springs", town: "Banff", address: "405 Spray Ave", instructions: "Main entrance", latitude: 51.1645, longitude: -115.5619 },
      createdAt: new Date(),
    };
    mockGetBookingByReference.mockResolvedValue(baseBooking);

    // Reference alone stays 404
    const noToken = await request(app).get("/api/bookings?ref=VC-2026-98412");
    expect(noToken.status).toBe(404);

    // Signed voucher token exposes active trackingToken
    const sig = signBookingLink("VC-2026-98412", "voucher");
    const withToken = await request(app).get(`/api/bookings?ref=VC-2026-98412&t=${sig}`);
    expect(withToken.status).toBe(200);
    expect(withToken.body.booking.trackingToken).toBe(tokenHex);

    // Cancelled booking omits trackingToken even with signed link
    mockGetBookingByReference.mockResolvedValue({ ...baseBooking, status: "CANCELLED", trackingToken: null });
    const cancelledRes = await request(app).get(`/api/bookings?ref=VC-2026-98412&t=${sig}`);
    expect(cancelledRes.status).toBe(200);
    expect(cancelledRes.body.booking).not.toHaveProperty("trackingToken");

    // Confirmation email embeds /track/<token>
    vi.mocked(tripBookings).mockResolvedValue([baseBooking] as any);
    mockBookingUpdateMany.mockResolvedValue({ count: 1 });
    mockSendEmail.mockResolvedValue({ success: true, messageId: "msg_1" });
    const emailRes = await sendConfirmationEmail("VC-2026-98412");
    expect(emailRes).toBe("sent");
    expect(mockSendEmail).toHaveBeenCalled();
    const emailArg = mockSendEmail.mock.calls[0][0];
    expect(emailArg.html).toContain(`/track/${tokenHex}`);
    expect(emailArg.text).toContain(`/track/${tokenHex}`);
  });
});
