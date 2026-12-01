import crypto from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import prisma from "@/lib/db/prisma";
import { getAuthenticatedStaff } from "@/lib/auth/admin-guard";
import { rateLimitMiddleware } from "@/lib/security/rate-limit-middleware";
import { siteUrl } from "@/lib/security/signed-links";
import { parseOr400 } from "@/lib/security/validate";
import { trackingHub, type VehiclePingEvent } from "@/lib/tracking/tracking.hub";
import { operationsSyncSchema, syncOperationsTrackingUpdate, verifyOperationsSyncRequest } from "@/lib/tracking/operations-sync";
import { isValidCalendarDate } from "@/lib/tracking/tracking.math";
import { getFleetSnapshot, getLiveTrackingProvider } from "@/lib/tracking/tracking.provider";
import { dateOnly, todayInMountainTime } from "@/lib/utils/time";
import { dispatchShuttleTrackingAlert } from "@/lib/whatsapp/whatsapp.provider";

const router = Router();
const MAX_SSE_PER_TOKEN = 20;
const MAX_TOTAL_SSE_STREAMS = 500;
const VALID_TRACK_TOKEN = /^[A-Za-z0-9_-]{8,128}$/;
const tokenStreamCounts = new Map<string, number>();
let totalSseStreams = 0;

const telematicsPingSchema = z.object({
  trackingDeviceId: z.string().trim().min(2).max(120),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  heading: z.number().finite().min(-360).max(720).optional().nullable(),
  speedKmh: z.number().finite().min(0).max(250).optional().nullable(),
  accuracyMeters: z.number().finite().min(0).max(50000).optional().nullable(),
});

function verifyTelematicsSecret(req: Request): "ok" | "unconfigured" | "forbidden" {
  const configured = process.env.TELEMATICS_WEBHOOK_SECRET;
  if (!configured) return "unconfigured";

  const headerSecret =
    (req.headers["x-telematics-secret"] as string | undefined) ??
    (req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : undefined);

  if (!headerSecret) return "forbidden";
  const digest = (v: string) => crypto.createHash("sha256").update(v).digest();
  return crypto.timingSafeEqual(digest(configured), digest(headerSecret)) ? "ok" : "forbidden";
}

function initSse(res: Response) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-store, no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
}

function sendSseEvent(res: Response, event: string, payload: unknown): boolean {
  if (res.writableEnded || res.destroyed) return false;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  return true;
}

// POST /api/track/telematics/ping — Hardware GPS / Samsara webhook ingest using trackingDeviceId
router.post(
  "/telematics/ping",
  rateLimitMiddleware("telematics_ping", { maxRequests: 300, windowSeconds: 60 }),
  async (req, res) => {
    const authState = verifyTelematicsSecret(req);
    if (authState === "unconfigured") {
      return res.status(503).json({ success: false, error: "Telematics webhook secret is not configured." });
    }
    if (authState === "forbidden") {
      return res.status(403).json({ success: false, error: "Invalid telematics credentials." });
    }

    const body = parseOr400(telematicsPingSchema, req.body, res);
    if (!body) return;

    try {
      const vehicle = await prisma.vehicle.findUnique({
        where: { trackingDeviceId: body.trackingDeviceId },
      });
      if (!vehicle || !vehicle.isActive) {
        return res.status(404).json({ success: false, error: "Active vehicle for trackingDeviceId not found." });
      }

      const activeRuns = await prisma.operationRun.findMany({
        where: {
          vehicleId: vehicle.id,
          date: dateOnly(todayInMountainTime()),
          status: { in: ["READY", "DISPATCHED", "BOARDING", "IN_PROGRESS", "DELAYED"] },
        },
        orderBy: { departureTime: "asc" },
        take: 1,
        select: { id: true },
      });

      const position = await getLiveTrackingProvider().pushGpsPing(
        vehicle.id,
        {
          latitude: body.latitude,
          longitude: body.longitude,
          heading: body.heading ?? 0,
          speedKmh: body.speedKmh ?? 0,
          accuracyMeters: body.accuracyMeters ?? null,
        },
        {
          runId: activeRuns[0]?.id ?? null,
          accuracyMeters: body.accuracyMeters ?? null,
          source: "DEVICE",
        }
      );

      return res.json({ success: true, position });
    } catch (error) {
      console.error("Telematics ping error:", error);
      return res.status(500).json({ success: false, error: "Failed to record telematics ping." });
    }
  }
);

