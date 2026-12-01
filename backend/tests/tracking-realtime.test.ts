import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";

process.env.JWT_SECRET ||= "test-jwt-secret-for-unit-tests-only-32chars";
process.env.VOUCHER_SECRET ||= "test-voucher-secret-for-unit-tests-only";
process.env.TELEMATICS_WEBHOOK_SECRET = "test-telematics-secret-xyz";

const mockUserFindUnique = vi.fn();
const mockDriverFindFirst = vi.fn();
const mockOperationRunFindUnique = vi.fn();
const mockOperationRunFindMany = vi.fn();
const mockOperationRunUpdate = vi.fn();
const mockTrackingSessionUpsert = vi.fn();
const mockVehicleFindUnique = vi.fn();
const mockVehicleFindMany = vi.fn();
const mockVehiclePositionCreate = vi.fn();
const mockVehiclePositionFindFirst = vi.fn();
const mockBookingFindMany = vi.fn();
const mockBookingUpdate = vi.fn();
const mockBookingUpdateMany = vi.fn();
const mockRunBookingFindFirst = vi.fn();
const mockToggleRunPassengerBoarding = vi.fn();

vi.mock("@/modules/operations/operations.repository", () => ({
  toggleRunPassengerBoarding: mockToggleRunPassengerBoarding,
}));

vi.mock("@/lib/db/prisma", () => ({
  default: {
    user: { findUnique: mockUserFindUnique },
    driver: { findFirst: mockDriverFindFirst },
    operationRun: {
      findUnique: mockOperationRunFindUnique,
      findMany: mockOperationRunFindMany,
      update: mockOperationRunUpdate,
    },
    trackingSession: { upsert: mockTrackingSessionUpsert, findUnique: vi.fn() },
    vehicle: { findUnique: mockVehicleFindUnique, findMany: mockVehicleFindMany },
    vehiclePosition: { create: mockVehiclePositionCreate, findFirst: mockVehiclePositionFindFirst },
    booking: { findMany: mockBookingFindMany, update: mockBookingUpdate, updateMany: mockBookingUpdateMany, findFirst: vi.fn() },
    runBooking: { findFirst: mockRunBookingFindFirst },
  },
}));

