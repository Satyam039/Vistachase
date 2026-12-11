// The first page of the ticket PDF: a receipt laid out like an Airbnb receipt (owner, 2026-12-10),
// in Vista Chase's own branding. Left: the tour, its date with start and end time, guests, the
// booking reference, a link to manage the booking and the cancellation deadline. Right: the price
// breakdown (fare, discounts and coupon, add-ons, total) and the payments (card and amount paid).
// The pages after it are the voucher and itinerary as before (voucher-pdf.ts).
//
// Times come from the booked departure (departureTime / returnTime in the database), never from
// this file, so a schedule change in Admin or Bókun shows here as it does on the tour page.

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { PDFDocument, PDFString, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { getPaymentProvider } from "@/lib/payment/payment.provider";
import { siteUrl, voucherLink } from "@/lib/security/signed-links";
import { formatTimeOfDay, getMountainTimeInstant } from "@/lib/utils/time";
import { cancellationTerms } from "@/modules/bookings/cancellation-policy";
import { MEDIA_DIR } from "@/modules/media/media.repository";
import { experienceTitle } from "@/modules/bookings/tour-itinerary";
import type { getBookingByReference } from "@/modules/bookings/booking.repository";
import { emblemFor, safe, wrap } from "@/modules/bookings/voucher-pdf";
import { shuttleDepartureForTime } from "@site/shuttleSchedule";

type ReceiptBooking = NonNullable<Awaited<ReturnType<typeof getBookingByReference>>>;

const INK = rgb(0.13, 0.13, 0.13);
const MUTED = rgb(0.42, 0.42, 0.42);
const BORDER = rgb(0.85, 0.85, 0.85);
const BRAND = rgb(0.047, 0.122, 0.129); // the voucher band's dark teal
const GOLD = rgb(0.69, 0.55, 0.3);
const RED = rgb(0.7, 0.11, 0.11);

const TZ = "America/Edmonton";
const A4: [number, number] = [595.28, 841.89];

const dollars = (cents: number) => {
  const abs = `$${(Math.abs(cents) / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return cents < 0 ? `-${abs}` : abs;
};

/** "08:30" or a stored time of day → "8:30 AM". */
function clock(value: Date | string | null | undefined): string | null {
  const hhmm = typeof value === "string" ? value : formatTimeOfDay(value);
  if (!hhmm) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h)) return hhmm;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Stored local date → "Fri, Dec 11" (with the year when `year`). */
function shortDate(value: Date, year = false) {
  return new Date(`${value.toISOString().slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/** "MST" or "MDT" on the day of this departure. */
function zoneOn(departure: ReceiptBooking["tourDeparture"]) {
  const at = getMountainTimeInstant(departure.date, departure.departureTime);
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "MT";
}

const isShuttle = (d: ReceiptBooking["tourDeparture"]) =>
  Boolean(d.shuttleRouteId || d.shuttleRoute || d.tour?.category === "SHUTTLE" || d.tour?.slug?.includes("shuttle"));

/** Start and end time of a departure: the shuttle's return to Banff, otherwise the stored return time. */
function startEnd(d: ReceiptBooking["tourDeparture"]): { start: string | null; end: string | null } {
  const start = clock(d.departureTime);
  if (isShuttle(d)) {
    const dep = shuttleDepartureForTime(formatTimeOfDay(d.departureTime));
    return { start, end: clock(dep?.returnBanff ?? null) ?? clock(d.returnTime) };
  }
  return { start, end: clock(d.returnTime) };
}

function guestsLabel(b: ReceiptBooking) {
  const parts = [
    b.adultsCount ? `${b.adultsCount} adult${b.adultsCount === 1 ? "" : "s"}` : null,
    b.childrenCount ? `${b.childrenCount} child${b.childrenCount === 1 ? "" : "ren"}` : null,
    b.infantsCount ? `${b.infantsCount} infant${b.infantsCount === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : `${b.totalSeats} guest${b.totalSeats === 1 ? "" : "s"}`;
}

interface PriceLine {
  label: string;
  cents: number;
  muted?: boolean;
}

interface Snapshot {
  pricing?: string;
  adultUnitCents?: number | null;
  childUnitCents?: number | null;
  infantUnitCents?: number | null;
  party?: { adults?: number; children?: number; infants?: number };
  fareCents?: number;
  discountCents?: number;
  taxCents?: number;
  promo?: {
    code?: string | null;
    percent?: number;
    amountOffCents?: number;
    appliesTo?: unknown;
    promoDiscountCents?: number;
    packageDiscount?: { label?: string; percent?: number };
    packagePromo?: { code?: string; percent?: number; promoDiscountCents?: number };
  } | null;
  addOns?: { name: string; priceCents: number; quantity: number }[];
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const percentLabel = (percent: number | undefined, fallback: string) => (percent ? `${percent}% ${fallback}` : fallback);

/** The lines of one booking's price, from what it was priced with (priceSnapshot). */
export function priceLines(b: ReceiptBooking): PriceLine[] {
  const s = (b.priceSnapshot ?? null) as Snapshot | null;
  if (!s || typeof s.fareCents !== "number") {
    return [{ label: "Tour fare", cents: b.totalAmount }];
  }
  const lines: PriceLine[] = [];
  const party = s.party ?? { adults: b.adultsCount, children: b.childrenCount, infants: b.infantsCount };
  if (s.pricing === "PER_VEHICLE") {
    lines.push({ label: `Private vehicle (${plural(b.totalSeats, "guest", "guests")})`, cents: s.fareCents });
  } else {
    const fare: PriceLine[] = [];
    const add = (n: number | undefined, unit: number | null | undefined, one: string, many: string) => {
      if (!n) return;
      if (!unit) fare.push({ label: `${plural(n, one, many)} (free)`, cents: 0, muted: true });
      else fare.push({ label: `${dollars(unit)} x ${plural(n, one, many)}`, cents: unit * n });
    };
    add(party.adults, s.adultUnitCents, "adult", "adults");
    add(party.children, s.childUnitCents, "child", "children");
    add(party.infants, s.infantUnitCents, "infant", "infants");
    // Seasonal or age-band prices that don't add up from the unit prices: one fare line.
    if (fare.reduce((n, l) => n + l.cents, 0) === s.fareCents) lines.push(...fare);
    else lines.push({ label: `Tour fare (${guestsLabel(b)})`, cents: s.fareCents });
  }

  const discount = s.discountCents ?? 0;
  if (discount > 0) {
    const promo = s.promo ?? null;
    const coupon = promo?.packagePromo
      ? { code: promo.packagePromo.code, cents: promo.packagePromo.promoDiscountCents ?? 0 }
      : promo?.packageDiscount
        ? { code: promo.code ?? undefined, cents: promo.promoDiscountCents ?? 0 }
        : null;
    if (coupon) {
      // A package price and a coupon on top of it.
      const pkgLabel = promo?.packageDiscount?.label ?? (promo?.packagePromo ? promo.code : null) ?? percentLabel(promo?.packageDiscount?.percent ?? promo?.percent, "package savings");
      const pkgCents = discount - coupon.cents;
      if (pkgCents > 0) lines.push({ label: pkgLabel || "Package savings", cents: -pkgCents });
      if (coupon.cents > 0) lines.push({ label: coupon.code ? `Coupon ${coupon.code}` : "Coupon", cents: -coupon.cents });
    } else if (promo?.appliesTo !== undefined && promo.code) {
      // A promo code the guest typed.
      lines.push({ label: promo.percent ? `Coupon ${promo.code} (${promo.percent}% off)` : `Coupon ${promo.code}`, cents: -discount });
    } else {
      lines.push({ label: promo?.code || percentLabel(promo?.percent, "off special offer"), cents: -discount });
    }
  }

  for (const a of s.addOns ?? []) {
    const qty = a.quantity || 1;
    lines.push({ label: qty > 1 ? `${a.name} x ${qty}` : a.name, cents: a.priceCents * qty });
  }
  if ((s.taxCents ?? 0) > 0) lines.push({ label: "Taxes", cents: s.taxCents! });

  // Staff changed the booking after it was priced (guests, date, price): the difference, so the lines add up.
  const sum = lines.reduce((n, l) => n + l.cents, 0);
  if (sum !== b.totalAmount) lines.push({ label: "Booking changes", cents: b.totalAmount - sum });
  return lines;
}

// --- Payment method -----------------------------------------------------------------------------

const OFFLINE_LABELS: Record<string, string> = {
  cash: "Cash",
  etransfer: "Interac e-Transfer",
  card_terminal: "Card (in person)",
  other: "Paid to Vista Chase",
};

const cardCache = new Map<string, { brand: string; last4: string } | null>();

/** "VISA •••• 3436" from Stripe, or the offline method; never holds the PDF up more than 3 s. */
async function paymentLabel(p: ReceiptBooking["payments"][number]): Promise<string> {
  if (p.provider === "offline") {
    const method = p.transactionId.match(/^offline_([a-z_]+)_[0-9a-f]+$/)?.[1];
    return (method && OFFLINE_LABELS[method]) || "Paid to Vista Chase";
  }
  if (p.provider !== "stripe") return "Card";
  let card = cardCache.get(p.transactionId);
  if (card === undefined) {
    const provider = getPaymentProvider();
    card = provider.name === "stripe" && provider.paymentCard
      ? await Promise.race([
          provider.paymentCard(p.transactionId).catch(() => null),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000).unref?.()),
        ])
      : null;
    if (card) cardCache.set(p.transactionId, card);
  }
  return card ? `${card.brand.toUpperCase()} •••• ${card.last4}` : "Card";
}

function paidAt(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  })
    .format(value)
    .replace(" at ", ", ");
}

// --- Thumbnail ----------------------------------------------------------------------------------

/** A local photo for the tour (the website's own /media photos), as JPEG bytes pdf-lib can embed. */
async function thumbnailFor(d: ReceiptBooking["tourDeparture"]): Promise<Buffer | null> {
  const slug = d.tour?.slug ?? "";
  const candidates = [
    d.tour?.featuredImage?.startsWith("/media/") ? d.tour.featuredImage : null,
    isShuttle(d) ? "/media/photos/moraine-lake-red-canoes.webp" : null,
    /icefield|jasper/.test(slug) ? "/media/photos/columbia-icefield-ice-explorer-card.webp" : null,
    "/media/photos/moraine-lake-perfect-reflection.webp",
    "/media/photos/lake-louise-boathouse.webp",
  ].filter((p): p is string => Boolean(p));
  for (const rel of candidates) {
    for (const dir of [MEDIA_DIR, path.resolve(process.cwd(), "media")]) {
      const file = path.join(dir, rel.replace(/^\/media\//, ""));
      if (!file.startsWith(dir) || !fs.existsSync(file)) continue;
      try {
        return await sharp(file).resize(240, 150, { fit: "cover" }).jpeg({ quality: 80 }).toBuffer();
      } catch {
        // next candidate
      }
    }
  }
  return null;
}

// --- Drawing ------------------------------------------------------------------------------------

function link(page: PDFPage, url: string, x: number, y: number, w: number, h: number) {
  const ctx = page.doc.context;
  const annot = ctx.register(
    ctx.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [x, y - 2, x + w, y + h],
      Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
    }),
  );
  page.node.addAnnot(annot);
}

/** A rounded box; `top` is its top edge in PDF coordinates. */
function box(page: PDFPage, x: number, top: number, w: number, h: number, r = 10) {
  const d = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
  page.drawSvgPath(d, { x, y: top, borderColor: BORDER, borderWidth: 0.9 });
}

/**
 * Puts the receipt page in front of the PDF's pages (index 0). `bookings` are the trip's days (one
 * for a single booking), `trip` its title and reference.
 */
export async function insertReceiptPage(pdf: PDFDocument, bookings: ReceiptBooking[], trip: { title: string; reference: string } | null) {
  const lead = bookings[0];
  const page = pdf.insertPage(0, A4);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  const margin = 56;
  const text = (value: string, x: number, y: number, size: number, font: PDFFont = regular, color = INK) =>
    page.drawText(safe(value), { x, y, size, font, color });
  const right = (value: string, xRight: number, y: number, size: number, font: PDFFont = regular, color = INK) =>
    text(value, xRight - font.widthOfTextAtSize(safe(value), size), y, size, font, color);
  const underlinedLink = (value: string, x: number, y: number, size: number, url: string) => {
    text(value, x, y, size, bold);
    const w = bold.widthOfTextAtSize(safe(value), size);
    page.drawLine({ start: { x, y: y - 1.5 }, end: { x: x + w, y: y - 1.5 }, thickness: 0.6, color: INK });
    link(page, url, x, y, w, size);
    return w;
  };

  const reference = trip?.reference ?? lead.bookingReference;
  const multi = bookings.length > 1;

  // Heading, with the brand on the right like Airbnb's logo.
  let y = height - 84;
  text("Your receipt from Vista Chase", margin, y, 20, bold);
  const emblem: PDFImage | null = await emblemFor(pdf);
  const word = "VISTA CHASE";
  const wordSize = 12;
  const wordW = bold.widthOfTextAtSize(word, wordSize);
  text(word, width - margin - wordW, y + 3, wordSize, bold, BRAND);
  if (emblem) {
    const h = 30;
    const w = (emblem.width / emblem.height) * h;
    page.drawImage(emblem, { x: width - margin - wordW - 6 - w, y: y - 6, width: w, height: h });
  }
  y -= 30;
  const issued = lead.createdAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: TZ });
  text(`Receipt ID: ${reference} · ${issued}`, margin, y, 9.5, regular, INK);
  const cancelled = bookings.every((b) => ["CANCELLED", "EXPIRED", "REFUNDED"].includes(b.status));
  const unpaid = bookings.some((b) => b.status === "PENDING_PAYMENT");
  if (cancelled || unpaid) {
    const label = cancelled ? "CANCELLED" : "AWAITING PAYMENT";
    right(label, width - margin, y, 9.5, bold, RED);
  }

  // Columns
  y -= 34;
  const gap = 18;
  const colW = (width - margin * 2 - gap) / 2;
  const leftX = margin;
  const rightX = margin + colW + gap;
  const pad = 22;
  const top = y;

  // ---- Left card: the tour ----
  let ly = top - pad - 12;
  const lx = leftX + pad;
  const lw = colW - pad * 2;
  const place = lead.pickupStop?.town?.trim() || "Banff";
  text(`${place} · Canadian Rockies`, lx, ly, 13, regular);
  ly -= 24;
  const title = trip?.title ?? experienceTitle(lead.tourDeparture);
  for (const line of wrap(title, bold, 10, lw)) {
    text(line, lx, ly, 10, bold);
    ly -= 13;
  }
  ly -= 6;
  page.drawLine({ start: { x: lx, y: ly }, end: { x: lx + lw, y: ly }, thickness: 0.8, color: BORDER });
  ly -= 22;

  const thumb = await thumbnailFor(lead.tourDeparture);
  const thumbW = 48;
  const thumbH = 30;
  const dateW = thumb ? lw - thumbW - 10 : lw;
  const thumbTop = ly + 10;
  const arrow = (x: number, yy: number) => {
    page.drawLine({ start: { x, y: yy + 3 }, end: { x: x + 12, y: yy + 3 }, thickness: 0.8, color: INK });
    page.drawLine({ start: { x: x + 12, y: yy + 3 }, end: { x: x + 9, y: yy + 5.5 }, thickness: 0.8, color: INK });
    page.drawLine({ start: { x: x + 12, y: yy + 3 }, end: { x: x + 9, y: yy + 0.5 }, thickness: 0.8, color: INK });
  };
  for (const [i, b] of bookings.entries()) {
    const d = b.tourDeparture;
    const { start, end } = startEnd(d);
    const day = `${multi ? `Day ${i + 1} · ` : ""}${shortDate(d.date)}`;
    const startLabel = `${day} · ${start ?? "Time to be confirmed"}`;
    text(startLabel, lx, ly, 9.5);
    let x = lx + regular.widthOfTextAtSize(safe(startLabel), 9.5) + 6;
    if (start && end) {
      const endLabel = `${end} (${zoneOn(d)})`;
      if (x + 18 + regular.widthOfTextAtSize(endLabel, 9.5) > lx + dateW) {
        ly -= 13;
        x = lx;
      }
      arrow(x, ly);
      text(endLabel, x + 18, ly, 9.5);
    } else if (start) {
      text(`(${zoneOn(d)})`, x, ly, 9.5);
    }
    ly -= 14;
    if (multi) {
      for (const line of wrap(experienceTitle(d), regular, 8, dateW)) {
        text(line, lx, ly, 8, regular, MUTED);
        ly -= 10;
      }
      ly -= 4;
    }
  }
  if (thumb) {
    const img = await pdf.embedJpg(thumb);
    page.drawImage(img, { x: lx + lw - thumbW, y: thumbTop - thumbH, width: thumbW, height: thumbH });
  }
  text(guestsLabel(lead).replace(/^./, (c) => c.toUpperCase()), lx, ly, 9.5);
  ly -= 22;
  text("Operated by Vista Chase", lx, ly, 7.5, regular, MUTED);
  ly -= 12;
  text(`Booking reference: ${reference}`, lx, ly, 7.5, regular, MUTED);
  ly -= 12;
  if (lead.voucherCode && !multi) {
    text(`Voucher code: ${lead.voucherCode}`, lx, ly, 7.5, regular, MUTED);
    ly -= 12;
  }
  underlinedLink("Go to booking details", lx, ly, 7.5, `${voucherLink(lead.bookingReference)}#manage`);
  ly -= 22;
  page.drawLine({ start: { x: lx, y: ly }, end: { x: lx + lw, y: ly }, thickness: 0.8, color: BORDER });
  ly -= 22;

  // Cancellation deadline: the first departure, by the booking's own rules (cancellation-policy.ts).
  const category = lead.tourDeparture.tour?.category ?? (isShuttle(lead.tourDeparture) ? "SHUTTLE" : undefined);
  const terms = cancellationTerms(category, multi && category === "PRIVATE");
  const firstStart = Math.min(...bookings.map((b) => getMountainTimeInstant(b.tourDeparture.date, b.tourDeparture.departureTime).getTime()));
  const cutoff = new Date(firstStart - terms.cutoffHours * 3600_000);
  const cutoffLabel = `${cutoff.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: TZ })}, ${new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hour: "numeric",
    minute: "2-digit",
  }).format(cutoff)} (${new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "short" }).formatToParts(cutoff).find((p) => p.type === "timeZoneName")?.value ?? "MT"})`;
  text("Cancellation policy", lx, ly, 7.5, bold);
  ly -= 11;
  const policy = cancelled
    ? "This booking has been cancelled."
    : terms.keepPercent > 0
      ? `Get an ${100 - terms.keepPercent}% refund if you cancel by ${cutoffLabel}. No refund after that.`
      : `Get a full refund if you cancel by ${cutoffLabel}.`;
  for (const line of wrap(policy, regular, 7.5, lw)) {
    text(line, lx, ly, 7.5, regular, MUTED);
    ly -= 10;
  }
  underlinedLink("Learn more", lx, ly, 7.5, `${siteUrl()}/privacy-policy-vista-chase`);
  ly -= pad;
  box(page, leftX, top, colW, top - ly);

  // Below the left card: help.
  let hy = ly - 30;
  text("Have a question?", lx, hy, 9.5, bold);
  hy -= 15;
  text("Call +1 (825) 734-9456 (6 a.m. - 9 p.m. MT) or", lx, hy, 9.5);
  hy -= 14;
  text("write to ", lx, hy, 9.5);
  underlinedLink("support@vistachase.com", lx + regular.widthOfTextAtSize("write to ", 9.5), hy, 9.5, "mailto:support@vistachase.com");
  hy -= 14;

  // ---- Right card: price breakdown ----
  const rx = rightX + pad;
  const rw = colW - pad * 2;
  const amountW = 62;
  let ry = top - pad - 12;
  text("Price breakdown", rx, ry, 13);
  ry -= 28;
  const lineRow = (label: string, amount: string, font: PDFFont = regular, color = INK, size = 9) => {
    const lines = wrap(label, font, size, rw - amountW - 6);
    right(amount, rx + rw, ry, size, font, color);
    for (const l of lines) {
      text(l, rx, ry, size, font, color);
      ry -= 12;
    }
    ry -= 8;
  };
  for (const [i, b] of bookings.entries()) {
    if (multi) {
      text(`Day ${i + 1} · ${shortDate(b.tourDeparture.date)}`, rx, ry, 8, bold, MUTED);
      ry -= 14;
    }
    for (const l of priceLines(b)) lineRow(l.label, dollars(l.cents), regular, l.muted ? MUTED : INK);
  }
  ry += 2;
  page.drawLine({ start: { x: rx, y: ry }, end: { x: rx + rw, y: ry }, thickness: 0.8, color: BORDER });
  ry -= 20;
  const currency = lead.currency;
  const total = bookings.reduce((n, b) => n + b.totalAmount, 0);
  lineRow(`Total (${currency})`, dollars(total), bold);
  ry -= pad - 8;
  box(page, rightX, top, colW, top - ry);

  // ---- Right card 2: payment ----
  const ptop = ry - 16;
  ry = ptop - pad - 12;
  text("Payment", rx, ry, 13);
  ry -= 28;
  const payments = bookings.flatMap((b) => b.payments).filter((p) => p.status === "SUCCEEDED" || p.status === "REFUNDED");
  // A package's two bookings share one card payment: one row per intent, with the amounts added.
  const grouped = new Map<string, { p: (typeof payments)[number]; amount: number }>();
  for (const p of payments.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const key = `${p.transactionId.split(":")[0]}|${p.status}`;
    const g = grouped.get(key);
    if (g) g.amount += p.amount;
    else grouped.set(key, { p, amount: p.amount });
  }
  let paid = 0;
  let refunded = 0;
  if (grouped.size === 0) {
    text(unpaid ? "No payment received yet." : "No payment recorded.", rx, ry, 9, regular, MUTED);
    ry -= 20;
  }
  for (const { p, amount } of grouped.values()) {
    const label = await paymentLabel(p);
    const kind = p.kind === "DEPOSIT" ? " (deposit)" : p.kind === "BALANCE" ? " (balance)" : "";
    text(`${label}${kind}${p.status === "REFUNDED" ? " - refunded" : ""}`, rx, ry, 9);
    right(dollars(amount), rx + rw, ry, 9);
    ry -= 12;
    text(paidAt(p.createdAt), rx, ry, 7, regular, MUTED);
    ry -= 18;
    if (p.status === "SUCCEEDED") paid += amount;
    else refunded += amount;
  }
  ry += 4;
  page.drawLine({ start: { x: rx, y: ry }, end: { x: rx + rw, y: ry }, thickness: 0.8, color: BORDER });
  ry -= 20;
  lineRow(`Amount paid (${currency})`, dollars(paid), bold);
  if (refunded > 0) lineRow(`Refunded (${currency})`, dollars(refunded), regular, MUTED);
  const balance = total - paid;
  if (!cancelled && balance > 0 && grouped.size > 0) {
    const due = bookings.find((b) => b.balanceDueAt)?.balanceDueAt;
    const dueLabel = due ? ` by ${due.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: TZ })}` : "";
    lineRow(`Balance due${dueLabel}`, dollars(balance), bold, RED);
  }
  ry -= pad - 8;
  box(page, rightX, ptop, colW, ptop - ry);

  // Footer
  const note = "Your ticket with the QR code, pickup details and full itinerary are on the next pages.";
  const footY = Math.min(hy, ry) - 36;
  if (footY > 80) {
    page.drawLine({ start: { x: margin, y: footY + 18 }, end: { x: width - margin, y: footY + 18 }, thickness: 0.6, color: BORDER });
    text(note, margin, footY, 9, regular, MUTED);
  }
  page.drawRectangle({ x: 0, y: 0, width, height: 6, color: GOLD });
  text(`Issued ${new Date().toISOString().slice(0, 10)} - vistachase.com`, margin, 32, 8, regular, MUTED);
}
