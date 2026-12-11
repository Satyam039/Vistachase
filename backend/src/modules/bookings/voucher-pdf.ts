// The voucher as a real PDF file (GET /api/bookings/voucher.pdf). The voucher page's Print button
// relies on the browser's print dialog, which in-app browsers (Gmail, WhatsApp, Instagram) don't
// have, so guests got nothing they could open. This file is built on the server with pdf-lib's
// standard fonts: one A4 page, the QR code staff scan at check-in, and the facts the guide needs.
// Both PDFs open with a receipt page (receipt-pdf.ts: tour, times, price breakdown, payment).

import { airportTransferSummary } from "@/modules/bookings/airport-transfer";
import { activitiesSummary } from "@/modules/bookings/package-activities";
import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { MEDIA_DIR } from "@/modules/media/media.repository";
import QRCode from "qrcode";
import { checkinLink, siteUrl } from "@/lib/security/signed-links";
import { formatDateOnly, formatTimeOfDay, getMountainTimeInstant } from "@/lib/utils/time";
import { cancellationTerms } from "@/modules/bookings/cancellation-policy";
import { paidCents, paymentSummary } from "@/modules/bookings/deposit";
import type { getBookingByReference } from "@/modules/bookings/booking.repository";
import { bookingItinerary, experienceTitle } from "@/modules/bookings/tour-itinerary";
import { resolveShuttlePickupTime } from "@/modules/shuttles/shuttle-timing";
import { clockRange, shuttleDepartureForTime } from "@site/shuttleSchedule";
import { insertReceiptPage } from "@/modules/bookings/receipt-pdf";

