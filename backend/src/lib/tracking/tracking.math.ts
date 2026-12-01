// Pure geographic & telemetry helpers for live shuttle tracking (zero DB dependencies).

export type TrackingStatusCode =
  | "PREPARING"
  | "ON_THE_WAY"
  | "ARRIVING_SOON"
  | "SHUTTLE_IS_HERE"
  | "IN_TRANSIT"
  | "COMPLETED";

export interface RawCoordinateInput {
  latitude: number;
  longitude: number;
  heading?: number | null;
  speedKmh?: number | null;
  accuracyMeters?: number | null;
}

export interface ValidatedCoordinates {
  latitude: number;
  longitude: number;
  heading: number;
  speedKmh: number;
  accuracyMeters: number | null;
}

const EARTH_RADIUS_KM = 6371;
const DEFAULT_CRUISE_SPEED_KMH = 45;
export const FRESH_GPS_MAX_STALE_SECONDS = 180;

export function isValidCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function validateCoordinates(input: RawCoordinateInput): ValidatedCoordinates {
  const { latitude, longitude, heading = 0, speedKmh = 0, accuracyMeters = null } = input;
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new Error("Latitude must be between -90 and 90.");
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("Longitude must be between -180 and 180.");
  }
  const rawHeading = heading == null ? 0 : Number(heading);
  if (!Number.isFinite(rawHeading)) {
    throw new Error("Heading must be a finite number.");
  }
  const normalizedHeading = ((rawHeading % 360) + 360) % 360;

  const normalizedSpeed = speedKmh == null ? 0 : Number(speedKmh);
  if (!Number.isFinite(normalizedSpeed) || normalizedSpeed < 0 || normalizedSpeed > 250) {
    throw new Error("Speed must be between 0 and 250 km/h.");
  }

  let normalizedAccuracy: number | null = null;
  if (accuracyMeters != null) {
    const acc = Number(accuracyMeters);
    if (!Number.isFinite(acc) || acc < 0 || acc > 50000) {
      throw new Error("Accuracy must be between 0 and 50000 meters.");
    }
    normalizedAccuracy = Math.round(acc);
  }

  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
    heading: Math.round(normalizedHeading),
    speedKmh: Number(normalizedSpeed.toFixed(1)),
    accuracyMeters: normalizedAccuracy,
  };
}

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeBearingDegrees(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const y = Math.sin(toRad(lng2 - lng1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lng2 - lng1));
  return Math.round(((toDeg(Math.atan2(y, x)) % 360) + 360) % 360);
}

export function computeEtaMinutes(distanceKm: number, speedKmh: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0.25) return 1;
  // Blend low instantaneous speed with mountain highway cruise floor so traffic lights don't spike ETAs
  const effectiveSpeed = speedKmh >= 10 ? Math.min(Math.max(speedKmh, 25), 100) : DEFAULT_CRUISE_SPEED_KMH;
  return Math.max(1, Math.round((distanceKm / effectiveSpeed) * 60));
}

export function deriveTrackingStatus(input: {
  isBoarded?: boolean;
  runStatus?: string | null;
  distanceKm: number;
  etaMinutes: number;
  hasLiveGps: boolean;
  staleSeconds: number | null;
  pickupStopName: string;
}): {
  status: TrackingStatusCode;
  statusLabel: string;
  statusDescription: string;
} {
  const { isBoarded, runStatus, distanceKm, etaMinutes, hasLiveGps, staleSeconds, pickupStopName } = input;

  if (runStatus === "COMPLETED") {
    return {
      status: "COMPLETED",
      statusLabel: "Trip Complete",
      statusDescription: "Your Vista Chase excursion has concluded. Thank you for travelling with us.",
    };
  }
  if (isBoarded) {
    return {
      status: "IN_TRANSIT",
      statusLabel: "In Transit to the Rockies",
      statusDescription: "You are checked in and en route to your destination.",
    };
  }
  if (!hasLiveGps) {
    return {
      status: "PREPARING",
      statusLabel: "Preparing Departure",
      statusDescription: "Your driver is completing pre-trip checks before heading to your pickup.",
    };
  }
  const isFresh = staleSeconds == null || staleSeconds <= FRESH_GPS_MAX_STALE_SECONDS;
  if (isFresh && (distanceKm <= 0.35 || etaMinutes <= 1)) {
    return {
      status: "SHUTTLE_IS_HERE",
      statusLabel: "Shuttle Has Arrived",
      statusDescription: `Your driver is at ${pickupStopName}. Please proceed to the vehicle.`,
    };
  }
  if (isFresh && etaMinutes <= 5) {
    return {
      status: "ARRIVING_SOON",
      statusLabel: `Arriving in ${etaMinutes} min`,
      statusDescription: `Shuttle is approaching ${pickupStopName}. Please be ready at your pickup area.`,
    };
  }
  const staleNote = !isFresh ? " (last GPS update a few minutes ago)" : "";
  return {
    status: "ON_THE_WAY",
    statusLabel: "Shuttle On The Way",
    statusDescription: `Your driver is en route to ${pickupStopName}. Estimated arrival in ${etaMinutes} mins${staleNote}.`,
  };
}
