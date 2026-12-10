import { recordSubmission } from "@/modules/security/visitor-log";
import { rateLimitMiddleware } from "@/lib/security/rate-limit-middleware";
import { Router } from "express";
import { z } from "zod";
import { createEnquiry } from "@/modules/enquiries/enquiry.repository";
import { BANFF_ELITE_FAILURE_MESSAGE, BANFF_ELITE_SUCCESS_MESSAGE, banffEliteSchema, processBanffEliteEnquiry } from "@/modules/enquiries/banff-elite-enquiry";
import { STAYING_IN_OPTIONS } from "@/modules/enquiries/staying-in";
import { customItinerarySchema } from "@/modules/enquiries/custom-itinerary";
import {
  enquiryDateErrors,
  formTokenProblem,
  issueFormToken,
  looksLikeBotMessage,
  looksLikeBotName,
  MAX_ENQUIRY_GUESTS,
  tooManyFromEmail,
  turnstileEnabled,
  verifyTurnstile,
} from "@/modules/enquiries/spam";
import {
  isInvalidTripDate,
  isSpamBotEnquiry,
  isSpamMessage,
  isSuspiciousEmail,
  isSyntheticBotName,
} from "@/lib/security/spam-detector";
import { todayInMountainTime } from "@/lib/utils/time";

const router = Router();

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  tourSlug: z.string().trim().max(120).optional().or(z.literal("")),
  guests: z.coerce.number().int().min(1).max(MAX_ENQUIRY_GUESTS).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  // "Plan your trip" asks From and To dates (owner, 2026-11-06): `date` is the From date.
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  // "We Are Staying In" (contact form): a town, or arriving at Calgary Airport. Optional here so
  // older pages and other callers keep working; the contact form asks for it.
  stayingIn: z.enum(STAYING_IN_OPTIONS).optional().or(z.literal("")),
  message: z.string().trim().min(5).max(4000),
  // "Customize your itinerary" page: places, activities, days and pace the guest picked.
  customItinerary: customItinerarySchema.optional(),
  // Honeypot: real visitors never see or fill this field.
  website: z.string().max(500).optional(),
  // Signed when the form loads (GET /api/enquiries/form-token); proves a person had the form open.
  formToken: z.string().max(64).optional(),
  // Cloudflare Turnstile, when TURNSTILE_SECRET_KEY is set.
  turnstileToken: z.string().max(4096).optional(),
});

// Per-IP limit: 5 enquiries per 10 minutes.
const hits = new Map<string, number[]>();

/** Bot: answer as if it worked, so it learns nothing; save and email nothing. */
function dropAsSpam(req: import("express").Request, res: import("express").Response, reason: string) {
  console.warn(`[enquiry] dropped as spam: ${reason}`);
  void recordSubmission(req, { form: "ENQUIRY", outcome: "SPAM", reason, email: req.body?.email, name: req.body?.name });
  return res.status(201).json({ success: true });
}

// GET /api/enquiries/form-token: the contact form fetches this when it loads.
router.get("/form-token", rateLimitMiddleware("enquiry_token", { maxRequests: 60, windowSeconds: 600 }), (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ success: true, token: issueFormToken(), turnstile: turnstileEnabled() });
});

