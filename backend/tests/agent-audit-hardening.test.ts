import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";

process.env.JWT_SECRET ||= "test-jwt-secret-for-unit-tests-only-32chars";
process.env.VOUCHER_SECRET ||= "test-voucher-secret-for-unit-tests-only";

const mockFindFirst = vi.fn();
const mockTransaction = vi.fn();
const mockBookingUpdate = vi.fn();
const mockDepartureUpdate = vi.fn();
const mockRefundPayment = vi.fn();
const mockGetTelemetryForVerifiedBooking = vi.fn();
const mockBokunDetails = vi.fn();

vi.mock("@/lib/db/prisma", () => ({
  default: {
    booking: { findFirst: mockFindFirst, findUnique: mockFindFirst, update: mockBookingUpdate },
    tourDeparture: { update: mockDepartureUpdate },
    $transaction: mockTransaction,
  },
}));

vi.mock("@/lib/payment/payment.provider", () => ({
  getPaymentProvider: () => ({ refundPayment: mockRefundPayment }),
}));

vi.mock("@/lib/tracking/tracking.provider", () => ({
  getLiveTrackingProvider: () => ({
    getTrackingTelemetry: vi.fn(),
    getTelemetryForVerifiedBooking: mockGetTelemetryForVerifiedBooking,
  }),
}));

vi.mock("@/modules/bokun/bokun-concierge", () => ({
  getBokunBookingDetails: mockBokunDetails,
}));

