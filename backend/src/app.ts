import helmet from "helmet";
import express from "express";
import * as Sentry from "@sentry/node";
import { MEDIA_DIR } from "@/modules/media/media.repository";
import cors from "cors";
import cookieParser from "cookie-parser";
import accountRoutes from "@/routes/account.routes";
import adminRoutes from "@/routes/admin.routes";
import authRoutes from "@/routes/auth.routes";
import bookingsRoutes from "@/routes/bookings.routes";
import conciergeRoutes from "@/routes/concierge.routes";
import agentRoutes from "@/routes/agent.routes";
import enquiriesRoutes from "@/routes/enquiries.routes";
import customLinksRoutes from "@/routes/custom-links.routes";
import departuresRoutes from "@/routes/departures.routes";
import destinationsRoutes from "@/routes/destinations.routes";
import healthRoutes from "@/routes/health.routes";
import pickupsRoutes from "@/routes/pickups.routes";
import reservationsRoutes from "@/routes/reservations.routes";
import reviewsRoutes from "@/routes/reviews.routes";
import shuttlesRoutes from "@/routes/shuttles.routes";
import toursRoutes from "@/routes/tours.routes";
import operationsRoutes from "@/routes/operations.routes";
import trackingRoutes from "@/routes/tracking.routes";
import mediaRoutes from "@/routes/media.routes";
import affiliatesRoutes from "@/routes/affiliates.routes";
import pricingRoutes from "@/routes/pricing.routes";
import webhooksRoutes from "@/routes/webhooks.routes";
import seoRoutes from "@/routes/seo.routes";
import seoPortalRoutes, { IMAGE_UPLOAD_PATH, LARGE_BODY_PATHS, largeBodyForImageUploads, largeBodyForSeoManagers } from "@/routes/seo-portal.routes";
import contentRoutes from "@/routes/content.routes";
import { apiJsonReplacer } from "@/lib/utils/time";
import { isAllowedOrigin } from "@/lib/security/origin-check";
import { renamedMediaRedirect } from "@/modules/media/renamed-media";
import { blockedSenderGuard } from "@/modules/security/visitor-log";

export function createApp() {
  const app = express();
  // Departure dates and times leave the API as "YYYY-MM-DD" and "HH:MM" (lib/utils/time.ts).
  app.set("json replacer", apiJsonReplacer);

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // The frontend proxies /api/* to this server, so browser calls are same-origin.
  // CORS is only needed when a client calls the backend directly.
  const allowedOrigins = (process.env.CORS_ORIGINS || process.env.FRONTEND_URL || "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  app.use(cors({ origin: allowedOrigins, credentials: true }));

  // Stripe signs the raw request bytes, so its webhook is mounted before the JSON parser.
  app.use("/api/webhooks", express.raw({ type: "application/json", limit: "1mb" }), webhooksRoutes);

  // SEO portal imports accept larger files (10 MB), for signed-in SEO managers only (seo-portal.routes.ts).
  app.use(LARGE_BODY_PATHS, ...largeBodyForSeoManagers);
  app.use(IMAGE_UPLOAD_PATH, ...largeBodyForImageUploads);
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString("utf8");
      },
    }),
  );
  app.use(cookieParser());

  // F13: Security headers and CSRF
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:", "https:"],
        connectSrc: ["'self'", "https:"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  }));

  // CSRF: the session cookie is SameSite=Lax, and state-changing requests a browser sends from any
  // other site are refused here (browsers always send Origin on cross-site POST/PUT/PATCH/DELETE).
  // The site's own pages pass even when the address they're served on isn't configured (origin-check.ts).
  app.use("/api", (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.headers.origin;
    const requestHost = (req.headers["x-forwarded-host"] as string | undefined) || req.headers.host;
    if (!origin || isAllowedOrigin(origin, requestHost, allowedOrigins)) return next();
    console.warn(`Cross-site request refused: ${req.method} ${req.path} origin=${origin} host=${requestHost ?? "-"}`);
    return res.status(403).json({ success: false, error: "Cross-site request refused" });
  });

  // IPs and emails an admin blocked under Admin → Security can't send forms, sign up, chat or book
  // (modules/security/visitor-log.ts). Staff sign-in and the staff areas are never blocked.
  app.use("/api", blockedSenderGuard);


  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // Site images (backend/media). The frontend proxies /media/* here like /api/*.
  // File names aren't content-hashed, so cache for a day and revalidate in the background.
  app.use("/media", renamedMediaRedirect);
  app.use(
    "/media",
    express.static(MEDIA_DIR, {
      index: false,
      fallthrough: false,
      setHeaders(res) {
        res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      },
    })
  );

  app.use("/api/account", accountRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/bookings", bookingsRoutes);
  app.use("/api/concierge", conciergeRoutes);
  app.use("/api/agent", agentRoutes);
  app.use("/api/enquiries", enquiriesRoutes);
  app.use("/api/custom-links", customLinksRoutes);
  app.use("/api/departures", departuresRoutes);
  app.use("/api/destinations", destinationsRoutes);
  app.use("/api/health", healthRoutes);
  app.use("/api/pickups", pickupsRoutes);
  app.use("/api/reservations", reservationsRoutes);
  app.use("/api/reviews", reviewsRoutes);
  app.use("/api/shuttles", shuttlesRoutes);
  app.use("/api/tours", toursRoutes);
  app.use("/api/operations", operationsRoutes);
  app.use("/api/track", trackingRoutes);
  app.use("/api/media", mediaRoutes);
  app.use("/api/affiliates", affiliatesRoutes);
  app.use("/api/pricing", pricingRoutes);
  app.use("/api/seo/portal", seoPortalRoutes);
  app.use("/api/seo", seoRoutes);
  app.use("/api/content", contentRoutes);

  app.use("/api", (_req, res) => {
    res.status(404).json({ success: false, error: "Not found" });
  });


  if (process.env.SENTRY_DSN) {
    Sentry.setupExpressErrorHandler(app);
  }

  app.use((err: Error & { status?: number; type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ success: false, error: "Invalid JSON body" });
    }
    console.error("Unhandled API error:", err);
    return res.status(err.status || 500).json({ success: false, error: "Internal server error" });
  });

  return app;
}