// POST /api/track/operations/sync — Signed push sync from operations.vistachase.com (mornby-operations)
router.post(
  "/operations/sync",
  rateLimitMiddleware("operations_sync", { maxRequests: 600, windowSeconds: 60 }),
  async (req, res) => {
    const authState = verifyOperationsSyncRequest(req);
    if (authState === "unconfigured") {
      return res.status(503).json({ success: false, error: "Operations sync secret is not configured." });
    }
    if (authState === "forbidden") {
      return res.status(403).json({ success: false, error: "Invalid or expired operations signature." });
    }

    const body = parseOr400(operationsSyncSchema, req.body, res);
    if (!body) return;

    try {
      const result = await syncOperationsTrackingUpdate(body);
      return res.json({ success: true, ...result });
    } catch (error) {
      console.error("Operations sync error:", error);
      return res.status(500).json({ success: false, error: "Failed to process operations sync." });
    }
  }
);

// GET /api/track/admin/fleet — Admin/Operator/Dispatcher live fleet snapshot for today or ?date=YYYY-MM-DD
router.get("/admin/fleet", async (req, res) => {
  try {
    if (!(await getAuthenticatedStaff(req, ["ADMIN", "OPERATOR", "DISPATCHER"]))) {
      return res.status(403).json({ success: false, error: "Access denied. Operations staff privileges required." });
    }
    if (req.query.date !== undefined && !isValidCalendarDate(req.query.date)) {
      return res.status(400).json({ success: false, error: "Invalid date format. Use YYYY-MM-DD." });
    }
    const date = typeof req.query.date === "string" ? req.query.date : todayInMountainTime();
    const vehicles = await getFleetSnapshot(date);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    return res.json({ success: true, date, vehicles });
  } catch (error) {
    console.error("Admin fleet snapshot error:", error);
    return res.status(500).json({ success: false, error: "Failed to load fleet positions." });
  }
});

// GET /api/track/admin/stream — Server-Sent Events stream for Admin live fleet map
router.get("/admin/stream", async (req, res) => {
  let closed = false;
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (heartbeat) clearInterval(heartbeat);
    unsubscribe?.();
    if (!res.writableEnded) res.end();
  };

  req.on("close", cleanup);
  res.on("error", cleanup);

  try {
    if (!(await getAuthenticatedStaff(req, ["ADMIN", "OPERATOR", "DISPATCHER"]))) {
      if (!closed && !res.headersSent) {
        return res.status(403).json({ success: false, error: "Access denied. Operations staff privileges required." });
      }
      return cleanup();
    }
    if (req.query.date !== undefined && !isValidCalendarDate(req.query.date)) {
      if (!closed && !res.headersSent) {
        return res.status(400).json({ success: false, error: "Invalid date format. Use YYYY-MM-DD." });
      }
      return cleanup();
    }
    const date = typeof req.query.date === "string" ? req.query.date : todayInMountainTime();

    const snapshot = await getFleetSnapshot(date);
    if (closed || req.destroyed || res.writableEnded) return cleanup();

    initSse(res);
    sendSseEvent(res, "snapshot", { date, vehicles: snapshot });

    unsubscribe = trackingHub.subscribeFleet((ping: VehiclePingEvent) => {
      sendSseEvent(res, "ping", ping);
    });
    heartbeat = setInterval(() => {
      if (closed || res.writableEnded || res.destroyed) return cleanup();
      res.write(": keepalive\n\n");
    }, 25_000);
  } catch (error) {
    console.error("Admin fleet stream error:", error);
    if (!closed && !res.headersSent) {
      return res.status(500).json({ success: false, error: "Failed to open fleet stream." });
    }
    cleanup();
  }
});