describe("Real-time vehicle tracking math, RBAC, driver ingest & telematics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("computes Haversine distance, bearing, ETA, and status transitions from real coordinates", async () => {
    const math = await import("@/lib/tracking/tracking.math");
    // Canmore Fleet Depot -> Banff Springs Hotel (~16.4 km)
    const dist = math.haversineDistanceKm(51.0858, -115.3484, 51.1645, -115.5619);
    expect(dist).toBeGreaterThan(15);
    expect(dist).toBeLessThan(20);

    const etaMoving = math.computeEtaMinutes(16, 64);
    expect(etaMoving).toBe(15);

    const etaStopped = math.computeEtaMinutes(9, 0);
    expect(etaStopped).toBeGreaterThanOrEqual(8);

    const bearing = math.computeBearingDegrees(51.0858, -115.3484, 51.1645, -115.5619);
    expect(bearing).toBeGreaterThan(280);
    expect(bearing).toBeLessThan(330);

    expect(
      math.deriveTrackingStatus({
        isBoarded: false,
        runStatus: "DISPATCHED",
        distanceKm: 0.15,
        etaMinutes: 1,
        hasLiveGps: true,
        staleSeconds: 5,
        pickupStopName: "Banff Springs",
      }).status
    ).toBe("SHUTTLE_IS_HERE");

    expect(
      math.deriveTrackingStatus({
        isBoarded: false,
        runStatus: "IN_PROGRESS",
        distanceKm: 2.5,
        etaMinutes: 4,
        hasLiveGps: true,
        staleSeconds: 10,
        pickupStopName: "Banff Springs",
      }).status
    ).toBe("ARRIVING_SOON");

    expect(
      math.deriveTrackingStatus({
        isBoarded: true,
        runStatus: "IN_PROGRESS",
        distanceKm: 10,
        etaMinutes: 12,
        hasLiveGps: true,
        staleSeconds: 10,
        pickupStopName: "Banff Springs",
      }).status
    ).toBe("IN_TRANSIT");

    expect(() => math.validateCoordinates({ latitude: 95, longitude: -115 })).toThrow();
    expect(() => math.validateCoordinates({ latitude: 51.1, longitude: -190 })).toThrow();
    expect(math.validateCoordinates({ latitude: 51.1, longitude: -115.5, heading: -10, speedKmh: 50 })).toEqual({
      latitude: 51.1,
      longitude: -115.5,
      heading: 350,
      speedKmh: 50,
      accuracyMeters: null,
    });
  });

  it("authenticates hardware telematics pings and enforces admin RBAC on /api/track/admin/fleet", async () => {
    const { signToken } = await import("@/lib/auth/auth");
    const { default: trackingRoutes } = await import("@/routes/tracking.routes");

    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.use("/api/track", trackingRoutes);

    // Wrong telematics secret fails closed
    const badSecret = await request(app)
      .post("/api/track/telematics/ping")
      .set("x-telematics-secret", "wrong-secret")
      .send({ trackingDeviceId: "GPS-VC-004", latitude: 51.15, longitude: -115.5 });
    expect(badSecret.status).toBe(403);

    // Valid telematics secret persists DEVICE ping
    mockVehicleFindUnique.mockResolvedValue({ id: "veh_4", name: "Sprinter #4", trackingDeviceId: "GPS-VC-004", isActive: true });
    mockOperationRunFindMany.mockResolvedValue([]);
    mockVehiclePositionCreate.mockResolvedValue({
      id: "pos_dev_1",
      vehicleId: "veh_4",
      runId: null,
      latitude: 51.15,
      longitude: -115.5,
      heading: 270,
      speedKmh: 82,
      accuracyMeters: null,
      source: "DEVICE",
      timestamp: new Date(),
    });

    const goodPing = await request(app)
      .post("/api/track/telematics/ping")
      .set("x-telematics-secret", "test-telematics-secret-xyz")
      .send({ trackingDeviceId: "GPS-VC-004", latitude: 51.15, longitude: -115.5, heading: 270, speedKmh: 82 });
    expect(goodPing.status).toBe(200);
    expect(mockVehiclePositionCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ vehicleId: "veh_4", source: "DEVICE" }),
      })
    );

    // Customer refused on admin fleet feed; DISPATCHER allowed
    const customerToken = signToken({ userId: "u_cust_1", email: "guest@example.com", role: "CUSTOMER", name: "Guest" });
    mockUserFindUnique.mockResolvedValue({
      id: "u_cust_1",
      email: "guest@example.com",
      name: "Guest",
      role: "CUSTOMER",
      emailVerified: true,
      sessionsValidAfter: null,
    });
    const custAdmin = await request(app).get("/api/track/admin/fleet").set("Cookie", `vc_token=${customerToken}`);
    expect(custAdmin.status).toBe(403);

    const dispatchToken = signToken({ userId: "u_disp_1", email: "dispatch@vistachase.com", role: "DISPATCHER", name: "Dispatch" });
    mockUserFindUnique.mockResolvedValue({
      id: "u_disp_1",
      email: "dispatch@vistachase.com",
      name: "Dispatch",
      role: "DISPATCHER",
      emailVerified: true,
      sessionsValidAfter: null,
    });
    mockVehicleFindMany.mockResolvedValue([
      {
        id: "veh_4",
        name: "Sprinter #4",
        type: "VAN_14",
        capacity: 14,
        licensePlate: "ALBERTA • 7VC-894",
        trackingDeviceId: "GPS-VC-004",
        status: "IN_SERVICE",
        positions: [
          {
            id: "pos_dev_1",
            latitude: 51.15,
            longitude: -115.5,
            heading: 270,
            speedKmh: 82,
            accuracyMeters: null,
            source: "DEVICE",
            timestamp: new Date(),
          },
        ],
        runs: [],
      },
    ]);

    const adminOk = await request(app).get("/api/track/admin/fleet").set("Cookie", `vc_token=${dispatchToken}`);
    expect(adminOk.status).toBe(200);
    expect(adminOk.body.vehicles).toHaveLength(1);
    expect(adminOk.body.vehicles[0].latestPosition.latitude).toBe(51.15);
  });

  it("mints distinct per-booking tracking tokens when ensureTrackingSessionForRun initializes multi-booking runs", async () => {
    const { ensureTrackingSessionForRun } = await import("@/lib/tracking/tracking.provider");
    // Verify multi-booking ensureTrackingSessionForRun mints DISTINCT per-booking tokens
    mockOperationRunFindUnique.mockResolvedValue({
      id: "run_multi",
      date: new Date("2026-12-01T00:00:00.000Z"),
      tourDepartureId: "dep_1",
      trackingSession: null,
      bookings: [
        { booking: { id: "bk_a", trackingToken: null, trackingTokenExpiresAt: null } },
        { booking: { id: "bk_b", trackingToken: null, trackingTokenExpiresAt: null } },
      ],
    });
    mockTrackingSessionUpsert.mockResolvedValue({});
    mockBookingUpdate.mockResolvedValue({});
    await ensureTrackingSessionForRun("run_multi");
    expect(mockBookingUpdate).toHaveBeenCalledTimes(2);
    const tokA = mockBookingUpdate.mock.calls[0][0].data.trackingToken;
    const tokB = mockBookingUpdate.mock.calls[1][0].data.trackingToken;
    expect(tokA).toMatch(/^[0-9a-f]{64}$/);
    expect(tokB).toMatch(/^[0-9a-f]{64}$/);
    expect(tokA).not.toBe(tokB);
  });
});
