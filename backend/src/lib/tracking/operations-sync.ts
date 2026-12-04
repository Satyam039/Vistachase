import crypto from "node:crypto";
import type { Request } from "express";
import { z } from "zod";
import prisma from "@/lib/db/prisma";
import { dateOnly } from "@/lib/utils/time";
import { ensureTrackingSessionForRun, getLiveTrackingProvider } from "@/lib/tracking/tracking.provider";

export const operationsSyncSchema = z.object({
  operationId: z.string().trim().min(2).max(120),
  tourDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tourTime: z.string().regex(/^\d{2}:\d{2}$/),
  tourName: z.string().trim().min(1).max(200),
  vanIndex: z.coerce.number().int().min(1).max(50).default(1),
  status: z.enum(["upcoming", "ongoing", "completed"]),
  guideFirstName: z.string().trim().max(100).optional().nullable(),
  vehicle: z
    .object({
      name: z.string().trim().min(1).max(120),
      plate: z.string().trim().max(64).optional().nullable(),
      seats: z.coerce.number().int().min(1).max(100).optional().nullable(),
    })
    .optional()
    .nullable(),
  bookingReferences: z.array(z.string().trim().min(1).max(120)).max(200).default([]),
  position: z
    .object({
      latitude: z.number().finite().min(-90).max(90),
      longitude: z.number().finite().min(-180).max(180),
      heading: z.number().finite().min(-360).max(720).optional().nullable(),
      speedKmh: z.number().finite().min(0).max(250).optional().nullable(),
      accuracyMeters: z.number().finite().min(0).max(50000).optional().nullable(),
      recordedAt: z.string().optional().nullable(),
    })
    .optional()
    .nullable(),
});

export type OperationsSyncPayload = z.infer<typeof operationsSyncSchema>;

const PAST_REPLAY_WINDOW_SECONDS = 300;
const FUTURE_SKEW_SECONDS = 60;
const SIGNATURE_CACHE_MAX = 5000;
const seenSignatures = new Map<string, number>();

export function resetOperationsSyncReplayCache(): void {
  seenSignatures.clear();
}

export function operationsSyncSecret(): string | null {
  return process.env.OPERATIONS_SYNC_SECRET?.trim() || null;
}

function recordSignatureIfFresh(signature: string, nowSec: number): boolean {
  for (const [k, exp] of seenSignatures) {
    if (exp <= nowSec) seenSignatures.delete(k);
  }
  if (seenSignatures.has(signature)) return false;
  if (seenSignatures.size >= SIGNATURE_CACHE_MAX) {
    const oldest = seenSignatures.keys().next().value;
    if (oldest) seenSignatures.delete(oldest);
  }
  seenSignatures.set(signature, nowSec + PAST_REPLAY_WINDOW_SECONDS + FUTURE_SKEW_SECONDS);
  return true;
}