// GET /api/track/:token/stream — Server-Sent Events stream for a single guest tracking token
router.get(
  "/:token/stream",
  rateLimitMiddleware("track_stream", { maxRequests: 30, windowSeconds: 60 }),
  async (req, res) => {
    const token = String(req.params.token ?? "").trim();
    if (!VALID_TRACK_TOKEN.test(token)) {
      return res.status(400).json({ success: false, error: "Invalid tracking token." });
    }

    const activeForToken = tokenStreamCounts.get(token) ?? 0;
    if (activeForToken >= MAX_SSE_PER_TOKEN || totalSseStreams >= MAX_TOTAL_SSE_STREAMS) {
      return res.status(429).json({ success: false, error: "Too many active tracking streams." });
    }

    // Reserve capacity synchronously before awaiting DB queries (TOCTOU guard)
    tokenStreamCounts.set(token, activeForToken + 1);
    totalSseStreams += 1;

    let closed = false;
    let released = false;
    let unsubscribe: (() => void) | null = null;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const releaseSlot = () => {
      if (released) return;
      released = true;
      totalSseStreams = Math.max(0, totalSseStreams - 1);
      const next = Math.max(0, (tokenStreamCounts.get(token) ?? 1) - 1);
      if (next === 0) tokenStreamCounts.delete(token);
      else tokenStreamCounts.set(token, next);
    };

    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (heartbeat) clearInterval(heartbeat);
      unsubscribe?.();
      releaseSlot();
      if (!res.writableEnded) res.end();
    };

    req.on("close", cleanup);
    res.on("error", cleanup);

    try {
      const provider = getLiveTrackingProvider();
      const initial = await provider.getTrackingTelemetry(token);
      if (closed || req.destroyed || res.writableEnded) return cleanup();
      if (!initial) {
        releaseSlot();
        return res.status(404).json({
          success: false,
          error: "Tracking session expired or not found. Please contact Vista Chase concierge.",
        });
      }

      initSse(res);
      sendSseEvent(res, "telemetry", { telemetry: initial });

      let refreshing = false;
      const initialRunId = initial.runId ?? null;
      const onPing = async (ev: VehiclePingEvent) => {
        if (closed || refreshing || res.writableEnded || res.destroyed) return;
        // Strictly ignore pings for other runs on the same vehicle
        if (initialRunId && ev.runId && ev.runId !== initialRunId) return;
        refreshing = true;
        try {
          const next = await provider.getTrackingTelemetry(token);
          if (closed || res.writableEnded || res.destroyed) return;
          if (next) {
            sendSseEvent(res, "telemetry", { telemetry: next });
          } else {
            sendSseEvent(res, "expired", { error: "Tracking session ended." });
            cleanup();
          }
        } catch {
          // Keep stream alive; client polling handles transient hiccups
        } finally {
          refreshing = false;
        }
      };

      if (initialRunId) {
        unsubscribe = trackingHub.subscribeRun(initialRunId, onPing);
      } else if (initial.vehicleId) {
        unsubscribe = trackingHub.subscribeVehicle(initial.vehicleId, onPing);
      }

      heartbeat = setInterval(() => {
        if (closed || res.writableEnded || res.destroyed) return cleanup();
        res.write(": keepalive\n\n");
      }, 25_000);
    } catch (error) {
      console.error("Guest tracking stream error:", error);
      releaseSlot();
      if (!closed && !res.headersSent) {
        return res.status(500).json({ success: false, error: "Failed to open tracking stream." });
      }
      cleanup();
    }
  }
);

// GET /api/track/:token
router.get("/:token", rateLimitMiddleware("track_poll", { maxRequests: 120, windowSeconds: 60 }), async (req, res) => {
  try {
    const token = String(req.params.token ?? "").trim();
    if (!VALID_TRACK_TOKEN.test(token)) {
      return res.status(400).json({ success: false, error: "Invalid tracking token." });
    }

    const provider = getLiveTrackingProvider();
    const telemetry = await provider.getTrackingTelemetry(token);

    if (!telemetry) {
      return res.status(404).json({
        success: false,
        error: "Tracking session expired or not found. Please contact Vista Chase concierge.",
      });
    }

    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
    return res.json({ success: true, telemetry });
  } catch (error: any) {
    console.error("Tracking telemetry error:", error);
    return res.status(500).json({ success: false, error: "Failed to retrieve telemetry." });
  }
});

// POST /api/track/:token/notify (Simulate/Trigger T-60 WhatsApp message)
// Staff only: it issues the tracking token and messages the guest, so it must never be open to
// anyone holding a booking reference.
router.post("/:token/notify", async (req, res) => {
  try {
    if (!(await getAuthenticatedStaff(req, ["ADMIN", "OPERATOR", "DISPATCHER"]))) {
      return res.status(403).json({ success: false, error: "Access denied. Staff privileges required." });
    }
    const token = String(req.params.token ?? "").trim();
    const result = await dispatchShuttleTrackingAlert(token, siteUrl());

    if (!result.success) {
      return res.status(400).json({ success: false, error: result.error });
    }

    return res.json({
      success: true,
      message: "WhatsApp live tracking alert dispatched successfully",
      trackingUrl: result.trackingUrl,
      trackingToken: result.trackingToken,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: "Internal server error" });
  }
});

export default router;
