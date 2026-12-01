import crypto from "node:crypto";
import prisma from "@/lib/db/prisma";
import { trackingHub, type VehiclePingEvent } from "@/lib/tracking/tracking.hub";
import {
  computeBearingDegrees,
  computeEtaMinutes,
  deriveTrackingStatus,
  haversineDistanceKm,
  validateCoordinates,
  type TrackingStatusCode,
} from "@/lib/tracking/tracking.math";
import { dateOnly, formatDateOnly, formatTimeOfDay, todayInMountainTime } from "@/lib/utils/time";

export interface VehicleCoordinates {
  latitude: number;
  longitude: number;
  heading: number; // 0 - 360 degrees
  speedKmh: number;
  altitudeMeters?: number;
  accuracyMeters?: number | null;
  updatedAt: string;
}

export interface RouteWaypoint {
  name: string;
  latitude: number;
  longitude: number;
  isPassed: boolean;
  isCurrent: boolean;
  estimatedTime?: string;
}

export interface TrackingTelemetry {
  sessionToken: string;
  bookingReference: string;
  customerName: string;
  tourName: string;
  departureDate: string;
  departureTime: string;
  pickupStopName: string;
  pickupAddress: string;
  pickupInstructions: string;
  pickupTime: string;
  vehicleId?: string;
  runId?: string | null;
  vehicleName: string;
  licensePlate: string;
  driverName: string;
  driverPhoto: string;
  driverPhone?: string;
  status: TrackingStatusCode;
  statusLabel: string;
  statusDescription: string;
  estimatedArrivalMinutes: number;
  vehicleCoordinates: VehicleCoordinates;
  destinationCoordinates: {
    latitude: number;
    longitude: number;
  };
  routeWaypoints: RouteWaypoint[];
  isTrackingActive: boolean;
  isStale?: boolean;
  isSimulated?: boolean;
  lastPingAgeSeconds?: number | null;
}

export interface FleetVehicleSnapshot {
  vehicleId: string;
  name: string;
  type: string;
  capacity: number;
  licensePlate: string;
  trackingDeviceId: string | null;
  vehicleStatus: string;
  latestPosition: {
    latitude: number;
    longitude: number;
    heading: number;
    speedKmh: number;
    accuracyMeters: number | null;
    source: string;
    timestamp: string;
  } | null;
  staleSeconds: number | null;
  isStale: boolean;
  activeRun: {
    id: string;
    name: string;
    date: string;
    departureTime: string | null;
    status: string;
    driverName: string | null;
    driverPhone: string | null;
    trackingToken: string | null;
    totalPassengers: number;
    boardedPassengers: number;
  } | null;
}

export interface PushPingOptions {
  runId?: string | null;
  accuracyMeters?: number | null;
  source?: "DRIVER_WEB" | "DEVICE" | "OPERATIONS_SYNC" | "SIMULATED";
  recordedAt?: Date;
}

export interface ILiveTrackingProvider {
  /** Public: only a live tracking-session token or a booking's unexpired tracking token opens tracking. */
  getTrackingTelemetry(trackingToken: string): Promise<TrackingTelemetry | null>;
  /** Internal: for a booking whose owner the caller has already verified (e.g. concierge email check). */
  getTelemetryForVerifiedBooking(bookingReference: string): Promise<TrackingTelemetry | null>;
  pushGpsPing(vehicleId: string, coords: Omit<VehicleCoordinates, "updatedAt"> & { updatedAt?: string }, opts?: PushPingOptions): Promise<VehiclePingEvent>;
}

const CANMORE_DEPOT = { name: "Vista Chase Canmore Fleet Depot", latitude: 51.0858, longitude: -115.3484 };
const OFFICE_PUBLIC_PHONE = "+1 (825) 734-9456";
const STALE_GPS_THRESHOLD_SECONDS = 120;
const LIVE_POS_WINDOW_MS = 6 * 60 * 60 * 1000;

