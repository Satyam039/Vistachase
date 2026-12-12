// Customer side of Admin → Custom booking links: the private page /custom-booking/<token> reads the
// trip and pays through these. The token is the only key (long and random; never a reference).

import { Router } from "express";
import { z } from "zod";
import { rateLimitMiddleware } from "@/lib/security/rate-limit-middleware";
import { publicLinkView, startLinkPayment, syncLinkPayments } from "@/modules/custom-links/custom-link.repository";

const router = Router();
const token = z.string().regex(/^[A-Za-z0-9_-]{20,64}$/);

function send(res: import("express").Response, result: { status: number; error?: string } & Record<string, unknown>) {
  const { status, error, ...data } = result;
  res.set("Cache-Control", "no-store");
  return error ? res.status(status).json({ success: false, error }) : res.status(status).json({ success: true, ...data });
}

router.get("/:token", rateLimitMiddleware("custom_link_view", { maxRequests: 60, windowSeconds: 600 }), async (req, res, next) => {
  try {
    const t = token.safeParse(req.params.token);
    if (!t.success) return send(res, { status: 404, error: "This booking link doesn't exist." });
    send(res, await publicLinkView(t.data));
  } catch (e) {
    next(e);
  }
});

router.post("/:token/pay", rateLimitMiddleware("custom_link_pay", { maxRequests: 20, windowSeconds: 600 }), async (req, res, next) => {
  try {
    const t = token.safeParse(req.params.token);
    const plan = z.enum(["FULL", "PART", "BALANCE"]).safeParse(req.body?.plan);
    if (!t.success) return send(res, { status: 404, error: "This booking link doesn't exist." });
    if (!plan.success) return send(res, { status: 400, error: "Choose how you'd like to pay." });
    send(res, await startLinkPayment(t.data, plan.data));
  } catch (e) {
    next(e);
  }
});

router.post("/:token/sync", rateLimitMiddleware("custom_link_sync", { maxRequests: 30, windowSeconds: 600 }), async (req, res, next) => {
  try {
    const t = token.safeParse(req.params.token);
    if (!t.success) return send(res, { status: 404, error: "This booking link doesn't exist." });
    send(res, await syncLinkPayments(t.data));
  } catch (e) {
    next(e);
  }
});

export default router;