export function verifyOperationsSyncRequest(req: Request): "ok" | "unconfigured" | "forbidden" {
  const secret = operationsSyncSecret();
  if (!secret) return "unconfigured";

  const tsRaw = req.headers["x-operations-timestamp"];
  const sigRaw = req.headers["x-operations-signature"];
  if (typeof tsRaw !== "string" || typeof sigRaw !== "string") return "forbidden";

  const tsNum = Number(tsRaw);
  if (!Number.isFinite(tsNum)) return "forbidden";
  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec - tsNum > PAST_REPLAY_WINDOW_SECONDS || tsNum - nowSec > FUTURE_SKEW_SECONDS) {
    return "forbidden";
  }

  const rawBody = (req as Request & { rawBody?: string }).rawBody;
  if (typeof rawBody !== "string") return "forbidden";

  const expectedHex = crypto.createHmac("sha256", secret).update(`${tsRaw}.${rawBody}`).digest("hex");
  const expected = `sha256=${expectedHex}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(sigRaw);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return "forbidden";

  return recordSignatureIfFresh(sigRaw, nowSec) ? "ok" : "forbidden";
}

export function expandBookingReferenceCandidates(refs: readonly string[]): string[] {
  const out = new Set<string>();
  for (const raw of refs) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    out.add(trimmed);
    if (trimmed.toLowerCase().startsWith("bokun:")) {
      const parts = trimmed.split(":");
      if (parts[1]?.trim()) out.add(parts[1].trim());
    }
  }
  return [...out];
}

export async function ensureBookingTrackingToken(input: {
  id: string;
  status: string;
  trackingToken: string | null;
  trackingTokenExpiresAt: Date | null;
  tourDate?: Date | null;
}): Promise<string | null> {
  if (input.status !== "CONFIRMED") return null;
  const now = new Date();
  if (input.trackingToken && input.trackingTokenExpiresAt && input.trackingTokenExpiresAt > now) {
    return input.trackingToken;
  }

  const token = crypto.randomBytes(32).toString("hex");
  const tourAnchor = input.tourDate ? input.tourDate.getTime() + 48 * 3600_000 : Date.now() + 7 * 24 * 3600_000;
  const expiresAt = new Date(Math.max(tourAnchor, Date.now() + 24 * 3600_000));

  await prisma.booking.update({
    where: { id: input.id },
    data: { trackingToken: token, trackingTokenExpiresAt: expiresAt },
  });
  return token;
}

function stableSyncId(prefix: string, rawKey: string): string {
  const hash = crypto.createHash("sha256").update(rawKey).digest("hex").slice(0, 24);
  return `${prefix}_${hash}`;
}

function mapOperationStatus(status: OperationsSyncPayload["status"]): "DISPATCHED" | "IN_PROGRESS" | "COMPLETED" {
  if (status === "ongoing") return "IN_PROGRESS";
  if (status === "completed") return "COMPLETED";
  return "DISPATCHED";
}

async function resolveSyncedVehicle(vehicleInput: NonNullable<OperationsSyncPayload["vehicle"]>) {
  const plate = vehicleInput.plate?.trim() || null;
  const existing = plate
    ? await prisma.vehicle.findFirst({
        where: { isActive: true, licensePlate: { equals: plate, mode: "insensitive" } },
      })
    : await prisma.vehicle.findFirst({
        where: { isActive: true, name: { equals: vehicleInput.name, mode: "insensitive" } },
      });
  if (existing) {
    return existing;
  }

  const key = plate ? plate.toLowerCase() : vehicleInput.name.toLowerCase();
  const shortCode = crypto.createHash("sha256").update(key).digest("hex").slice(0, 8).toUpperCase();
  const id = stableSyncId("syncveh", key);
  const resolvedPlate = plate || `MORNBY-${shortCode}`;
  const deviceId = `MORNBY-${shortCode}`;
  const type = (vehicleInput.seats ?? 14) <= 7 ? "SUV_6" : (vehicleInput.seats ?? 14) >= 18 ? "COACH_24" : "VAN_14";

  try {
    return await prisma.vehicle.upsert({
      where: { id },
      create: {
        id,
        name: vehicleInput.name,
        type,
        capacity: vehicleInput.seats ?? 14,
        licensePlate: resolvedPlate,
        trackingDeviceId: deviceId,
        status: "IN_SERVICE",
        isActive: true,
      },
      update: {
        name: vehicleInput.name,
        capacity: vehicleInput.seats ?? 14,
        status: "IN_SERVICE",
      },
    });
  } catch (err: any) {
    if (err?.code === "P2002") {
      const raced = await prisma.vehicle.findFirst({
        where: {
          OR: [
            { id },
            { licensePlate: { equals: resolvedPlate, mode: "insensitive" } },
            { trackingDeviceId: deviceId },
          ],
        },
      });
      if (raced) return raced;
    }
    throw err;
  }
}

async function resolveUnambiguousDriver(guideFirstName: string | null | undefined) {
  const cleaned = guideFirstName?.trim();
  if (!cleaned) return null;
  const candidates = await prisma.driver.findMany({
    where: {
      isActive: true,
      OR: [
        { publicName: { equals: cleaned, mode: "insensitive" } },
        { name: { startsWith: `${cleaned} `, mode: "insensitive" } },
      ],
    },
    orderBy: { id: "asc" },
    take: 2,
    select: { id: true },
  });
  return candidates.length === 1 ? candidates[0] : null;
}

export async function syncOperationsTrackingUpdate(payload: OperationsSyncPayload) {
  const candidates = expandBookingReferenceCandidates(payload.bookingReferences);
  const bookings =
    candidates.length > 0
      ? await prisma.booking.findMany({
          where: {
            status: "CONFIRMED",
            OR: [{ bookingReference: { in: candidates } }, { bokunBookingId: { in: candidates } }],
          },
          select: {
            id: true,
            bookingReference: true,
            tourDepartureId: true,
            status: true,
            trackingToken: true,
            trackingTokenExpiresAt: true,
            tourDeparture: { select: { date: true } },
          },
        })
      : [];

  for (const b of bookings) {
    await ensureBookingTrackingToken({
      id: b.id,
      status: b.status,
      trackingToken: b.trackingToken,
      trackingTokenExpiresAt: b.trackingTokenExpiresAt,
      tourDate: b.tourDeparture?.date,
    });
  }

  const vehicle = payload.vehicle ? await resolveSyncedVehicle(payload.vehicle) : null;
  const driver = await resolveUnambiguousDriver(payload.guideFirstName);

  const runIdCandidate = stableSyncId("syncrun", payload.operationId);
  const existingRun = await prisma.operationRun.findUnique({
    where: { id: runIdCandidate },
    select: { id: true, tourDepartureId: true, status: true },
  });

  const tourDepartureId = existingRun?.tourDepartureId ?? bookings[0]?.tourDepartureId ?? null;
  let runId: string | null = existingRun?.id ?? null;

  if (tourDepartureId) {
    const runStatus = mapOperationStatus(payload.status);
    const departureTime = new Date(`1970-01-01T${payload.tourTime}:00.000Z`);
    const run = await prisma.operationRun.upsert({
      where: { id: runIdCandidate },
      create: {
        id: runIdCandidate,
        name: `${payload.tourName} · Van ${payload.vanIndex}`,
        date: dateOnly(payload.tourDate),
        departureTime,
        tourDepartureId,
        vehicleId: vehicle?.id ?? null,
        driverId: driver?.id ?? null,
        status: runStatus,
        notes: `Synced from operations (${payload.operationId})`,
      },
      update: {
        vehicleId: vehicle?.id ?? null,
        driverId: driver?.id ?? null,
        status: runStatus,
      },
    });
    runId = run.id;

    // Reconcile run manifest cleanly when bookings are reassigned or removed
    await prisma.runBooking.deleteMany({
      where: {
        runId: run.id,
        ...(bookings.length > 0 ? { bookingId: { notIn: bookings.map((b) => b.id) } } : {}),
      },
    });
    for (let i = 0; i < bookings.length; i += 1) {
      await prisma.runBooking.upsert({
        where: { runId_bookingId: { runId: run.id, bookingId: bookings[i].id } },
        create: { runId: run.id, bookingId: bookings[i].id, pickupOrder: i + 1 },
        update: { pickupOrder: i + 1 },
      });
    }

    if (runStatus === "COMPLETED") {
      await prisma.trackingSession.updateMany({
        where: { runId: run.id, isActive: true },
        data: { isActive: false, expiresAt: new Date() },
      });
    } else if (runStatus === "DISPATCHED" || runStatus === "IN_PROGRESS") {
      await ensureTrackingSessionForRun(run.id);
    }
  }

  let position = null;
  if (vehicle && payload.position) {
    const parsedRecorded = payload.position.recordedAt ? new Date(payload.position.recordedAt) : null;
    const recordedAt =
      parsedRecorded && Number.isFinite(parsedRecorded.getTime()) ? parsedRecorded : new Date();

    const latestExisting = await prisma.vehiclePosition.findFirst({
      where: {
        vehicleId: vehicle.id,
        ...(runId ? { runId } : {}),
      },
      orderBy: { timestamp: "desc" },
      select: { timestamp: true },
    });

    if (!latestExisting || recordedAt.getTime() >= latestExisting.timestamp.getTime()) {
      position = await getLiveTrackingProvider().pushGpsPing(
        vehicle.id,
        {
          latitude: payload.position.latitude,
          longitude: payload.position.longitude,
          heading: payload.position.heading ?? 0,
          speedKmh: payload.position.speedKmh ?? 0,
          accuracyMeters: payload.position.accuracyMeters ?? null,
        },
        {
          runId,
          accuracyMeters: payload.position.accuracyMeters ?? null,
          source: "OPERATIONS_SYNC",
          recordedAt,
        }
      );
    }
  }

  return {
    runId,
    vehicleId: vehicle?.id ?? null,
    matchedBookings: bookings.length,
    position,
  };
}