function formatAlbertaDeadline(date: Date, departureTime: Date | null, cutoffHours: number): string {
  const startsAt = getMountainTimeInstant(date, departureTime ?? new Date("1970-01-01T08:00:00Z"));
  const cutoff = new Date(startsAt.getTime() - cutoffHours * 3600_000);
  const dateStr = cutoff.toLocaleDateString("en-CA", { timeZone: "America/Edmonton", weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const timeStr = new Intl.DateTimeFormat("en-US", { timeZone: "America/Edmonton", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(cutoff);
  return `${dateStr} at ${timeStr}`;
}

type VoucherBooking = NonNullable<Awaited<ReturnType<typeof getBookingByReference>>>;

const INK = rgb(0.11, 0.12, 0.14);
const MUTED = rgb(0.4, 0.43, 0.47);
const OCEAN = rgb(0.145, 0.467, 0.502);
const RULE = rgb(0.86, 0.87, 0.88);
const RED = rgb(0.7, 0.11, 0.11);

// Characters the standard (WinAnsi) fonts can draw beyond Latin-1; anything else becomes "?".
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
export const safe = (text: string) =>
  Array.from(text.replace(/[\r\n\t]+/g, " "))
    .map((c) => (c.charCodeAt(0) <= 0xff && c.charCodeAt(0) >= 0x20 ? c : WIN_ANSI_EXTRA.has(c) ? c : c === "→" ? "->" : "?"))
    .join("");

const money = (cents: number, currency: string) =>
  `$${(cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

// The gold horse emblem drawn on the right of the header band (backend/media/brand).
let emblemBytes: Buffer | null | undefined;
function emblemPng(): Buffer | null {
  if (emblemBytes !== undefined) return emblemBytes;
  emblemBytes = null;
  for (const dir of [path.join(MEDIA_DIR, "brand"), path.resolve(process.cwd(), "media", "brand")]) {
    try {
      emblemBytes = fs.readFileSync(path.join(dir, "horse-emblem-gold.png"));
      break;
    } catch {
      // try the next folder; without the file the band simply has no emblem
    }
  }
  return emblemBytes;
}

const emblems = new WeakMap<PDFDocument, PDFImage | null>();
export async function emblemFor(pdf: PDFDocument): Promise<PDFImage | null> {
  if (!emblems.has(pdf)) {
    const bytes = emblemPng();
    emblems.set(pdf, bytes ? await pdf.embedPng(bytes) : null);
  }
  return emblems.get(pdf) ?? null;
}

export const BAND = 92;
/** The dark header band: VISTA CHASE and a subtitle on the left, the gold horse on the right. */
export function drawBand(page: PDFPage, emblem: PDFImage | null, bold: PDFFont, regular: PDFFont, subtitle: string, margin: number) {
  const { width, height } = page.getSize();
  page.drawRectangle({ x: 0, y: height - BAND, width, height: BAND, color: rgb(0.047, 0.122, 0.129) });
  page.drawText("VISTA CHASE", { x: margin, y: height - 50, size: 20, font: bold, color: rgb(1, 1, 1) });
  page.drawText(safe(subtitle), { x: margin, y: height - 70, size: 10, font: regular, color: rgb(0.8, 0.84, 0.85) });
  if (emblem) {
    const h = 58;
    const w = (emblem.width / emblem.height) * h;
    page.drawImage(emblem, { x: width - margin - w, y: height - BAND + (BAND - h) / 2, width: w, height: h });
  }
}

/** Stored time of day, or "08:30" (a booking's pickup time), → "8:30 AM" */
function clock(value: Date | string | null | undefined) {
  const hhmm = typeof value === "string" ? value : formatTimeOfDay(value);
  if (!hhmm) return null;
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h)) return hhmm;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Stored date → "Tuesday, June 1, 2027" (the stored value is the local Rockies date). */
function longDate(value: Date) {
  return new Date(`${formatDateOnly(value)}T12:00:00Z`).toLocaleDateString("en-CA", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Splits text into lines no wider than `width` points. */
export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of safe(text).split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function qrPng(booking: VoucherBooking): Promise<Uint8Array> {
  const stored = booking.qrCodeUrl?.match(/^data:image\/png;base64,(.+)$/)?.[1];
  if (stored) return Buffer.from(stored, "base64");
  return QRCode.toBuffer(checkinLink(booking.bookingReference), { margin: 1, width: 300 });
}

export async function voucherPdf(booking: VoucherBooking): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Vista Chase voucher ${booking.bookingReference}`);
  pdf.setAuthor("Vista Chase");
  pdf.setCreator("vistachase.com");
  await addVoucherPage(pdf, booking);
  await insertReceiptPage(pdf, [booking], null);
  return pdf.save();
}

/**
 * One A4 voucher page for a booking; `dayLabel` ("Day 2 of 3 · Two-Day Rockies Explorer") for trips.
 * With the booking's itinerary (tour-itinerary.ts: the website's current itinerary for exactly what
 * was booked), set smaller when it is long so the voucher stays one page.
 */
export async function addVoucherPage(pdf: PDFDocument, booking: VoucherBooking, dayLabel?: string, options: { itinerary?: boolean } = {}) {
  const departure = booking.tourDeparture;
  const title = experienceTitle(departure);
  let page: PDFPage = pdf.addPage([595.28, 841.89]); // A4
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  const margin = 48;
  const inner = width - margin * 2;

  const text = (value: string, x: number, y: number, size: number, font = regular, color = INK) =>
    page.drawText(safe(value), { x, y, size, font, color });

  // Header band
  drawBand(page, await emblemFor(pdf), bold, regular, "Canadian Rockies tours & shuttles - booking voucher", margin);

  let y = height - 130;
  const cancelled = booking.status === "CANCELLED" || booking.status === "EXPIRED" || booking.status === "REFUNDED";
  const status = cancelled
    ? "CANCELLED - this voucher is no longer valid"
    : booking.status === "PENDING_PAYMENT"
      ? "AWAITING PAYMENT - not valid until payment is confirmed"
      : "CONFIRMED";
  text(status, margin, y, 11, bold, cancelled || booking.status === "PENDING_PAYMENT" ? RED : OCEAN);
  y -= 26;
  if (dayLabel) {
    text(dayLabel.toUpperCase(), margin, y, 9, bold, MUTED);
    y -= 20;
  }

  // Title (wrapped beside the QR code)
  const qrSize = 132;
  const textWidth = inner - qrSize - 24;
  const qrTop = y + 14;
  for (const line of wrap(title, bold, 20, textWidth)) {
    text(line, margin, y, 20, bold);
    y -= 25;
  }
  y -= 4;
  text("Booking reference", margin, y, 9, regular, MUTED);
  y -= 16;
  text(booking.bookingReference, margin, y, 16, bold);
  y -= 20;
  if (booking.voucherCode) {
    text(`Voucher code  ${booking.voucherCode}`, margin, y, 10, regular, MUTED);
    y -= 14;
  }

  const qr = await pdf.embedPng(await qrPng(booking));
  page.drawImage(qr, { x: width - margin - qrSize, y: qrTop - qrSize, width: qrSize, height: qrSize });
  const scan = "Staff scan at check-in";
  text(scan, width - margin - qrSize / 2 - regular.widthOfTextAtSize(scan, 8) / 2, qrTop - qrSize - 12, 8, regular, MUTED);
  y = Math.min(y, qrTop - qrSize - 28);

  const rule = () => {
    page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.8, color: RULE });
    y -= 20;
  };
  const row = (name: string, value: string | null | undefined) => {
    if (!value) return;
    text(name.toUpperCase(), margin, y, 8, bold, MUTED);
    for (const line of wrap(value, regular, 11, inner - 130)) {
      text(line, margin + 130, y, 11);
      y -= 15;
    }
    y -= 5;
  };

  rule();
  const guests =
    [
      booking.adultsCount ? `${booking.adultsCount} adult${booking.adultsCount === 1 ? "" : "s"}` : null,
      booking.childrenCount ? `${booking.childrenCount} child${booking.childrenCount === 1 ? "" : "ren"}` : null,
      booking.infantsCount ? `${booking.infantsCount} infant${booking.infantsCount === 1 ? "" : "s"}` : null,
    ]
      .filter(Boolean)
      .join(", ") || `${booking.totalSeats} guest${booking.totalSeats === 1 ? "" : "s"}`;
  const stop = booking.pickupStop;
  const pickupPlace = stop?.name || booking.pickupCustomText || null;
  const isShuttle = Boolean(
    departure.shuttleRouteId ||
    departure.shuttleRoute ||
    departure.tour?.category === "SHUTTLE" ||
    departure.tour?.slug?.includes("shuttle"),
  );
  const shuttleDep = isShuttle ? shuttleDepartureForTime(formatTimeOfDay(departure.departureTime)) : undefined;
  const pickupTime = resolveShuttlePickupTime({
    departureTime: formatTimeOfDay(departure.departureTime),
    town: stop?.town,
    stopName: stop?.name,
    customText: booking.pickupCustomText,
    storedPickupTime: booking.pickupTime,
    isShuttle,
  });
  const deadlineLabel = formatAlbertaDeadline(
    departure.date,
    departure.departureTime,
    cancellationTerms(departure.tour?.category ?? (isShuttle ? "SHUTTLE" : undefined)).cutoffHours,
  );
  row("Date", longDate(departure.date));
  row(
    shuttleDep ? "Departure" : "Departs",
    shuttleDep ? `Departure ${shuttleDep.number} (${clock(departure.departureTime) ?? "To be confirmed"})` : clock(departure.departureTime) ?? "To be confirmed",
  );
  row(
    "Returns (approx.)",
    shuttleDep
      ? `Samson Mall ${clock(shuttleDep.returnSamson)}, Banff ${clock(shuttleDep.returnBanff)}, Canmore ${clock(shuttleDep.returnCanmore)}`
      : clock(departure.returnTime),
  );
  if (shuttleDep) {
    row("Lake meeting times", `Moraine Lake ${clockRange(shuttleDep.moraine)} · Lake Louise ${clockRange(shuttleDep.louise)}`);
  }
  row(
    "Pickup",
    pickupTime
      ? `${clock(pickupTime)} MT ${pickupPlace ? `at ${pickupPlace}` : "(place to be confirmed by email)"}`
      : (pickupPlace ?? "To be confirmed by email"),
  );
  row("Pickup address", stop ? [stop.address, stop.town].filter(Boolean).join(", ") : null);
  row("Pickup notes", stop?.instructions);
  row("Free cancel until", deadlineLabel);
  row("Lead guest", booking.customerName);
  row("Guests", guests);
  row("Add-ons", booking.items.some((i) => i.price >= 0) ? booking.items.filter((i) => i.price >= 0).map((i) => (i.quantity > 1 ? `${i.name} x${i.quantity}` : i.name)).join(", ") : null);
  row("Airport transfer", airportTransferSummary(booking.priceSnapshot));
  row("Add-on activities", activitiesSummary(booking.priceSnapshot));
  row(
    "Requests & child seats",
    booking.specialRequests
      ? `${booking.specialRequests} (requires advance team confirmation)`
      : "None requested (complimentary child seats/boosters require advance confirmation)",
  );
  if (
    booking.status === "CONFIRMED" &&
    booking.trackingToken &&
    booking.trackingTokenExpiresAt &&
    booking.trackingTokenExpiresAt > new Date()
  ) {
    row("Live tracking", `${siteUrl()}/track/${booking.trackingToken}`);
  }

  rule();
  const summary = paymentSummary(booking, booking.payments);
  row("Total", money(booking.totalAmount, booking.currency));
  if (summary.paymentPlan === "DEPOSIT") {
    row("Paid so far", money(Math.round(summary.amountPaid * 100), booking.currency));
    if (summary.balanceDue > 0) {
      const due = summary.balanceDueAt
        ? ` by ${summary.balanceDueAt.toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Edmonton" })}`
        : "";
      row("Balance due", `${money(Math.round(summary.balanceDue * 100), booking.currency)}${due} (pay it from your voucher page)`);
    } else {
      row("Balance due", "Nothing - paid in full");
    }
  } else if (!cancelled) {
    const paid = paidCents(booking.payments);
    row("Payment", paid >= booking.totalAmount ? "Paid in full" : `${money(booking.totalAmount - paid, booking.currency)} still to pay`);
  }

  // The tour's itinerary, on this same page: the voucher is always one page, so a long itinerary
  // is set smaller rather than moved to a second page. Left out inside the emailed itinerary PDF,
  // whose page already lists it.
  const result = options.itinerary === false ? null : bookingItinerary(booking);
  if (result && !result.ok) {
    rule();
    text("Your itinerary", margin, y, 11, bold);
    y -= 16;
    for (const line of wrap(result.guestNote, regular, 10, inner)) {
      text(line, margin, y, 10, regular, MUTED);
      y -= 13;
    }
    y -= 6;
  }
  const plan = result?.ok ? result.itinerary : null;
  if (plan) {
    const timeWidth = 96;
    // The day's timeline, then each stop ("Lake Louise: about 1 hour…"), in one list.
    const rows = [...plan.steps, ...plan.stops.map((st) => ({ time: "", text: `${st.name}: ${st.text}` }))];
    const fit = [
      { size: 10, lead: 13, gap: 5 },
      { size: 9, lead: 11, gap: 3 },
      { size: 8, lead: 10, gap: 2 },
      { size: 7, lead: 8.5, gap: 1 },
    ].map((f) => ({ ...f, lines: rows.map((step) => wrap(step.text, regular, f.size, inner - timeWidth)) }));
    const extra = (plan.heading ? 14 : 0) + (plan.duration ? 14 : 0);
    const neededFor = (f: (typeof fit)[number]) => 38 + extra + f.lines.reduce((n, l) => n + l.length * f.lead + f.gap, 0) + 16;
    // Room above "On the day", "Need help?" and the footer (about 150pt).
    const f = fit.find((option) => y - neededFor(option) >= 150) ?? fit[fit.length - 1];
    rule();
    text("Your itinerary", margin, y, 11, bold);
    y -= 16;
    if (plan.heading) {
      text(plan.heading, margin, y, Math.min(10, f.size + 1), bold, OCEAN);
      y -= 14;
    }
    if (plan.duration) {
      text(`Duration: ${plan.duration}`, margin, y, Math.min(9.5, f.size), regular, MUTED);
      y -= 14;
    }
    for (const [i, step] of rows.entries()) {
      if (step.time) text(step.time, margin, y, Math.min(9, f.size), bold, OCEAN);
      for (const line of f.lines[i]) {
        text(line, margin + timeWidth, y, f.size);
        y -= f.lead;
      }
      y -= f.gap;
    }
    text("Stops, their order and timings can change with the season, weather and road conditions.", margin, y, Math.min(9, f.size), regular, MUTED);
    y -= 16;
  }

  // A very long itinerary can leave no room for "On the day" above the footer: it goes on a new page.
  if (y < 150) {
    text(`Issued ${new Date().toISOString().slice(0, 10)} - vistachase.com`, margin, 32, 8, regular, MUTED);
    page = pdf.addPage([595.28, 841.89]);
    drawBand(page, await emblemFor(pdf), bold, regular, `Canadian Rockies tours & shuttles - ${booking.bookingReference} (continued)`, margin);
    y = height - 130;
  }
  rule();
  text("On the day", margin, y, 11, bold);
  y -= 16;
  for (const line of [
    "Be at your pickup 10 minutes early and show this voucher to your driver or guide, printed or on your phone.",
    "Your cancellation terms, and the button to cancel, are on your voucher page and in My trips.",
  ].flatMap((l) => wrap(l, regular, 10, inner))) {
    text(line, margin, y, 10, regular, MUTED);
    y -= 14;
  }
  y -= 10;
  text("Need help?", margin, y, 11, bold);
  y -= 16;
  text("+1 (825) 734-9456 (6 a.m. - 9 p.m. MT)   support@vistachase.com", margin, y, 10, regular, MUTED);

  text(`Issued ${new Date().toISOString().slice(0, 10)} - vistachase.com`, margin, 32, 8, regular, MUTED);
}

