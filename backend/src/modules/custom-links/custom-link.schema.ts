// Admin → Custom booking links (owner, 2026-12-12, modelled on Banff Elite's screen): what staff
// send to create a link, and the price maths the server trusts. Money is integer cents, CAD.
//
//   regular price  = every day's base price + every named charge
//   discounted     = the agreed price before tax (blank = the regular price; never more than it)
//   tax            = discounted × tax %, rounded to the cent, applied once to the booking total
//   total          = discounted + tax
//   part payment   = optional amount the customer may pay instead of the total; the rest is the
//                    balance, payable through the same link

import { z } from "zod";

export const CUSTOM_TRIP_TYPES = ["Custom itinerary", "Private tour", "Multi-day journey", "Group trip", "Surprise or celebration", "Airport transfer"] as const;
export const CUSTOM_LINK_STATUSES = ["ACTIVE", "PART_PAID", "PAID", "REVOKED"] as const;
export const POLICY_KEYS = ["privacy", "terms", "cancellation"] as const;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date (YYYY-MM-DD).");
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).or(z.literal(""));
const cents = z.number().int().min(0).max(10_000_000); // up to CAD 100,000

export const chargeSchema = z.object({
  label: z.string().trim().min(1, "Name each charge.").max(120),
  amountCents: cents,
});

export const daySchema = z.object({
  date: day,
  startTime: clock.default(""),
  endTime: clock.default(""),
  title: z.string().trim().max(160).default(""),
  basePriceCents: cents.default(0),
  pickup: z.string().trim().max(500).default(""),
  dropoff: z.string().trim().max(500).default(""),
  description: z.string().trim().max(6000).default(""),
  charges: z.array(chargeSchema).max(20).default([]),
});

const policySchema = z.object({
  includeInEmail: z.boolean().default(true),
  showLink: z.boolean().default(false),
  url: z.string().trim().url().max(500).or(z.literal("")).default(""),
  points: z.array(z.string().trim().min(1).max(1500)).max(15).default([]),
});

export const policiesSchema = z.object({
  privacy: policySchema,
  terms: policySchema,
  cancellation: policySchema,
});

export const createLinkSchema = z
  .object({
    tripType: z.enum(CUSTOM_TRIP_TYPES),
    title: z.string().trim().min(2, "Give the trip a title.").max(160),
    customerName: z.string().trim().min(2, "Enter the customer's name.").max(120),
    customerEmail: z.string().trim().email("Enter a valid email address.").max(200),
    customerPhone: z.string().trim().max(40).optional().or(z.literal("")),
    guests: z.number().int().min(1).max(60),
    departureDate: day,
    expiresAt: z.string().datetime({ offset: true, message: "Choose when the link expires." }),
    packageSlugs: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
    showItinerary: z.boolean().default(true),
    days: z.array(daySchema).min(1, "Add at least one day.").max(21),
    discountedCents: cents.nullable().optional(),
    taxPercent: z.number().min(0).max(20),
    allowPartPayment: z.boolean().default(false),
    partPaymentCents: cents.nullable().optional(),
    balanceDueDate: day.nullable().optional().or(z.literal("")),
    notes: z.string().trim().max(6000).optional().or(z.literal("")),
    policies: policiesSchema,
    sendEmail: z.boolean().default(true),
    enquiryId: z.string().trim().max(40).optional().or(z.literal("")),
  })
  .strict();

export type CreateLinkInput = z.infer<typeof createLinkSchema>;
export type CustomDay = z.infer<typeof daySchema>;
export type CustomPolicies = z.infer<typeof policiesSchema>;

export interface LinkTotals {
  regularCents: number;
  discountedCents: number;
  discountCents: number;
  taxBasisPoints: number;
  taxCents: number;
  totalCents: number;
}

export const daySubtotalCents = (d: Pick<CustomDay, "basePriceCents" | "charges">) =>
  d.basePriceCents + d.charges.reduce((sum, c) => sum + c.amountCents, 0);

/** The booking's price, computed only here (the admin screen shows the same maths as a preview). */
export function linkTotals(days: Pick<CustomDay, "basePriceCents" | "charges">[], discounted: number | null | undefined, taxPercent: number): LinkTotals {
  const regularCents = days.reduce((sum, d) => sum + daySubtotalCents(d), 0);
  const discountedCents = discounted == null ? regularCents : Math.min(discounted, regularCents);
  const taxBasisPoints = Math.round(taxPercent * 100);
  const taxCents = Math.round((discountedCents * taxBasisPoints) / 10_000);
  return { regularCents, discountedCents, discountCents: regularCents - discountedCents, taxBasisPoints, taxCents, totalCents: discountedCents + taxCents };
}

/** Problems the schema can't see: dates in order, the part payment between $1 and the total. */
export function createLinkProblems(input: CreateLinkInput, totals: LinkTotals, now = new Date()): Record<string, string> {
  const problems: Record<string, string> = {};
  if (totals.totalCents < 100) problems.days = "The booking total must be at least CAD 1.00. Add day prices or charges.";
  if (input.discountedCents != null && input.discountedCents > totals.regularCents) problems.discountedCents = "The discounted price can't be more than the regular price.";
  if (new Date(input.expiresAt).getTime() <= now.getTime()) problems.expiresAt = "The link expiry must be in the future.";
  if (input.allowPartPayment) {
    const part = input.partPaymentCents ?? 0;
    if (part < 100 || part >= totals.totalCents) problems.partPaymentCents = "The part payment must be at least CAD 1.00 and less than the final total.";
    const firstDay = [...input.days.map((d) => d.date)].sort()[0];
    if (input.balanceDueDate && firstDay && input.balanceDueDate > firstDay) problems.balanceDueDate = "The balance must be due on or before the first day of the trip.";
  }
  return problems;
}