describe("Agent architecture audit security & reliability hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("signs and verifies PNR authorization cookies and rejects forged or expired values", async () => {
    const mod = await import("@/lib/security/signed-links");
    const token = mod.signAuthorizedPnr("VC-2026-98412", 1_800_000_000);
    expect(token).not.toBe("VC-2026-98412");
    expect(mod.verifyAuthorizedPnr(token, 1_799_999_000)).toBe("VC-2026-98412");
    expect(mod.verifyAuthorizedPnr(token, 1_800_000_001)).toBeNull();
    expect(mod.verifyAuthorizedPnr("VC-2026-98412", 1_799_999_000)).toBeNull();
    expect(mod.verifyAuthorizedPnr(token.slice(0, -1) + "X", 1_799_999_000)).toBeNull();
  });

  it("ignores unsigned x-authorized-pnr headers and raw vc_authorized_pnr cookies on /api/agent/tools", async () => {
    const { default: agentRoutes } = await import("@/routes/agent.routes");
    const { signAuthorizedPnr } = await import("@/lib/security/signed-links");
    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use("/api/agent", agentRoutes);

    // Raw header and raw cookie must NOT elevate session to Suite C
    const spoofHeader = await request(app)
      .get("/api/agent/tools")
      .set("x-authorized-pnr", "VC-2026-98412");
    expect(spoofHeader.status).toBe(200);
    expect(spoofHeader.body.authorizedPnr).toBeUndefined();
    expect(spoofHeader.body.tools.some((t: { scope: string }) => t.scope === "SUITE_C")).toBe(false);

    const spoofCookie = await request(app)
      .get("/api/agent/tools")
      .set("Cookie", "vc_authorized_pnr=VC-2026-98412");
    expect(spoofCookie.status).toBe(200);
    expect(spoofCookie.body.authorizedPnr).toBeUndefined();
    expect(spoofCookie.body.tools.some((t: { scope: string }) => t.scope === "SUITE_C")).toBe(false);

    // Valid HMAC-signed cookie DOES unlock Suite C cleanly
    const signed = signAuthorizedPnr("VC-2026-98412");
    const valid = await request(app)
      .get("/api/agent/tools")
      .set("Cookie", `vc_authorized_pnr=${encodeURIComponent(signed)}`);
    expect(valid.status).toBe(200);
    expect(valid.body.authorizedPnr).toBe("VC-2026-98412");
    expect(valid.body.tools.some((t: { scope: string }) => t.scope === "SUITE_C")).toBe(true);
  });

  it("fails closed in process_self_serve_cancellation if refundPayment throws", async () => {
    const { agentToolExecutor } = await import("@/lib/ai/agent.tools.registry");
    mockFindFirst.mockResolvedValue({
      id: "bk_1",
      bookingReference: "VC-2026-98412",
      tourDepartureId: "dep_1",
      totalSeats: 2,
      totalAmount: 39800,
      status: "CONFIRMED",
      tourDeparture: { date: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000), tour: { category: "SHARED" } },
      payments: [{ id: "pay_1", transactionId: "pi_test", amount: 39800 }],
    });
    mockRefundPayment.mockRejectedValue(new Error("Stripe unavailable"));

    const out = await agentToolExecutor.execute(
      "process_self_serve_cancellation",
      { pnr_code: "VC-2026-98412", cancellation_reason: "Plans changed" },
      { role: "GUEST", authorizedPnr: "VC-2026-98412" }
    );

    expect((out.data as { status: string }).status).toBe("REFUND_FAILED");
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockBookingUpdate).not.toHaveBeenCalled();
  });

  it("strips trackingToken from generic getBooking tool payloads", async () => {
    const { getBooking } = await import("@/lib/ai/ai.tools");
    mockBokunDetails.mockResolvedValue({
      bookingReference: "VC-2026-98412",
      confirmationCode: "VC-2026-98412",
      customerName: "Sarah Jenkins",
      customerEmail: "sarah@example.com",
      tourTitle: "Banff & Yoho Discovery",
      departureDate: "2026-07-15",
      departureTime: "08:30",
      pickupLocation: "Banff Springs",
      totalSeats: 2,
      status: "CONFIRMED",
      trackingToken: "secret-64-char-hex-token",
    });

    const booking = await getBooking({ bookingReference: "VC-2026-98412", customerEmail: "sarah@example.com" });
    expect(booking).not.toBeNull();
    expect(booking).not.toHaveProperty("trackingToken");
  });

  it("exposes verified Suite C live vehicle tracking telemetry for authorized bookings", async () => {
    const { agentToolExecutor } = await import("@/lib/ai/agent.tools.registry");
    mockFindFirst.mockResolvedValue({
      id: "bk_1",
      bookingReference: "VC-2026-98412",
      tourDeparture: { tour: { title: "Banff Highlights" } },
    });
    mockGetTelemetryForVerifiedBooking.mockResolvedValue({
      sessionToken: "tok_123",
      bookingReference: "VC-2026-98412",
      status: "ON_THE_WAY",
      statusLabel: "Shuttle On The Way",
      statusDescription: "Approaching Banff Ave",
      estimatedArrivalMinutes: 7,
      pickupStopName: "Moose Hotel",
      vehicleName: "Sprinter #4",
      licensePlate: "7VC-894",
      driverName: "Marc",
      vehicleCoordinates: { latitude: 51.178, longitude: -115.57, heading: 290, speedKmh: 45, updatedAt: new Date().toISOString() },
    });

    const out = await agentToolExecutor.execute(
      "get_live_vehicle_tracking",
      { pnr_code: "VC-2026-98412" },
      { role: "GUEST", authorizedPnr: "VC-2026-98412" }
    );

    expect((out.data as any).status).toBe("ON_THE_WAY");
    expect((out.data as any).estimated_arrival_minutes).toBe(7);
    expect((out.data as any).vehicle_coordinates.latitude).toBe(51.178);
  });

  it("rejects empty/short phone matches in initiate_guest_pnr_verification and fails closed on { success: false } refunds", async () => {
    const { agentToolExecutor } = await import("@/lib/ai/agent.tools.registry");
    mockFindFirst.mockResolvedValue({
      id: "bk_1",
      bookingReference: "VC-2026-98412",
      customerEmail: "sarah@example.com",
      customerPhone: "+1-403-555-0192",
      status: "CONFIRMED",
      tourDepartureId: "dep_1",
      totalSeats: 2,
      totalAmount: 39800,
      tourDeparture: { date: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000), tour: { category: "SHARED" } },
      payments: [{ id: "pay_1", transactionId: "pi_test", amount: 39800 }],
    });

    const badPhone = await agentToolExecutor.execute(
      "initiate_guest_pnr_verification",
      { pnr_code: "VC-2026-98412", email_or_phone: "no-digits-here" },
      { role: "GUEST" }
    );
    expect((badPhone.data as { status: string }).status).toBe("CONTACT_MISMATCH");

    mockRefundPayment.mockResolvedValue({ success: false, refundId: "re_fail" });
    const failedRefund = await agentToolExecutor.execute(
      "process_self_serve_cancellation",
      { pnr_code: "VC-2026-98412", cancellation_reason: "Plans changed" },
      { role: "GUEST", authorizedPnr: "VC-2026-98412" }
    );
    expect((failedRefund.data as { status: string }).status).toBe("REFUND_FAILED");
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});
