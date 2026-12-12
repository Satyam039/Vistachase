// Admin → Custom booking links (owner, 2026-12-12): staff build a private trip, agree a price and
// send the customer a private link (/custom-booking/<token>) where they read the itinerary and
// policies and pay by card, in full or (when offered) as a part payment followed by the balance.
//
//   createLink          staff: saves the link with the server-computed totals; emails the customer
//   listLinks / revoke  staff: Admin → Custom booking data
//   publicLinkView      customer: what the link page shows (never ids, staff notes or payments' ids)
//   startLinkPayment    customer: a Stripe payment for FULL, PART or BALANCE (an unfinished one is
//                       resumed, never doubled; the mock provider pays at once outside production)
//   syncLinkPayments    customer page after paying: asks Stripe directly, in case the webhook is late
//   recordLinkPayment   Stripe webhook (metadata.kind CUSTOM_LINK) or sync: marks it paid once,
//                       moves the link to PART_PAID / PAID and emails the customer and the team
//
// These are not seat bookings: they hold no departure seats and don't appear in manifests.

import crypto from "node:crypto";
import prisma from "@/lib/db/prisma";
import { getEmailProvider } from "@/lib/email/email.provider";
import { escapeHtml, renderMasterEmail } from "@/lib/email/email-template";
import { staffInbox } from "@/lib/email/staff-inbox";
import { getPaymentProvider } from "@/lib/payment/payment.provider";
import { siteUrl } from "@/lib/security/signed-links";
import { bookingCopyRecipients } from "@/modules/bookings/staff-booking-notice";
import {
  type CreateLinkInput,
  type CustomDay,
  type CustomPolicies,
  createLinkProblems,
  daySubtotalCents,
  linkTotals,
  POLICY_KEYS,
} from "@/modules/custom-links/custom-link.schema";

export const CUSTOM_LINK_KIND = "CUSTOM_LINK";
type Plan = "FULL" | "PART" | "BALANCE";

const POLICY_TITLES: Record<(typeof POLICY_KEYS)[number], string> = {
  privacy: "Privacy policy",
  terms: "Terms and conditions",
  cancellation: "Cancellation policy",
};

export const customLinkUrl = (token: string) => `${siteUrl()}/custom-booking/${token}`;
const money = (cents: number, currency = "CAD") => `$${(cents / 100).toFixed(2)} ${currency}`;
const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const clock12 = (t: string) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const isoDay = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

type LinkRow = NonNullable<Awaited<ReturnType<typeof loadByToken>>>;

function loadByToken(token: string) {
  return prisma.customBookingLink.findUnique({ where: { token }, include: { payments: true } });
}

const paidOf = (payments: { status: string; amountCents: number }[]) =>
  payments.filter((p) => p.status === "SUCCEEDED").reduce((sum, p) => sum + p.amountCents, 0);