export async function ensureTrackingSessionForRun(runId: string): Promise<{ token: string; expiresAt: Date }> {
  const existing = await prisma.operationRun.findUnique({
    where: { id: runId },
    select: {
      id: true,
      date: true,
      tourDepartureId: true,
      trackingSession: true,
      bookings: {
        where: { booking: { status: "CONFIRMED" } },
        select: { booking: { select: { id: true, trackingToken: true, trackingTokenExpiresAt: true } } },
      },
    },
  });
  if (!existing) throw new Error("Operation run not found.");

  const now = new Date();
  const expiresAt = new Date(Math.max(now.getTime() + 8 * 60 * 60 * 1000, existing.date.getTime() + 24 * 60 * 60 * 1000));
  const token =
    existing.trackingSession && existing.trackingSession.isActive && existing.trackingSession.expiresAt > now
      ? existing.trackingSession.token
      : crypto.randomBytes(32).toString("hex");

  await prisma.trackingSession.upsert({
    where: { runId },
    create: { runId, token, isActive: true, expiresAt },
    update: { token, isActive: true, expiresAt },
  });

  // Mint unique per-booking tracking tokens individually so bookings never share a token or hit P2002
  for (const row of existing.bookings) {
    const b = row.booking;
    if (!b.trackingToken || !b.trackingTokenExpiresAt || b.trackingTokenExpiresAt <= now) {
      await prisma.booking.update({
        where: { id: b.id },
        data: { trackingToken: crypto.randomBytes(32).toString("hex"), trackingTokenExpiresAt: expiresAt },
      });
    }
  }

  return { token, expiresAt };
}

export class LiveTrackingProvider implements ILiveTrackingProvider {
  async getTrackingTelemetry(trackingToken: string): Promise<TrackingTelemetry | null> {
    if (process.env.FEATURE_TRACKING === "false") return null;
    return this.load(trackingToken);
  }

  async getTelemetryForVerifiedBooking(bookingReference: string): Promise<TrackingTelemetry | null> {
    if (process.env.FEATURE_TRACKING === "false") return null;
    return this.load(null, bookingReference);
  }