/**
 * The PDF attached to the confirmation email: a receipt page first (receipt-pdf.ts), then one page with the reference, booking date, guest,
 * every day of the trip with times, pickup and itinerary, payment, contact, and each day's
 * check-in QR code. A single booking always fits one page; a long multi-day trip continues on a
 * second page only when it can't fit.
 */
export async function itineraryPdf(bookings: VoucherBooking[], trip: { title: string; reference: string } | null, options: { updated?: boolean } = {}): Promise<Uint8Array> {
  const lead = bookings[0];
  const pdf = await PDFDocument.create();
  const reference = trip?.reference ?? lead.bookingReference;
  pdf.setTitle(`Vista Chase itinerary ${reference}`);
  pdf.setAuthor("Vista Chase");
  pdf.setCreator("vistachase.com");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const margin = 48;

  let page = pdf.addPage([595.28, 841.89]);
  const { width, height } = page.getSize();
  const inner = width - margin * 2;
  let y = 0;
  const text = (value: string, x: number, at: number, size: number, font = regular, color = INK) => page.drawText(safe(value), { x, y: at, size, font, color });
  const emblem = await emblemFor(pdf);
  const header = (subtitle: string) => {
    drawBand(page, emblem, bold, regular, subtitle, margin);
    y = height - 122;
  };
  // A new page when the next block wouldn't fit above the footer.
  const room = (needed: number) => {
    if (y - needed > 46) return; // the footer line sits at 32pt
    page = pdf.addPage([595.28, 841.89]);
    header(`Canadian Rockies tours & shuttles - ${reference} (continued)`);
  };
  const rule = () => {
    room(24);
    page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: 0.8, color: RULE });
    y -= 15;
  };
  const heading = (value: string) => {
    room(34);
    text(value, margin, y, 12, bold);
    y -= 18;
  };
  const row = (name: string, value: string | null | undefined, width_ = inner - 130) => {
    if (!value) return;
    const lines = wrap(value, regular, 10, width_);
    room(lines.length * 13 + 3);
    text(name.toUpperCase(), margin, y, 8, bold, MUTED);
    for (const line of lines) {
      text(line, margin + 130, y, 10);
      y -= 13;
    }
    y -= 2;
  };
  // Each day's check-in QR code, drawn at the right of its block (staff scan it at pickup), so the
  // whole booking fits on one page without separate voucher pages.
  const qrs = await Promise.all(bookings.map(async (b) => pdf.embedPng(await qrPng(b))));
  const qrCode = (i: number, top: number, size: number) => {
    const b = bookings[i];
    page.drawImage(qrs[i], { x: width - margin - size, y: top - size, width: size, height: size });
    const caption = b.voucherCode ? `Voucher ${b.voucherCode}` : "Scan at check-in";
    const capSize = 7.5;
    text(caption, width - margin - size / 2 - regular.widthOfTextAtSize(safe(caption), capSize) / 2, top - size - 10, capSize, regular, MUTED);
  };

  header(options.updated ? "Canadian Rockies tours & shuttles - UPDATED ticket (new date)" : "Canadian Rockies tours & shuttles - itinerary and voucher");
  const allConfirmed = bookings.every((b) => b.status === "CONFIRMED" || b.status === "COMPLETED");
  const single = bookings.length === 1;
  const qrSize = 112;
  const titleTop = y + 12;
  const titleWidth = single ? inner - qrSize - 24 : inner;
  text(allConfirmed ? (options.updated ? "CONFIRMED - TOUR TICKET (UPDATED)" : "CONFIRMED") : "NOT CONFIRMED - see the status of each day below", margin, y, 11, bold, allConfirmed ? OCEAN : RED);
  y -= 26;
  const title = trip?.title ?? experienceTitle(lead.tourDeparture);
  for (const line of wrap(title, bold, 19, titleWidth)) {
    text(line, margin, y, 19, bold);
    y -= 23;
  }
  if (bookings.length > 1) {
    text(`${bookings.length}-day trip, ${longDate(lead.tourDeparture.date)} to ${longDate(bookings[bookings.length - 1].tourDeparture.date)}`, margin, y, 11, regular, MUTED);
    y -= 20;
  }
  text("Booking reference", margin, y, 9, regular, MUTED);
  y -= 15;
  text(reference, margin, y, 15, bold);
  y -= 20;
  if (single) {
    qrCode(0, titleTop, qrSize);
    y = Math.min(y, titleTop - qrSize - 22);
  }

  rule();
  const booked = lead.createdAt.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "America/Edmonton" });
  const guests =
    [
      lead.adultsCount ? `${lead.adultsCount} adult${lead.adultsCount === 1 ? "" : "s"}` : null,
      lead.childrenCount ? `${lead.childrenCount} child${lead.childrenCount === 1 ? "" : "ren"}` : null,
      lead.infantsCount ? `${lead.infantsCount} infant${lead.infantsCount === 1 ? "" : "s"}` : null,
    ]
      .filter(Boolean)
      .join(", ") || `${lead.totalSeats} guest${lead.totalSeats === 1 ? "" : "s"}`;
  row("Booked on", booked);
  row("Lead guest", lead.customerName);
  row("Contact", [lead.customerEmail, lead.customerPhone].filter(Boolean).join(" · "));
  row("Guests", guests);
  row("Airport transfer", bookings.map((b) => airportTransferSummary(b.priceSnapshot)).find(Boolean) ?? null);
  row("Add-on activities", bookings.map((b) => activitiesSummary(b.priceSnapshot)).find(Boolean) ?? null);
  row(
    "Requests & child seats",
    lead.specialRequests
      ? `${lead.specialRequests} (requires advance team confirmation)`
      : "None requested (complimentary child seats/boosters require advance confirmation)",
  );
  // The earliest day's stored date and time (passing the instant itself read it as UTC wall time).
  const first = bookings.reduce<VoucherBooking | null>((min, b) => {
    const at = (x: VoucherBooking) => getMountainTimeInstant(x.tourDeparture.date, x.tourDeparture.departureTime ?? new Date("1970-01-01T08:00:00Z")).getTime();
    return !min || at(b) < at(min) ? b : min;
  }, null);
  if (first) {
    const terms = cancellationTerms(lead.tourDeparture.tour?.category, bookings.length > 1 && lead.tourDeparture.tour?.category === "PRIVATE");
    row("Free cancel until", formatAlbertaDeadline(first.tourDeparture.date, first.tourDeparture.departureTime, terms.cutoffHours));
  }

  rule();
  heading(bookings.length > 1 ? "Your days" : "Your tour");
  for (const [i, b] of bookings.entries()) {
    const d = b.tourDeparture;
    const name = experienceTitle(d);
    const dayQr = single ? 0 : 76;
    room(dayQr ? dayQr + 30 : 90);
    const dayTop = y + 10;
    text(bookings.length > 1 ? `Day ${i + 1} - ${longDate(d.date)}` : longDate(d.date), margin, y, 11, bold, OCEAN);
    y -= 16;
    for (const line of wrap(name, bold, 11, inner - (dayQr ? dayQr + 16 : 0))) {
      text(line, margin, y, 11, bold);
      y -= 14;
    }
    y -= 3;
    if (dayQr) qrCode(i, dayTop, dayQr);
    const beside = dayQr ? inner - 130 - dayQr - 16 : inner - 130;
    const stop = b.pickupStop;
    const place = stop?.name || b.pickupCustomText || null;
    const isShuttle = Boolean(
      d.shuttleRouteId ||
      d.shuttleRoute ||
      d.tour?.category === "SHUTTLE" ||
      d.tour?.slug?.includes("shuttle"),
    );
    const shuttleDep = isShuttle ? shuttleDepartureForTime(formatTimeOfDay(d.departureTime)) : undefined;
    const pickupTime = resolveShuttlePickupTime({
      departureTime: formatTimeOfDay(d.departureTime),
      town: stop?.town,
      stopName: stop?.name,
      customText: b.pickupCustomText,
      storedPickupTime: b.pickupTime,
      isShuttle,
    });
    row(
      shuttleDep ? "Departure" : "Departs",
      shuttleDep ? `Departure ${shuttleDep.number} (${clock(d.departureTime) ?? "To be confirmed"})` : clock(d.departureTime) ?? "To be confirmed",
      beside,
    );
    row(
      "Returns (approx.)",
      shuttleDep
        ? `Samson Mall ${clock(shuttleDep.returnSamson)}, Banff ${clock(shuttleDep.returnBanff)}, Canmore ${clock(shuttleDep.returnCanmore)}`
        : clock(d.returnTime),
      beside,
    );
    if (shuttleDep) {
      row("Lake meeting times", `Moraine Lake ${clockRange(shuttleDep.moraine)} · Lake Louise ${clockRange(shuttleDep.louise)}`, beside);
    }
    row("Pickup", pickupTime ? `${clock(pickupTime)} MT${place ? ` at ${place}` : ""}` : (place ?? "To be confirmed by email"), beside);
    row("Pickup address", stop ? [stop.address, stop.town].filter(Boolean).join(", ") : null, beside);
    if (bookings.length > 1) row("Day reference", b.bookingReference, beside);
    if (!(b.status === "CONFIRMED" || b.status === "COMPLETED")) row("Status", b.status.replace(/_/g, " ").toLowerCase(), beside);
    if (dayQr) y = Math.min(y, dayTop - dayQr - 20); // below the QR code and its caption
    // The website's current itinerary for exactly this booking (tour-itinerary.ts); when there is
    // none to send, the guest is told the team will confirm it (staff get a flag).
    const result = bookingItinerary(b);
    y -= 3;
    room(40);
    text("ITINERARY", margin, y, 8, bold, MUTED);
    y -= 14;
    if (!result.ok) {
      for (const line of wrap(result.guestNote, regular, 9.5, inner)) {
        room(13);
        text(line, margin, y, 9.5, regular, MUTED);
        y -= 12;
      }
      y -= 3;
    } else {
      const plan = result.itinerary;
      if (plan.heading) {
        for (const line of wrap(plan.heading, bold, 10, inner)) {
          room(14);
          text(line, margin, y, 10, bold, OCEAN);
          y -= 13;
        }
        y -= 2;
      }
      if (plan.duration) {
        room(14);
        text("Duration", margin, y, 8.5, bold, OCEAN);
        text(plan.duration, margin + 96, y, 9.5);
        y -= 15;
      }
      for (const step of plan.steps) {
        const lines = wrap(step.text, regular, 9, inner - 96);
        room(lines.length * 11 + 3);
        if (step.time) text(step.time, margin, y, 8.5, bold, OCEAN);
        for (const line of lines) {
          text(line, margin + 96, y, 9);
          y -= 11;
        }
        y -= 2;
      }
      if (plan.stops.length) {
        y -= 2;
        room(28);
        text("STOP BY STOP", margin, y, 8, bold, MUTED);
        y -= 13;
        for (const st of plan.stops) {
          const nameLines = wrap(st.name, bold, 8.5, 140);
          const lines = wrap(st.text, regular, 8.5, inner - 150);
          const rowsNeeded = Math.max(nameLines.length, lines.length);
          room(rowsNeeded * 10 + 2);
          nameLines.forEach((line, k) => text(line, margin, y - k * 10, 8.5, bold));
          lines.forEach((line, k) => text(line, margin + 150, y - k * 10, 8.5));
          y -= rowsNeeded * 10 + 2;
        }
      }
      if (plan.notes.length) {
        y -= 2;
        room(28);
        text("GOOD TO KNOW", margin, y, 8, bold, MUTED);
        y -= 13;
        for (const note of plan.notes) {
          const lines = wrap(`- ${note}`, regular, 8, inner);
          room(lines.length * 9.5 + 1);
          for (const line of lines) {
            text(line, margin, y, 8, regular, MUTED);
            y -= 9.5;
          }
          y -= 1;
        }
      }
    }
    y -= 4;
  }

  // Payment on one line, so a single tour with its full itinerary still fits one page.
  rule();
  const currency = lead.currency;
  const total = bookings.reduce((n, b) => n + b.totalAmount, 0);
  const paid = bookings.reduce((n, b) => n + paidCents(b.payments), 0);
  const deposit = bookings.find((b) => b.paymentPlan === "DEPOSIT" && b.balanceDueAt);
  row(
    "Payment",
    `Total ${money(total, currency)} · Paid ${money(Math.min(paid, total), currency)} · ${
      paid >= total
        ? "Nothing due - paid in full"
        : `Balance due ${money(total - paid, currency)}${deposit?.balanceDueAt ? ` by ${deposit.balanceDueAt.toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Edmonton" })}` : ""} (pay it from your voucher page)`
    }`,
  );

  rule();
  heading("On the day");
  for (const line of [
    "Be at your pickup 10 minutes early and show this page to your guide, printed or on your phone: staff scan the QR code" + (single ? "" : " for that day") + " at check-in.",
    "Cancellation terms and the cancel button are on your voucher page and in My trips.",
  ].flatMap((l) => wrap(l, regular, 9.5, inner))) {
    room(14);
    text(line, margin, y, 9.5, regular, MUTED);
    y -= 13;
  }
  y -= 5;
  room(16);
  text("Need help?", margin, y, 10, bold);
  text("+1 (825) 734-9456 (6 a.m. - 9 p.m. MT)   support@vistachase.com", margin + bold.widthOfTextAtSize("Need help?  ", 10), y, 10, regular, MUTED);
  for (const p of pdf.getPages()) p.drawText(safe(`Issued ${new Date().toISOString().slice(0, 10)} - vistachase.com`), { x: margin, y: 32, size: 8, font: regular, color: MUTED });
  await insertReceiptPage(pdf, bookings, trip);
  return pdf.save();
}