async function newReference() {
  for (let i = 0; i < 5; i++) {
    const reference = `CB-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    if (!(await prisma.customBookingLink.findUnique({ where: { reference }, select: { id: true } }))) return reference;
  }
  return `CB-${new Date().getUTCFullYear()}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

// ---------------------------------------------------------------------------------------------
// Staff

export async function createLink(input: CreateLinkInput, staffId: string | null, now = new Date()) {
  const days = [...input.days].sort((a, b) => a.date.localeCompare(b.date));
  const totals = linkTotals(days, input.discountedCents, input.taxPercent);
  const problems = createLinkProblems(input, totals, now);
  if (Object.keys(problems).length) return { status: 400 as const, error: Object.values(problems)[0], fields: problems };

  const link = await prisma.customBookingLink.create({
    data: {
      reference: await newReference(),
      token: crypto.randomBytes(24).toString("base64url"),
      tripType: input.tripType,
      title: input.title,
      customerName: input.customerName,
      customerEmail: input.customerEmail.toLowerCase(),
      customerPhone: input.customerPhone || null,
      guests: input.guests,
      departureDate: new Date(`${input.departureDate}T00:00:00Z`),
      expiresAt: new Date(input.expiresAt),
      packageSlugs: input.packageSlugs,
      showItinerary: input.showItinerary,
      days: days as object[],
      regularCents: totals.regularCents,
      discountedCents: input.discountedCents == null ? null : totals.discountedCents,
      taxBasisPoints: totals.taxBasisPoints,
      totalCents: totals.totalCents,
      allowPartPayment: input.allowPartPayment,
      partPaymentCents: input.allowPartPayment ? (input.partPaymentCents ?? null) : null,
      balanceDueDate: input.allowPartPayment && input.balanceDueDate ? new Date(`${input.balanceDueDate}T00:00:00Z`) : null,
      notes: input.notes || null,
      policies: input.policies as object,
      enquiryId: input.enquiryId || null,
      createdById: staffId,
    },
    include: { payments: true },
  });

  // The custom itinerary request this answers (Messages → Create booking link) counts as replied.
  if (input.enquiryId) await prisma.enquiry.updateMany({ where: { id: input.enquiryId, status: "NEW" }, data: { status: "REPLIED" } }).catch(() => undefined);
  const emailed = input.sendEmail ? await sendLinkEmail(link) : { sent: false, error: undefined as string | undefined };
  return { status: 201 as const, link: staffSummary(link), url: customLinkUrl(link.token), emailed: emailed.sent, emailError: emailed.error };
}

function staffSummary(link: LinkRow) {
  const paid = paidOf(link.payments);
  return {
    id: link.id,
    reference: link.reference,
    status: link.status,
    expired: link.status === "ACTIVE" && link.expiresAt.getTime() < Date.now(),
    tripType: link.tripType,
    title: link.title,
    customerName: link.customerName,
    customerEmail: link.customerEmail,
    customerPhone: link.customerPhone,
    guests: link.guests,
    departureDate: isoDay(link.departureDate),
    expiresAt: link.expiresAt.toISOString(),
    dayCount: Array.isArray(link.days) ? link.days.length : 0,
    totalCents: link.totalCents,
    paidCents: paid,
    balanceCents: Math.max(0, link.totalCents - paid),
    allowPartPayment: link.allowPartPayment,
    partPaymentCents: link.partPaymentCents,
    url: customLinkUrl(link.token),
    emailedAt: link.emailedAt?.toISOString() ?? null,
    paidAt: link.paidAt?.toISOString() ?? null,
    createdAt: link.createdAt.toISOString(),
  };
}

export async function listLinks(filter: { status?: string; q?: string } = {}) {
  const q = filter.q?.trim();
  const links = await prisma.customBookingLink.findMany({
    where: {
      ...(filter.status ? { status: filter.status } : {}),
      ...(q
        ? {
            OR: [
              { reference: { contains: q, mode: "insensitive" as const } },
              { customerName: { contains: q, mode: "insensitive" as const } },
              { customerEmail: { contains: q, mode: "insensitive" as const } },
              { title: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    },
    include: { payments: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return links.map(staffSummary);
}

export async function revokeLink(id: string, now = new Date()) {
  const link = await prisma.customBookingLink.findUnique({ where: { id }, include: { payments: true } });
  if (!link) return { status: 404 as const, error: "Link not found." };
  if (link.status === "REVOKED") return { status: 200 as const, link: staffSummary(link) };
  // Revoking stops new payments only: it never refunds or cancels what was already paid.
  const updated = await prisma.customBookingLink.update({ where: { id }, data: { status: "REVOKED", revokedAt: now }, include: { payments: true } });
  return { status: 200 as const, link: staffSummary(updated) };
}

export async function resendLinkEmail(id: string) {
  const link = await prisma.customBookingLink.findUnique({ where: { id }, include: { payments: true } });
  if (!link) return { status: 404 as const, error: "Link not found." };
  if (link.status === "REVOKED") return { status: 409 as const, error: "This link was revoked, so it can't be sent." };
  const result = await sendLinkEmail(link);
  if (!result.sent) return { status: 502 as const, error: result.error ?? "The email couldn't be sent." };
  return { status: 200 as const, link: staffSummary({ ...link, emailedAt: new Date() }) };
}

// ---------------------------------------------------------------------------------------------
// Customer

function linkState(link: LinkRow, now = new Date()) {
  const paid = paidOf(link.payments);
  if (link.status === "REVOKED") return { state: "revoked" as const, paid };
  if (paid >= link.totalCents) return { state: "paid" as const, paid };
  if (paid > 0) return { state: "part_paid" as const, paid };
  if (link.expiresAt.getTime() < now.getTime()) return { state: "expired" as const, paid };
  return { state: "open" as const, paid };
}

export async function publicLinkView(token: string, now = new Date()) {
  const link = await loadByToken(token);
  if (!link) return { status: 404 as const, error: "This booking link doesn't exist. Please check the link in your email." };
  const { state, paid } = linkState(link, now);
  const days = (link.days as unknown as CustomDay[]) ?? [];
  const totals = linkTotals(days, link.discountedCents, link.taxBasisPoints / 100);
  const policies = link.policies as unknown as CustomPolicies;
  return {
    status: 200 as const,
    booking: {
      reference: link.reference,
      state,
      tripType: link.tripType,
      title: link.title,
      customerName: link.customerName,
      guests: link.guests,
      departureDate: isoDay(link.departureDate),
      expiresAt: link.expiresAt.toISOString(),
      currency: link.currency,
      showItinerary: link.showItinerary,
      // Without the itinerary the customer still sees each day's date, title and price.
      days: days.map((d) =>
        link.showItinerary
          ? { ...d, subtotalCents: daySubtotalCents(d) }
          : { date: d.date, title: d.title, startTime: d.startTime, endTime: d.endTime, basePriceCents: d.basePriceCents, charges: d.charges, subtotalCents: daySubtotalCents(d) },
      ),
      ...totals,
      // Totals as stored when the link was made: what the customer pays.
      totalCents: link.totalCents,
      paidCents: paid,
      balanceCents: Math.max(0, link.totalCents - paid),
      allowPartPayment: link.allowPartPayment && paid === 0,
      partPaymentCents: link.partPaymentCents,
      balanceDueDate: isoDay(link.balanceDueDate),
      notes: link.notes,
      policies: POLICY_KEYS.map((key) => ({
        key,
        title: POLICY_TITLES[key],
        points: policies?.[key]?.points ?? [],
        url: policies?.[key]?.showLink && policies[key].url ? policies[key].url : null,
      })),
    },
  };
}

export type LinkPaymentStart =
  | { status: 200; paid: true }
  | { status: 200; paid: false; clientSecret: string; amountCents: number; currency: string }
  | { status: 400 | 404 | 409 | 502; error: string };

export async function startLinkPayment(token: string, plan: Plan, now = new Date()): Promise<LinkPaymentStart> {
  const link = await loadByToken(token);
  if (!link) return { status: 404, error: "This booking link doesn't exist." };
  const { state, paid } = linkState(link, now);
  if (state === "revoked") return { status: 409, error: "This booking link is no longer active. Please contact us." };
  if (state === "paid") return { status: 200, paid: true };

  let amount = 0;
  if (plan === "BALANCE") {
    if (state !== "part_paid") return { status: 400, error: "There is no balance to pay yet." };
    amount = link.totalCents - paid;
  } else {
    if (state === "expired") return { status: 409, error: "This booking link has expired. Please contact us for a new one." };
    if (state === "part_paid") return { status: 400, error: "A part payment was already made: pay the balance instead." };
    if (plan === "PART") {
      if (!link.allowPartPayment || !link.partPaymentCents) return { status: 400, error: "Part payment isn't offered for this booking." };
      amount = link.partPaymentCents;
    } else {
      amount = link.totalCents;
    }
  }

  const provider = getPaymentProvider();
  const pending = link.payments.filter((p) => p.status === "PENDING");
  const same = pending.find((p) => p.kind === plan && p.amountCents === amount);
  if (same && provider.retrievePaymentIntent) {
    const intent = await provider.retrievePaymentIntent(same.transactionId).catch(() => null);
    if (intent?.paid) {
      await recordLinkPayment(same.transactionId, { amount: intent.amountReceived ?? intent.amount, currency: intent.currency });
      return { status: 200, paid: true };
    }
    if (intent?.clientSecret) return { status: 200, paid: false, clientSecret: intent.clientSecret, amountCents: amount, currency: link.currency };
  }
  // Any other unfinished attempt (another plan or amount) is closed before a new one starts.
  if (pending.length) await prisma.customBookingPayment.updateMany({ where: { id: { in: pending.map((p) => p.id) } }, data: { status: "FAILED" } });

  let intent;
  try {
    intent = await provider.createPaymentIntent({
      amount,
      currency: link.currency,
      bookingReference: link.reference,
      customerEmail: link.customerEmail,
      metadata: { kind: CUSTOM_LINK_KIND, customLinkId: link.id, plan },
      idempotencyKey: `custom-${link.id}-${plan}-${link.payments.length + 1}`,
    });
  } catch (e) {
    console.error(`[custom-link] ${link.reference}: payment could not start:`, (e as Error).message);
    return { status: 502, error: "The payment couldn't start. Please try again in a moment." };
  }
  await prisma.customBookingPayment.create({ data: { linkId: link.id, kind: plan, amountCents: amount, transactionId: intent.intentId } });
  if (intent.paid) {
    await recordLinkPayment(intent.intentId, { amount, currency: intent.currency });
    return { status: 200, paid: true };
  }
  return { status: 200, paid: false, clientSecret: intent.clientSecret, amountCents: amount, currency: link.currency };
}

/** After the card step: asks the provider about unfinished payments (covers a late or missing webhook). */
export async function syncLinkPayments(token: string) {
  const link = await loadByToken(token);
  if (!link) return { status: 404 as const, error: "This booking link doesn't exist." };
  const provider = getPaymentProvider();
  if (provider.retrievePaymentIntent) {
    for (const p of link.payments.filter((x) => x.status === "PENDING")) {
      const intent = await provider.retrievePaymentIntent(p.transactionId).catch(() => null);
      if (intent?.paid) await recordLinkPayment(p.transactionId, { amount: intent.amountReceived ?? intent.amount, currency: intent.currency });
    }
  }
  return publicLinkView(token);
}

/** Marks a payment paid (once) when Stripe's amount and currency match; emails the customer and the team. */
export async function recordLinkPayment(transactionId: string, received: { amount: number; currency: string }) {
  const payment = await prisma.customBookingPayment.findUnique({ where: { transactionId }, include: { link: true } });
  if (!payment) return { recorded: false, reason: "unknown payment" };
  if (payment.status === "SUCCEEDED") return { recorded: false, reason: "already recorded" };
  if (received.amount !== payment.amountCents || received.currency.toUpperCase() !== payment.link.currency.toUpperCase()) {
    console.error(`[custom-link] ${payment.link.reference}: Stripe amount ${received.amount} ${received.currency} doesn't match ${payment.amountCents} ${payment.link.currency}; not recorded.`);
    return { recorded: false, reason: "amount mismatch" };
  }
  // Only one caller (webhook or sync) wins the PENDING/FAILED → SUCCEEDED change.
  const won = await prisma.customBookingPayment.updateMany({ where: { id: payment.id, status: { not: "SUCCEEDED" } }, data: { status: "SUCCEEDED" } });
  if (won.count === 0) return { recorded: false, reason: "already recorded" };

  const link = await prisma.customBookingLink.findUniqueOrThrow({ where: { id: payment.linkId }, include: { payments: true } });
  const paid = paidOf(link.payments);
  const fullyPaid = paid >= link.totalCents;
  const updated = await prisma.customBookingLink.update({
    where: { id: link.id },
    // A revoked link that still gets paid (an open card step) keeps REVOKED for staff to see.
    data: { paidCents: paid, ...(link.status === "REVOKED" ? {} : { status: fullyPaid ? "PAID" : "PART_PAID" }), ...(fullyPaid ? { paidAt: new Date() } : {}) },
    include: { payments: true },
  });
  await sendPaymentEmails(updated, payment.amountCents, payment.kind as Plan).catch((e) => console.error(`[custom-link] ${link.reference}: payment emails failed:`, (e as Error).message));
  await prisma.customBookingPayment.update({ where: { id: payment.id }, data: { emailedAt: new Date() } }).catch(() => undefined);
  return { recorded: true };
}

export async function failLinkPayment(transactionId: string) {
  await prisma.customBookingPayment.updateMany({ where: { transactionId, status: "PENDING" }, data: { status: "FAILED" } });
}

// ---------------------------------------------------------------------------------------------
// Emails

function daysHtml(link: LinkRow) {
  const days = (link.days as unknown as CustomDay[]) ?? [];
  return days
    .map((d, i) => {
      const time = [clock12(d.startTime), clock12(d.endTime)].filter(Boolean).join(" – ");
      const lines = link.showItinerary
        ? [
            d.pickup ? `<div style="font-size:13px;color:#4b5563;">Pickup: ${escapeHtml(d.pickup)}</div>` : "",
            d.dropoff ? `<div style="font-size:13px;color:#4b5563;">Drop-off: ${escapeHtml(d.dropoff)}</div>` : "",
            d.description ? `<div style="margin-top:6px;font-size:13px;color:#374151;white-space:pre-line;">${escapeHtml(d.description)}</div>` : "",
          ].join("")
        : "";
      return `<div style="padding:12px 0;border-top:1px solid #e5e7eb;">
        <div style="font-size:15px;font-weight:600;color:#1c1f23;">Day ${i + 1} · ${escapeHtml(dayLabel(d.date))}${time ? ` · ${escapeHtml(time)}` : ""}</div>
        ${d.title ? `<div style="font-size:14px;color:#1c1f23;">${escapeHtml(d.title)}</div>` : ""}
        ${lines}
      </div>`;
    })
    .join("");
}

function priceHtml(link: LinkRow) {
  const totals = linkTotals((link.days as unknown as CustomDay[]) ?? [], link.discountedCents, link.taxBasisPoints / 100);
  const row = (label: string, value: string, bold = false) =>
    `<tr><td style="padding:3px 0;font-size:14px;color:#374151;${bold ? "font-weight:600;color:#1c1f23;" : ""}">${escapeHtml(label)}</td><td align="right" style="padding:3px 0;font-size:14px;${bold ? "font-weight:600;color:#1c1f23;" : "color:#374151;"}">${escapeHtml(value)}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;">
    ${totals.discountCents > 0 ? row("Regular price", money(totals.regularCents)) + row("Discount", `-${money(totals.discountCents)}`) : ""}
    ${row("Price before tax", money(totals.discountedCents))}
    ${row(`Tax (${link.taxBasisPoints / 100}%)`, money(totals.taxCents))}
    ${row("Total", money(link.totalCents), true)}
    ${link.allowPartPayment && link.partPaymentCents ? row("Or pay now (part payment)", money(link.partPaymentCents)) : ""}
  </table>`;
}

function policiesHtml(link: LinkRow) {
  const policies = link.policies as unknown as CustomPolicies;
  return POLICY_KEYS.filter((k) => policies?.[k]?.includeInEmail && (policies[k].points.length || (policies[k].showLink && policies[k].url)))
    .map((k) => {
      const p = policies[k];
      return `<div style="margin-top:14px;">
        <div style="font-size:14px;font-weight:600;color:#1c1f23;">${POLICY_TITLES[k]}</div>
        <ul style="margin:6px 0 0;padding-left:18px;">${p.points.map((pt) => `<li style="font-size:13px;line-height:1.5;color:#374151;margin-bottom:4px;">${escapeHtml(pt)}</li>`).join("")}</ul>
        ${p.showLink && p.url ? `<a href="${escapeHtml(p.url)}" style="font-size:13px;color:#257780;">Read the full ${POLICY_TITLES[k].toLowerCase()}</a>` : ""}
      </div>`;
    })
    .join("");
}

async function sendLinkEmail(link: LinkRow) {
  const url = customLinkUrl(link.token);
  const email = renderMasterEmail({
    subject: `Your private trip with Vista Chase: ${link.title}`,
    preheader: `Your trip is ready to book: ${money(link.totalCents)}`,
    title: "Your private trip is ready to book",
    greeting: `Hi ${link.customerName},`,
    paragraphs: [
      `We've put together <strong>${escapeHtml(link.title)}</strong> for ${link.guests} ${link.guests === 1 ? "guest" : "guests"}, starting ${escapeHtml(dayLabel(isoDay(link.departureDate)!))}.`,
      `Open your private booking link to review the plan and pay securely. The link is valid until ${escapeHtml(link.expiresAt.toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Edmonton" }))} (Mountain Time).`,
    ],
    customHtml: `<div style="font-size:13px;color:#6b7280;">Booking reference ${escapeHtml(link.reference)}</div>${daysHtml(link)}${priceHtml(link)}${link.notes ? `<div style="margin-top:14px;font-size:13px;color:#374151;white-space:pre-line;">${escapeHtml(link.notes)}</div>` : ""}${policiesHtml(link)}`,
    cta: { label: "View and book your trip", url },
    fallbackText: "If the button doesn't work, copy this link into your browser:",
    fallbackUrl: url,
    disclaimer: "Questions? Reply to this email or call +1 (825) 734-9456. Please never send card details by email.",
  });
  const result = await getEmailProvider()
    .sendEmail({ to: link.customerEmail, subject: email.subject, html: email.html, text: email.text, replyTo: staffInbox(process.env.ENQUIRIES_TO) })
    .catch((e) => ({ success: false, error: (e as Error).message }));
  if (!result.success) {
    console.error(`[custom-link] ${link.reference}: link email failed:`, result.error);
    return { sent: false, error: result.error ?? "The email couldn't be sent." };
  }
  await prisma.customBookingLink.update({ where: { id: link.id }, data: { emailedAt: new Date() } });
  return { sent: true, error: undefined };
}

async function sendPaymentEmails(link: LinkRow, amountCents: number, plan: Plan) {
  const balance = Math.max(0, link.totalCents - paidOf(link.payments));
  const url = customLinkUrl(link.token);
  const what = plan === "PART" ? "part payment" : plan === "BALANCE" ? "balance payment" : "payment";
  const guest = renderMasterEmail({
    subject: `Payment received: ${link.title} (${link.reference})`,
    title: balance === 0 ? "Your trip is booked" : "Part payment received",
    greeting: `Hi ${link.customerName},`,
    paragraphs: [
      `Thank you. We've received your ${what} of <strong>${escapeHtml(money(amountCents))}</strong> for ${escapeHtml(link.title)}.`,
      balance === 0
        ? "Your trip is paid in full. Our team will be in touch before your first day with pickup details."
        : `The balance of <strong>${escapeHtml(money(balance))}</strong> is due${link.balanceDueDate ? ` by ${escapeHtml(dayLabel(isoDay(link.balanceDueDate)!))}` : " before your trip"}. You can pay it through the same link.`,
    ],
    customHtml: `<div style="font-size:13px;color:#6b7280;">Booking reference ${escapeHtml(link.reference)}</div>${daysHtml(link)}${priceHtml(link)}`,
    cta: { label: balance === 0 ? "View your trip" : "Pay the balance", url },
    disclaimer: "Questions? Reply to this email or call +1 (825) 734-9456.",
  });
  const provider = getEmailProvider();
  await provider.sendEmail({ to: link.customerEmail, subject: guest.subject, html: guest.html, text: guest.text, replyTo: staffInbox(process.env.ENQUIRIES_TO) });
  const lines = [
    `Custom booking ${link.reference}: ${link.title}`,
    `Customer: ${link.customerName} <${link.customerEmail}>${link.customerPhone ? `, ${link.customerPhone}` : ""}`,
    `Guests: ${link.guests}, first day ${isoDay(link.departureDate)}`,
    `Paid now: ${money(amountCents)} (${what})`,
    `Total: ${money(link.totalCents)} · balance: ${money(balance)}`,
    "",
    `Admin: ${siteUrl()}/admin/custom-links/data`,
  ];
  const staff = bookingCopyRecipients();
  if (!staff.length) return;
  await provider.sendEmail({
    to: staff,
    subject: `${balance === 0 ? "Custom booking paid" : "Custom booking part paid"}: ${link.reference} ${link.customerName}`,
    text: lines.join("\n"),
    html: `<p>${lines.map(escapeHtml).join("<br>")}</p>`,
    replyTo: link.customerEmail,
  });
}