// POST /api/enquiries: contact form, "Request this tour" and "Customize your itinerary".
router.post("/", rateLimitMiddleware("enquiry_create", { maxRequests: 5, windowSeconds: 600 }), async (req, res) => {
  const key = req.ip ?? "unknown";
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 5) return res.status(429).json({ success: false, error: "Too many messages. Please try again in a few minutes." });

  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: "Please check the highlighted fields.", fields: parsed.error.flatten().fieldErrors });
  }
  const data = parsed.data;
  const dateErrors = enquiryDateErrors(data.date || undefined, data.toDate || undefined, todayInMountainTime());
  if (dateErrors) return res.status(400).json({ success: false, error: "Please check the highlighted fields.", fields: dateErrors });

  if (data.website) return dropAsSpam(req, res, "honeypot filled");
  if (looksLikeBotName(data.name) || isSyntheticBotName(data.name)) return dropAsSpam(req, res, "random-string name");
  if (looksLikeBotMessage(data.message) || isSpamMessage(data.message)) return dropAsSpam(req, res, "message has no words");
  if (isSuspiciousEmail(data.email)) return dropAsSpam(req, res, "suspicious email address");
  const tokenProblem = formTokenProblem(data.formToken, now);
  if (tokenProblem) return dropAsSpam(req, res, tokenProblem);
  if (!(await verifyTurnstile(data.turnstileToken, req.ip))) {
    void recordSubmission(req, { form: "ENQUIRY", outcome: "REFUSED", reason: "security check failed", email: data.email, name: data.name });
    return res.status(400).json({ success: false, error: "Please complete the security check and send again." });
  }
  if (tooManyFromEmail(data.email, now)) return dropAsSpam(req, res, "more than 3 enquiries from one email today");

  recent.push(now);
  hits.set(key, recent);
  const { website: _honeypot, formToken: _token, turnstileToken: _turnstile, phone, tourSlug, date, toDate, stayingIn, ...rest } = data;
  const result = await createEnquiry({
    ...rest,
    phone: phone || undefined,
    tourSlug: tourSlug || undefined,
    date: date || undefined,
    toDate: toDate || undefined,
    stayingIn: stayingIn || undefined,
  });
  void recordSubmission(req, { form: "ENQUIRY", outcome: "ACCEPTED", email: data.email, name: data.name });
  return res.status(201).json({ success: true, id: result.id });
});

// POST /api/enquiries/banff-elite: Banff Elite personalised tour enquiry
// Same bot checks as the contact form (honeypot, signed form token, random names, suspicious email,
// optional Turnstile); repeats are caught by the handler's duplicate check. A bot gets a normal-looking success and nothing is sent;
// a person who was just too quick (or left the form open a day) gets the retry message.
router.post("/banff-elite", rateLimitMiddleware("banff_elite_enquiry", { maxRequests: 10, windowSeconds: 600 }), async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const parsed = banffEliteSchema.safeParse(body);
  if (parsed.success) {
    const { name, email } = parsed.data;
    const drop = (reason: string) => {
      console.warn(`[banff-elite] dropped as spam: ${reason}`);
      void recordSubmission(req, { form: "BANFF_ELITE", outcome: "SPAM", reason, email, name });
      return res.status(200).json({ success: true, message: BANFF_ELITE_SUCCESS_MESSAGE });
    };
    if (typeof body.website === "string" && body.website.trim()) return drop("honeypot filled");
    if (looksLikeBotName(name) || isSyntheticBotName(name)) return drop("random-string name");
    if (isSuspiciousEmail(email)) return drop("suspicious email address");
    const tokenProblem = formTokenProblem(body.formToken);
    if (tokenProblem === "form sent too fast" || tokenProblem === "stale form token") {
      void recordSubmission(req, { form: "BANFF_ELITE", outcome: "REFUSED", reason: tokenProblem, email, name });
      return res.status(400).json({ success: false, error: BANFF_ELITE_FAILURE_MESSAGE, retry: true });
    }
    if (tokenProblem) return drop(tokenProblem);
    if (!(await verifyTurnstile(typeof body.turnstileToken === "string" ? body.turnstileToken : undefined, req.ip))) {
      void recordSubmission(req, { form: "BANFF_ELITE", outcome: "REFUSED", reason: "security check failed", email, name });
      return res.status(400).json({ success: false, error: "Please complete the security check and send again." });
    }
  }
  const result = await processBanffEliteEnquiry(body);
  if (result.success && !result.duplicate) void recordSubmission(req, { form: "BANFF_ELITE", outcome: "ACCEPTED", email: parsed.data?.email, name: parsed.data?.name });
  if (!result.success) {
    return res.status(result.status || 400).json(result);
  }
  return res.status(200).json(result);
});

export default router;