  private async load(trackingToken: string | null, verifiedReference?: string): Promise<TrackingTelemetry | null> {
    const now = new Date();
    let booking: any = null;
    let run: any = null;

    // 1. Prefer per-booking tracking tokens or verified booking references (CONFIRMED only)
    if (trackingToken || verifiedReference) {
      booking = await prisma.booking.findFirst({
        where: verifiedReference
          ? { bookingReference: verifiedReference, status: "CONFIRMED" }
          : { trackingToken, status: "CONFIRMED", trackingTokenExpiresAt: { gt: now } },
        include: {
          runBookings: {
            where: { run: { status: { not: "CANCELLED" } } },
            take: 1,
            include: {
              run: {
                include: { vehicle: true, driver: true, trackingSession: true },
              },
            },
          },
          tourDeparture: {
            include: {
              tour: true,
              shuttleRoute: true,
              operationRuns: {
                where: { status: { not: "CANCELLED" } },
                include: { vehicle: true, driver: true, trackingSession: true },
              },
            },
          },
          pickupStop: true,
        },
      });
      if (booking) {
        run = booking.runBookings?.[0]?.run ?? booking.tourDeparture?.operationRuns?.[0] ?? null;
      }
    }

    // 2. Otherwise check internal staff/driver TrackingSession preview token (never leaks guest PII)
    if (!booking && trackingToken) {
      const session = await prisma.trackingSession.findUnique({
        where: { token: trackingToken },
        include: {
          run: {
            include: {
              vehicle: true,
              driver: true,
              tourDeparture: { include: { tour: true, shuttleRoute: true } },
              bookings: {
                where: { booking: { status: "CONFIRMED" } },
                orderBy: { pickupOrder: "asc" },
                take: 1,
                include: {
                  booking: {
                    select: {
                      pickupStop: true,
                      pickupCustomText: true,
                      pickupTime: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (session && session.isActive && session.expiresAt > now && session.run.status !== "CANCELLED") {
        run = session.run;
        const firstStop = run.bookings[0]?.booking;
        booking = {
          bookingReference: "RUN-PREVIEW",
          customerName: "Shuttle Preview",
          isBoarded: run.status === "IN_PROGRESS",
          pickupTime: firstStop?.pickupTime ?? null,
          pickupCustomText: firstStop?.pickupCustomText ?? null,
          pickupStop: firstStop?.pickupStop ?? null,
          tourDeparture: run.tourDeparture,
          trackingToken: null,
        };
      }
    }

    if (!booking) return null;

    const departure = booking.tourDeparture || run?.tourDeparture || {
      date: todayInMountainTime(),
      departureTime: "08:30",
    };
    const tourTitle = departure?.tour?.title || departure?.shuttleRoute?.name || "Canadian Rockies Tour";
    const stop = booking.pickupStop;

    const stopLat = stop?.latitude || 51.1645;
    const stopLng = stop?.longitude || -115.5619;
    const stopName = stop?.name || booking.pickupCustomText || "Fairmont Banff Springs Hotel";
    const stopAddress = stop?.address || "Banff National Park, AB";
    const stopInstructions = stop?.instructions || "Wait in main lobby 5 minutes prior to scheduled departure.";

    const activeRun = run || departure?.operationRuns?.[0];
    const LIVE_RUN_STATUSES = new Set(["READY", "DISPATCHED", "BOARDING", "IN_PROGRESS", "DELAYED"]);
    const runIsLive = Boolean(activeRun?.id && LIVE_RUN_STATUSES.has(activeRun.status));
    const vehicle = activeRun?.vehicle || {
      id: undefined,
      name: "Vista Chase Shuttle",
      licensePlate: "Assigned before departure",
    };
    const driver = activeRun?.driver || {
      publicName: "Your Vista Chase guide",
      name: "Vista Chase Guide",
      photoUrl: null as string | null,
    };

    const cutoff = new Date(Date.now() - LIVE_POS_WINDOW_MS);
    // Strict run isolation: only query live pings for this exact active run
    // while the run is live; never leak unrelated trips on the same vehicle.
    const latestPos =
      vehicle.id && activeRun?.id && runIsLive
        ? await prisma.vehiclePosition.findFirst({
            where: { vehicleId: vehicle.id, runId: activeRun.id, timestamp: { gte: cutoff } },
            orderBy: { timestamp: "desc" },
          })
        : null;

    const simulate = process.env.FEATURE_TRACKING === "true" && runIsLive && !latestPos;
    const hasLiveGps = Boolean(latestPos);

    if (!hasLiveGps && !simulate) {
      // Real tracking enabled without simulation and no GPS ping yet: return pre-departure status cleanly
      const distanceKm = haversineDistanceKm(CANMORE_DEPOT.latitude, CANMORE_DEPOT.longitude, stopLat, stopLng);
      const eta = computeEtaMinutes(distanceKm, 0);
      const derived = deriveTrackingStatus({
        isBoarded: booking.isBoarded,
        runStatus: activeRun?.status,
        distanceKm,
        etaMinutes: eta,
        hasLiveGps: false,
        staleSeconds: null,
        pickupStopName: stopName,
      });
      return this.formatPayload({
        token: trackingToken ?? booking.trackingToken ?? activeRun?.trackingSession?.token ?? "",
        booking,
        departure,
        tourTitle,
        stopName,
        stopAddress,
        stopInstructions,
        stopLat,
        stopLng,
        vehicle,
        runId: activeRun?.id ?? null,
        driver,
        lat: CANMORE_DEPOT.latitude,
        lng: CANMORE_DEPOT.longitude,
        heading: computeBearingDegrees(CANMORE_DEPOT.latitude, CANMORE_DEPOT.longitude, stopLat, stopLng),
        speedKmh: 0,
        accuracyMeters: null,
        updatedAt: new Date().toISOString(),
        etaMinutes: eta,
        statusInfo: derived,
        isSimulated: false,
        isStale: false,
        staleSeconds: null,
      });
    }

    let currentLat: number;
    let currentLng: number;
    let heading: number;
    let speedKmh: number;
    let accuracyMeters: number | null = null;
    let updatedAtIso: string;
    let staleSeconds: number | null = null;

    if (latestPos) {
      currentLat = latestPos.latitude;
      currentLng = latestPos.longitude;
      speedKmh = latestPos.speedKmh ?? 0;
      accuracyMeters = latestPos.accuracyMeters ?? null;
      updatedAtIso = latestPos.timestamp.toISOString();
      staleSeconds = Math.max(0, Math.floor((Date.now() - latestPos.timestamp.getTime()) / 1000));
      heading =
        latestPos.heading && latestPos.heading > 0
          ? Math.round(latestPos.heading)
          : computeBearingDegrees(currentLat, currentLng, stopLat, stopLng);
    } else {
      // Development/staging test simulation when FEATURE_TRACKING="true" and no GPS ping has arrived
      const progress = (Date.now() % 180_000) / 180_000;
      currentLat = CANMORE_DEPOT.latitude + (stopLat - CANMORE_DEPOT.latitude) * progress;
      currentLng = CANMORE_DEPOT.longitude + (stopLng - CANMORE_DEPOT.longitude) * progress;
      speedKmh = 68;
      heading = computeBearingDegrees(currentLat, currentLng, stopLat, stopLng);
      updatedAtIso = new Date().toISOString();
    }

    const distanceKm = haversineDistanceKm(currentLat, currentLng, stopLat, stopLng);
    const remainingMinutes = computeEtaMinutes(distanceKm, speedKmh);
    const derived = deriveTrackingStatus({
      isBoarded: booking.isBoarded,
      runStatus: activeRun?.status,
      distanceKm,
      etaMinutes: remainingMinutes,
      hasLiveGps,
      staleSeconds,
      pickupStopName: stopName,
    });

    return this.formatPayload({
      token: trackingToken ?? booking.trackingToken ?? activeRun?.trackingSession?.token ?? "",
      booking,
      departure,
      tourTitle,
      stopName,
      stopAddress,
      stopInstructions,
      stopLat,
      stopLng,
      vehicle,
      runId: activeRun?.id ?? null,
      driver,
      lat: currentLat,
      lng: currentLng,
      heading,
      speedKmh,
      accuracyMeters,
      updatedAt: updatedAtIso,
      etaMinutes: remainingMinutes,
      statusInfo: derived,
      isSimulated: simulate,
      isStale: staleSeconds != null && staleSeconds > STALE_GPS_THRESHOLD_SECONDS,
      staleSeconds,
    });
  }

  private formatPayload(ctx: {
    token: string;
    booking: any;
    departure: any;
    tourTitle: string;
    stopName: string;
    stopAddress: string;
    stopInstructions: string;
    stopLat: number;
    stopLng: number;
    vehicle: any;
    runId?: string | null;
    driver: any;
    lat: number;
    lng: number;
    heading: number;
    speedKmh: number;
    accuracyMeters: number | null;
    updatedAt: string;
    etaMinutes: number;
    statusInfo: { status: TrackingStatusCode; statusLabel: string; statusDescription: string };
    isSimulated: boolean;
    isStale: boolean;
    staleSeconds: number | null;
  }): TrackingTelemetry {
    const depDate = ctx.departure.date instanceof Date ? formatDateOnly(ctx.departure.date) : String(ctx.departure.date);
    const depTime =
      ctx.departure.departureTime instanceof Date
        ? formatTimeOfDay(ctx.departure.departureTime)
        : String(ctx.departure.departureTime || "08:30");

    const { status } = ctx.statusInfo;
    const waypoints: RouteWaypoint[] = [
      {
        name: "Canmore Fleet Headquarters",
        latitude: CANMORE_DEPOT.latitude,
        longitude: CANMORE_DEPOT.longitude,
        isPassed: status !== "PREPARING",
        isCurrent: status === "PREPARING",
      },
      {
        name: ctx.stopName,
        latitude: ctx.stopLat,
        longitude: ctx.stopLng,
        isPassed: status === "IN_TRANSIT" || status === "COMPLETED",
        isCurrent: status === "ON_THE_WAY" || status === "ARRIVING_SOON" || status === "SHUTTLE_IS_HERE",
      },
      {
        name: "Lake Louise & Moraine Corridor",
        latitude: 51.3271,
        longitude: -116.1822,
        isPassed: status === "COMPLETED",
        isCurrent: status === "IN_TRANSIT",
      },
    ];

    return {
      sessionToken: ctx.token,
      bookingReference: ctx.booking.bookingReference,
      customerName: ctx.booking.customerName,
      tourName: ctx.tourTitle,
      departureDate: depDate,
      departureTime: depTime,
      pickupStopName: ctx.stopName,
      pickupAddress: ctx.stopAddress,
      pickupInstructions: ctx.stopInstructions,
      pickupTime: ctx.booking.pickupTime || depTime,
      vehicleId: ctx.vehicle.id,
      runId: ctx.runId ?? null,
      vehicleName: ctx.vehicle.name,
      licensePlate: ctx.vehicle.licensePlate,
      driverName:
        ctx.driver.publicName ||
        (typeof ctx.driver.name === "string" && ctx.driver.name.trim()
          ? ctx.driver.name.trim().split(/\s+/)[0]
          : "Your Vista Chase guide"),
      driverPhoto: ctx.driver.photoUrl || "/media/brand/horse-emblem-gold.png",
      // Never expose private Driver.phone publicly; route callers via office/dispatch concierge line.
      driverPhone: OFFICE_PUBLIC_PHONE,
      status: ctx.statusInfo.status,
      statusLabel: ctx.statusInfo.statusLabel,
      statusDescription: ctx.statusInfo.statusDescription,
      estimatedArrivalMinutes: ctx.etaMinutes,
      vehicleCoordinates: {
        latitude: Number(ctx.lat.toFixed(5)),
        longitude: Number(ctx.lng.toFixed(5)),
        heading: ctx.heading,
        speedKmh: ctx.speedKmh,
        altitudeMeters: 1450,
        accuracyMeters: ctx.accuracyMeters,
        updatedAt: ctx.updatedAt,
      },
      destinationCoordinates: {
        latitude: ctx.stopLat,
        longitude: ctx.stopLng,
      },
      routeWaypoints: waypoints,
      isTrackingActive: true,
      isStale: ctx.isStale,
      isSimulated: ctx.isSimulated,
      lastPingAgeSeconds: ctx.staleSeconds,
    };
  }

  async pushGpsPing(
    vehicleId: string,
    coords: Omit<VehicleCoordinates, "updatedAt"> & { updatedAt?: string },
    opts: PushPingOptions = {}
  ): Promise<VehiclePingEvent> {
    const clean = validateCoordinates({
      latitude: coords.latitude,
      longitude: coords.longitude,
      heading: coords.heading,
      speedKmh: coords.speedKmh,
      accuracyMeters: opts.accuracyMeters ?? coords.accuracyMeters,
    });
    const source = opts.source ?? "DRIVER_WEB";
    const row = await prisma.vehiclePosition.create({
      data: {
        vehicleId,
        runId: opts.runId ?? null,
        latitude: clean.latitude,
        longitude: clean.longitude,
        heading: clean.heading,
        speedKmh: clean.speedKmh,
        accuracyMeters: clean.accuracyMeters,
        source,
        ...(opts.recordedAt ? { timestamp: opts.recordedAt } : {}),
      },
    });
    const event: VehiclePingEvent = {
      vehicleId,
      runId: row.runId ?? null,
      latitude: row.latitude,
      longitude: row.longitude,
      heading: row.heading,
      speedKmh: row.speedKmh,
      accuracyMeters: row.accuracyMeters ?? null,
      source: row.source,
      timestamp: row.timestamp.toISOString(),
    };
    trackingHub.publishVehicleUpdate(event);
    return event;
  }
}

export async function getFleetSnapshot(dateStr?: string): Promise<FleetVehicleSnapshot[]> {
  const day = dateOnly(dateStr || todayInMountainTime());
  const vehicles = await prisma.vehicle.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    include: {
      positions: { orderBy: { timestamp: "desc" }, take: 1 },
      runs: {
        where: { date: day, status: { not: "CANCELLED" } },
        orderBy: { departureTime: "asc" },
        include: {
          driver: { select: { publicName: true, name: true, phone: true } },
          trackingSession: { select: { token: true, isActive: true, expiresAt: true } },
          bookings: { select: { isBoarded: true, booking: { select: { totalSeats: true, status: true } } } },
        },
      },
    },
  });

  const RUN_PRIORITY: Record<string, number> = {
    IN_PROGRESS: 0,
    BOARDING: 1,
    DISPATCHED: 2,
    DELAYED: 3,
    READY: 4,
    PLANNED: 5,
    COMPLETED: 6,
  };

  const now = Date.now();
  return vehicles.map((v) => {
    const pos = v.positions[0] ?? null;
    const staleSeconds = pos ? Math.max(0, Math.floor((now - pos.timestamp.getTime()) / 1000)) : null;
    const run =
      v.runs.length > 0
        ? [...v.runs].sort((a, b) => (RUN_PRIORITY[a.status] ?? 9) - (RUN_PRIORITY[b.status] ?? 9))[0]
        : null;
    const confirmedBookings = run ? run.bookings.filter((b) => b.booking?.status === "CONFIRMED") : [];
    const totalPassengers = confirmedBookings.reduce((s, b) => s + (b.booking?.totalSeats ?? 0), 0);
    const boardedPassengers = confirmedBookings.reduce((s, b) => s + (b.isBoarded ? (b.booking?.totalSeats ?? 0) : 0), 0);
    const activeToken =
      run?.trackingSession && run.trackingSession.isActive && run.trackingSession.expiresAt > new Date()
        ? run.trackingSession.token
        : null;

    return {
      vehicleId: v.id,
      name: v.name,
      type: v.type,
      capacity: v.capacity,
      licensePlate: v.licensePlate,
      trackingDeviceId: v.trackingDeviceId ?? null,
      vehicleStatus: v.status,
      latestPosition: pos
        ? {
            latitude: pos.latitude,
            longitude: pos.longitude,
            heading: pos.heading,
            speedKmh: pos.speedKmh,
            accuracyMeters: pos.accuracyMeters ?? null,
            source: pos.source,
            timestamp: pos.timestamp.toISOString(),
          }
        : null,
      staleSeconds,
      isStale: staleSeconds == null ? true : staleSeconds > STALE_GPS_THRESHOLD_SECONDS,
      activeRun: run
        ? {
            id: run.id,
            name: run.name,
            date: formatDateOnly(run.date),
            departureTime: run.departureTime ? formatTimeOfDay(run.departureTime) : null,
            status: run.status,
            driverName: run.driver?.publicName || run.driver?.name || null,
            driverPhone: run.driver?.phone || null,
            trackingToken: activeToken,
            totalPassengers,
            boardedPassengers,
          }
        : null,
    };
  });
}

let trackingProviderInstance: ILiveTrackingProvider | null = null;

export function getLiveTrackingProvider(): ILiveTrackingProvider {
  if (!trackingProviderInstance) {
    trackingProviderInstance = new LiveTrackingProvider();
  }
  return trackingProviderInstance;
}
