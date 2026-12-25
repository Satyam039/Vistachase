// Website bookings → Bókun, with Bókun's two-step checkout for payments taken elsewhere (Stripe).
// bokun-sync.ts runs both steps right after the booking is confirmed on this site:
//
//   1. reserve   POST /checkout.json/options/booking-request, then POST /checkout.json/submit with
//                RESERVE_FOR_EXTERNAL_PAYMENT. Bókun holds the seats and returns a confirmation code.
//   2. confirm   POST /checkout.json/confirm-reserved/{code} with the amount the guest paid us.
//   or abort     POST /booking.json/{code}/abort-reserved when the booking was cancelled in between.
//   cancel       POST /booking.json/cancel-booking/{code} when a confirmed booking is cancelled
//                (the refund is made through Stripe, not Bókun).
//
// The slot (startTimeId, rateId) and the passenger categories are read from Bókun at reservation
// time, so a booking always uses Bókun's current IDs and seat count.

import { BokunApiError } from "@/modules/bokun/bokun.client";
import { toE164 } from "@/lib/utils/phone-country";
import type { BokunApi } from "@/modules/bokun/config";

/** One start of a Bókun product (GET /activity.json/{id}/availabilities). */
export interface BokunAvailability {
  /** Epoch ms of the day (UTC midnight). */
  date: number;
  startTime?: string;
  startTimeId?: number;
  /** Seats Bókun still sells. */
  availabilityCount?: number;
  bookedParticipants?: number;
  soldOut?: boolean;
  unavailable?: boolean;
  defaultRateId?: number;
  rates?: { id: number; title?: string; pricedPerPerson?: boolean; maxPerBooking?: number | null }[];
  /**
   * The prices Bókun has for each rate on this start. A rate missing here (or a passenger category
   * with no price for the party's size) makes Bókun refuse the booking: "Price not found".
   */
  pricesByRate?: {
    activityRateId: number;
    pricePerBooking?: unknown;
    pricePerCategoryUnit?: { id: number; minParticipantsRequired?: number | null; maxParticipantsRequired?: number | null }[];
  }[];
}

/** A Bókun passenger category (pricingCategories on GET /activity.json/{id}). */
export interface BokunCategory {
  id: number;
  title: string;
}

/** One answer Bókun refused: `reason` INVALID or MISSING, `path` a JSON pointer into our request. */
export interface BokunAnswerError {
  reason: string;
  path?: string;
  questionId?: string;
}

/**
 * The answers Bókun refused, from its InvalidAnswersException ("fields": {"errors": [{"reason":
 * "INVALID", "path": "/mainContactDetails/4", "questionId": "phoneNumber"}]}), or null when the
 * error is something else.
 */
export function answerErrors(error: unknown): BokunAnswerError[] | null {
  if (!(error instanceof BokunApiError) || error.status >= 500 || !/InvalidAnswers/i.test(error.message)) return null;
  const json = error.message.slice(error.message.indexOf("{"));
  try {
    const list = (JSON.parse(json) as { fields?: { errors?: unknown[] } })?.fields?.errors;
    if (Array.isArray(list)) {
      return list
        .filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === "object")
        .map((e) => ({ reason: String(e.reason ?? "").toUpperCase(), path: e.path == null ? undefined : String(e.path), questionId: e.questionId == null ? undefined : String(e.questionId) }));
    }
  } catch {
    // Not JSON: read what we can from the text.
  }
  const found = [...error.message.matchAll(/\b(INVALID|MISSING)\b[^\n]*?question(?:Id)?["\s:=]*"?([\w-]+)/gi)];
  return found.map((m) => ({ reason: m[1].toUpperCase(), questionId: m[2] }));
}

/** Bókun's refusal of the main contact's phone number ("not a valid phone number"). */
export function invalidPhone(error: unknown) {
  return (answerErrors(error) ?? []).some((e) => e.reason === "INVALID" && e.questionId === "phoneNumber");
}

/** Bókun has no room for this party on this departure (sold out, closed, or not offered). */
export class BokunUnavailableError extends Error {}

/**
 * Bókun has no price for this booking: the rate has no prices in Bókun, or none for this many
 * guests of a category ("Price not found"). Fixed in Bókun (product → Pricing), not here, so the
 * booking keeps trying until it goes in.
 */
export class BokunPriceMissingError extends BokunUnavailableError {}

/** Bókun's own "Price not found" refusal of a booking. */
export function priceNotFound(error: unknown) {
  return error instanceof BokunApiError && error.status < 500 && /price not found|could not find price/i.test(error.message);
}

const inTier = (n: number, unit: { minParticipantsRequired?: number | null; maxParticipantsRequired?: number | null }) =>
  n >= (unit.minParticipantsRequired ?? 0) && n <= (unit.maxParticipantsRequired ?? Number.POSITIVE_INFINITY);

/**
 * What Bókun can't price for these passengers on this start and rate ("2 Adult"), or null when it
 * can, or when Bókun's answer doesn't list prices (then Bókun decides). A category is priced when
 * one of its price tiers covers the number of guests in it (or the whole party).
 */
export function missingPrice(
  slot: Pick<BokunAvailability, "pricesByRate">,
  rateId: number | undefined,
  passengers: { pricingCategoryId: number }[],
  categories: BokunCategory[],
): string | null {
  const priced = slot.pricesByRate;
  if (rateId == null || !Array.isArray(priced) || priced.length === 0 || passengers.length === 0) return null;
  const rate = priced.find((p) => Number(p.activityRateId) === Number(rateId));
  if (rate?.pricePerBooking) return null;
  const counts = new Map<number, number>();
  for (const p of passengers) counts.set(Number(p.pricingCategoryId), (counts.get(Number(p.pricingCategoryId)) ?? 0) + 1);
  const units = rate?.pricePerCategoryUnit ?? [];
  const missing = [...counts].filter(([id, n]) => !units.some((u) => Number(u.id) === id && (inTier(n, u) || inTier(passengers.length, u))));
  if (missing.length === 0) return null;
  const name = (id: number) => categories.find((c) => Number(c.id) === id)?.title ?? `category ${id}`;
  return missing.map(([id, n]) => `${n} ${name(id)}`).join(", ");
}

export interface BokunReservationInput {
  bookingReference: string;
  productBokunId: string;
  /** The product's Bókun start time IDs (product-map.json), when known. */
  startTimeIds?: number[];
  /** The product's Bókun rate per season (product-map.json), when it has a summer and a winter rate. */
  rateIds?: { summer?: number; winter?: number };
  /**
   * One exact Bókun rate (an airport transfer's "up to 6" or "up to 12" rate). Wins over `rateIds`;
   * refused (BokunUnavailableError) when the slot lists its rates and this one isn't among them.
   */
  rateId?: number;
  /** Book the day's start whatever its clock time (airport transfers: the flight time is in the note). */
  anyStartThatDay?: boolean;
  /**
   * One price for the whole group (an airport transfer). If Bókun prices the chosen rate per person,
   * the booking goes in with one passenger (the group size is in the note) so Bókun's total stays the
   * vehicle price.
   */
  pricedPerVehicle?: boolean;
  /** Our tour category: PRIVATE books the whole vehicle. */
  category: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm, Mountain Time
  adults: number;
  children: number;
  infants: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  /** The guest's country (ISO 3166 two letters), sent as the main contact's nationality. */
  country?: string;
  pickup?: string;
  specialRequests?: string;
}

export interface BokunPayment {
  /** Dollars. */
  amount: number;
  currency: string;
  transactionId?: string;
}

type Availability = BokunAvailability;

/** Bókun's "YYYY-MM-DD" and "HH:mm" for one availability (start times without a clock read as 00:00). */
// Bókun sends the day as the epoch time of midnight in the vendor's time zone, so a vendor east of
// UTC (India: 18:30 UTC the day before) or west of it (Banff: 07:00 UTC) is rounded to the nearest
// UTC midnight to get the vendor's calendar day.
const DAY_MS = 86_400_000;
export const slotDate = (a: BokunAvailability) => {
  const ms = typeof a.date === "number" ? a.date : Date.parse(String(a.date));
  return new Date(Math.round(ms / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
};
/** "7:00", "07:00" and "07:00:00" all read as "07:00". */
export const slotTime = (a: BokunAvailability) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(a.startTime ?? "");
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : "00:00";
};

const RESERVE = "RESERVE_FOR_EXTERNAL_PAYMENT";
const isChild = (title: string) => /child|youth|kid/i.test(title);
const isInfant = (title: string) => /infant|baby/i.test(title);
const groupSize = (title: string) => Number(/group of (\d+)/i.exec(title)?.[1] ?? NaN);

/** "2026-11-15" moved by whole days. */
export const shiftDay = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** June 1 to October 10 is summer (the website's seasonal prices, scripts/seed-departures.ts). */
export const isSummerDate = (date: string) => {
  const md = date.slice(5, 10);
  return md >= "06-01" && md <= "10-10";
};

/**
 * The season's Bókun rate for a product with a summer and a winter rate (e.g. Banff & Yoho
 * Discovery Private: summer 2319946 at $1,750, winter 2319969 at $1,240), so Bókun prices the
 * booking as the website did. Bókun's default rate would otherwise price a winter booking at the
 * summer price and show it as "Partially paid". Undefined when the product has no seasonal rates,
 * or the slot lists its rates and this one isn't among them.
 */
export function seasonRateId(rateIds: { summer?: number; winter?: number } | undefined, date: string, slot: Pick<BokunAvailability, "rates">) {
  const id = rateIds ? (isSummerDate(date) ? rateIds.summer : rateIds.winter) : undefined;
  if (id == null) return undefined;
  const offered = slot.rates?.map((r) => Number(r.id));
  return !offered || offered.length === 0 || offered.includes(Number(id)) ? id : undefined;
}

/** Start IDs a one-start-a-day product can have: one per season (summer, winter). */
const MAX_SEASONAL_START_IDS = 2;

/**
 * Bókun's start for our departure: same day and start time. A product Bókun runs without a clock
 * time (one start a day, read as 00:00, e.g. a private tour whose pickup time is agreed later)
 * matches any of our departures that day.
 *
 * With the product's start time IDs (owner's doc, 2026-11-05; product-map.json), the day's start
 * with one of those IDs is used: the one at the same clock time, or the only one that day (so the
 * Columbia Icefield's summer and winter starts, or a private tour's 8am start, match whatever clock
 * time the website shows). IDs Bókun doesn't return (a test account) fall back to the clock time.
 *
 * A product that runs several starts a day (more start IDs than a summer and a winter one, e.g. the
 * Moraine Lake shuttles' seven) only ever matches by clock time: when Bókun returns just one of its
 * starts that day (the others closed or sold out), that start is not the 10:15's or the 16:45's.
 */
export function findSlot(list: Availability[], date: string, time: string, startTimeIds: number[] = []) {
  const day = list.filter((a) => slotDate(a) === date);
  const known = day.filter((a) => a.startTimeId != null && startTimeIds.includes(Number(a.startTimeId)));
  const oneStartADay = startTimeIds.length <= MAX_SEASONAL_START_IDS;
  if (known.length > 0) {
    const sameTime = known.filter((a) => slotTime(a) === time);
    if (sameTime.length > 0) return withRate(sameTime);
    if (!oneStartADay) return undefined;
    if (known.length === 1) return known[0];
    // Both seasonal starts open that day at another clock time: the one Bókun can book (has a rate).
    const rated = known.filter(hasRate);
    return rated.length === 1 ? rated[0] : undefined;
  }
  const sameTime = day.filter((a) => slotTime(a) === time);
  return sameTime.length > 0 ? withRate(sameTime) : day.length === 1 && slotTime(day[0]) === "00:00" ? day[0] : undefined;
}

/**
 * A start Bókun can book: it offers at least one rate. Bókun refuses a start with no rate ("Found no
 * rate that supports this start time"), e.g. the Columbia Icefield's winter start (4945517) left open
 * on summer days at the same 08:00 as the summer start (2026-12-24). A start whose answer lists no
 * rates at all (an older or test account) is taken as bookable.
 */
const hasRate = (a: Availability) => a.rates === undefined || a.rates.length > 0 || a.defaultRateId != null;

/** Of several starts at the same time, the first Bókun can book (else the first). */
const withRate = (starts: Availability[]) => starts.find(hasRate) ?? starts[0];

/**
 * One Bókun passenger per guest, in Bókun's categories: adults in the adult category, children in
 * the child category (or adult when there is none), infants only when Bókun has an infant category
 * (otherwise they're named in the note). "Group of N" products take one unit of the smallest group
 * that fits.
 */
export function buildPassengers(input: Pick<BokunReservationInput, "category" | "adults" | "children" | "infants">, categories: BokunCategory[]) {
  const guests = input.adults + input.children;
  const groups = categories.filter((c) => Number.isFinite(groupSize(c.title))).sort((a, b) => groupSize(a.title) - groupSize(b.title));
  if (groups.length > 0) {
    const fits = groups.find((g) => groupSize(g.title) >= guests) ?? groups[groups.length - 1];
    return { passengers: [{ pricingCategoryId: fits.id }], infantsInNote: input.infants };
  }

  const adult = categories.find((c) => !isChild(c.title) && !isInfant(c.title)) ?? categories[0];
  if (!adult) throw new Error("Bókun returned no passenger categories for this product.");
  const child = input.category === "PRIVATE" ? adult : categories.find((c) => isChild(c.title)) ?? adult;
  const infant = input.category === "PRIVATE" ? undefined : categories.find((c) => isInfant(c.title));
  const passengers = [
    ...Array.from({ length: input.adults }, () => ({ pricingCategoryId: adult.id })),
    ...Array.from({ length: input.children }, () => ({ pricingCategoryId: child.id })),
    ...(infant ? Array.from({ length: input.infants }, () => ({ pricingCategoryId: infant.id })) : []),
  ];
  return { passengers, infantsInNote: infant ? 0 : input.infants };
}

export function buildNote(input: BokunReservationInput, infantsInNote: number) {
  return [
    `Booked on vistachase.com, reference ${input.bookingReference}.`,
    input.pickup ? `Pickup: ${input.pickup}.` : "",
    input.customerPhone ? `Guest phone: ${input.customerPhone}.` : "Guest phone: not given.",
    infantsInNote > 0 ? `Also ${infantsInNote} infant${infantsInNote === 1 ? "" : "s"} (0–5).` : "",
    input.specialRequests ? `Guest requests: ${input.specialRequests}` : "",
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 2000);
}

/** Bókun's note entries hold at most 255 characters (ExperienceBookingNote.text, REST v2). */
export const BOKUN_NOTE_MAX = 255;

/**
 * The note added to the Bókun booking when staff (or the guest) change the pickup, phone or
 * requests after it reached Bókun. Bókun keeps the original "Note for booking"; this one sits under
 * it with the current details. Kept to BOKUN_NOTE_MAX (the requests are shortened first).
 */
export function buildNoteUpdate(input: { bookingReference: string; pickup?: string | null; customerPhone?: string | null; specialRequests?: string | null }) {
  const head = [
    `Updated on vistachase.com (${input.bookingReference}).`,
    `Pickup: ${input.pickup?.trim() || "not given"}.`,
    `Guest phone: ${input.customerPhone?.trim() || "not given"}.`,
  ].join("\n");
  const requests = input.specialRequests?.trim();
  if (!requests) return head.slice(0, BOKUN_NOTE_MAX);
  const label = "\nGuest requests: ";
  const room = BOKUN_NOTE_MAX - head.length - label.length;
  if (room < 10) return head.slice(0, BOKUN_NOTE_MAX);
  return `${head}${label}${requests.length > room ? `${requests.slice(0, room - 1)}…` : requests}`;
}

function splitName(name: string) {
  const [first, ...rest] = name.trim().split(/\s+/);
  return { first: first || name, last: rest.join(" ") || "-" };
}

function mainContact(input: BokunReservationInput) {
  const { first, last } = splitName(input.customerName);
  // Bókun refuses a phone it can't read ("not a valid phone number"): E.164 or none (it's in the note).
  const phone = toE164(input.customerPhone, input.country);
  return [
    { questionId: "firstName", values: [first] },
    { questionId: "lastName", values: [last] },
    { questionId: "email", values: [input.customerEmail] },
    ...(phone ? [{ questionId: "phoneNumber", values: [phone] }] : []),
    ...(input.country ? [{ questionId: "nationality", values: [input.country] }] : []),
  ];
}

/**
 * Bókun products can require each passenger's name. The website takes only the lead guest's name,
 * so the lead's name goes on the first passenger and "Guest 2", "Guest 3"… (lead's last name) on the
 * others; the guide gets the real names on the day.
 */
export function withPassengerNames<T extends object>(passengers: T[], customerName: string) {
  const { first, last } = splitName(customerName);
  return passengers.map((p, i) => ({
    ...p,
    passengerDetails: [
      { questionId: "firstName", values: [i === 0 ? first : `Guest ${i + 1}`] },
      { questionId: "lastName", values: [last] },
    ],
  }));
}

/** A booking question Bókun asks (checkout options `questions`, or the product's `bookingQuestions`). */
export interface BokunQuestion {
  questionId?: string | number;
  id?: string | number;
  label?: string;
  question?: string;
  dataType?: string;
  required?: boolean;
  selectFromOptions?: boolean;
  defaultValue?: string | null;
  answerOptions?: { label?: string; value?: string }[];
}

type Answer = { questionId: string; values: string[] };

/**
 * Answers for the product's booking questions (Bókun refuses a booking with a required one
 * unanswered: "InvalidAnswersException ... MISSING"). Taken from the guest's booking where the
 * question asks for it (pickup, requests, phone, ...), otherwise Bókun's default, the first option,
 * or a pointer to the booking note. Optional questions are answered only when we know the answer.
 */
export function answerQuestions(questions: BokunQuestion[], input: BokunReservationInput): Answer[] {
  const answers: Answer[] = [];
  const guests = input.adults + input.children + input.infants;
  for (const q of questions) {
    const id = q.questionId ?? q.id;
    if (id == null || id === "") continue;
    const label = `${q.label ?? q.question ?? ""}`.toLowerCase();
    const type = `${q.dataType ?? ""}`.toUpperCase();
    const options = (q.answerOptions ?? []).filter((o) => o.value != null && o.value !== "");

    let known: string | undefined;
    if (/pick.?up|hotel|accommodation|where.*stay|staying/.test(label)) known = input.pickup;
    else if (/diet|allerg|special|request|comment|note|medical|access/.test(label)) known = input.specialRequests || "None";
    else if (/phone|mobile|whatsapp/.test(label)) known = toE164(input.customerPhone, input.country) ?? input.customerPhone;
    else if (/e-?mail/.test(label)) known = input.customerEmail;
    else if (/nationality|country/.test(label)) known = input.country;
    else if (/\bname\b/.test(label)) known = input.customerName;
    else if (/how many|number of|guests|people|participants/.test(label)) known = String(guests);

    let value: string | undefined;
    if (options.length > 0) {
      const match = known ? options.find((o) => `${o.label ?? ""} ${o.value}`.toLowerCase().includes(known!.toLowerCase())) : undefined;
      if (match) value = match.value;
      else if (q.required) value = (q.defaultValue && options.find((o) => o.value === q.defaultValue)?.value) || options[0].value;
    } else if (known) {
      value = known;
    } else if (q.required) {
      if (/BOOLEAN|CHECKBOX/.test(type)) value = "true";
      else if (/^DATE/.test(type)) value = input.date;
      else if (/INT|DOUBLE|NUMBER/.test(type)) value = String(guests);
      else value = q.defaultValue || `See booking note (vistachase.com ${input.bookingReference})`;
    }
    if (value != null && value !== "") answers.push({ questionId: String(id), values: [String(value)] });
  }
  return answers;
}

/** The activity-level and per-passenger questions from Bókun's checkout options response. */
function optionQuestions(options: unknown): { activity: BokunQuestion[]; passengers: BokunQuestion[][] } {
  const booking = (options as { questions?: { activityBookings?: { questions?: BokunQuestion[]; passengers?: { questions?: BokunQuestion[] }[] }[] } } | null)
    ?.questions?.activityBookings?.[0];
  return {
    activity: Array.isArray(booking?.questions) ? booking!.questions! : [],
    passengers: Array.isArray(booking?.passengers) ? booking!.passengers!.map((p) => (Array.isArray(p?.questions) ? p.questions! : [])) : [],
  };
}

/**
 * The phone Bókun gets when it can't take the guest's (Vista Chase's office, or BOKUN_CONTACT_PHONE).
 * Bókun never messages the guest (sendNotificationToMainContact is off), so nothing goes astray.
 */
export function officePhone() {
  return toE164(process.env.BOKUN_CONTACT_PHONE) ?? "+18257349456";
}

/** Answers Bókun can't do without: never dropped. */
const ESSENTIAL = new Set(["firstName", "lastName", "email"]);

/** The value at a JSON pointer ("/activityBookings/0/passengers/1") in our request. */
function at(root: unknown, path: string): unknown {
  return path
    .split("/")
    .filter(Boolean)
    .reduce<unknown>((node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), root);
}

/** Every answer list in our request: main contact, the activity booking's, each passenger's. */
function answerLists(booking: Record<string, unknown>): { path: string; list: Answer[] }[] {
  const lists: { path: string; list: Answer[] }[] = [];
  const add = (path: string, list: unknown) => {
    if (Array.isArray(list) && !lists.some((l) => l.list === list)) lists.push({ path, list: list as Answer[] });
  };
  add("/mainContactDetails", booking.mainContactDetails);
  const activities = Array.isArray(booking.activityBookings) ? (booking.activityBookings as Record<string, unknown>[]) : [];
  activities.forEach((a, i) => {
    add(`/activityBookings/${i}/answers`, a.answers);
    add(`/activityBookings/${i}/questions`, a.questions);
    const passengers = Array.isArray(a.passengers) ? (a.passengers as Record<string, unknown>[]) : [];
    passengers.forEach((p, j) => {
      add(`/activityBookings/${i}/passengers/${j}/answers`, p.answers);
      add(`/activityBookings/${i}/passengers/${j}/questions`, p.questions);
      add(`/activityBookings/${i}/passengers/${j}/passengerDetails`, p.passengerDetails);
    });
  });
  return lists;
}

/**
 * Fixes the answers Bókun refused, in place. Returns false when nothing could be fixed (then the
 * refusal stands and staff are asked).
 *   INVALID: the answer is taken out (its value is in the booking note), except the name and email.
 *   MISSING: answered with the guest's phone or country when that's asked, otherwise a pointer to
 *            the booking note, on the activity booking or the passenger the path names.
 */
export function repairAnswers(booking: Record<string, unknown>, errors: BokunAnswerError[], input: BokunReservationInput): boolean {
  let changed = false;
  // The main contact's phone: some Bókun products require one, so a guest number Bókun can't read
  // (or none) is replaced by Vista Chase's office number; the guest's own is in the booking note.
  const contact = Array.isArray(booking.mainContactDetails) ? (booking.mainContactDetails as Answer[]) : null;
  const phoneRefused = errors.some((e) => e.questionId === "phoneNumber" && (e.reason === "INVALID" || e.reason === "MISSING") && (!e.path || e.path.startsWith("/mainContactDetails")));
  const office = officePhone();
  if (contact && phoneRefused) {
    const current = contact.find((a) => a?.questionId === "phoneNumber");
    if (!current) {
      contact.push({ questionId: "phoneNumber", values: [office] });
      changed = true;
    } else if (current.values?.[0] !== office) {
      current.values = [office];
      changed = true;
    }
    if (changed) errors = errors.filter((e) => !(e.questionId === "phoneNumber" && (!e.path || e.path.startsWith("/mainContactDetails"))));
  }
  // Refused entries are found first and removed after, so the paths' indexes stay right.
  const refused = new Set<Answer>();
  for (const e of errors) {
    if (e.reason !== "INVALID" || (e.questionId && ESSENTIAL.has(e.questionId))) continue;
    // By question: in the list the path names, or anywhere when it names none we sent. Bókun's
    // index in the path doesn't always match ours, so it's used only when there's no question ID.
    const lists = answerLists(booking);
    const named = lists.filter(({ path }) => e.path?.startsWith(`${path}/`));
    for (const { path, list } of named.length > 0 && named.some(({ list }) => list.some((a) => a?.questionId === e.questionId)) ? named : lists) {
      const index = e.path?.startsWith(`${path}/`) ? Number(e.path.slice(path.length + 1).split("/")[0]) : NaN;
      list.forEach((a, k) => {
        const hit = e.questionId != null ? a?.questionId === e.questionId : k === index;
        if (hit && !ESSENTIAL.has(a?.questionId)) refused.add(a);
      });
    }
  }
  for (const { list } of answerLists(booking)) {
    for (let k = list.length - 1; k >= 0; k--) {
      if (refused.has(list[k])) {
        list.splice(k, 1);
        changed = true;
      }
    }
  }
  for (const e of errors) {
    const id = e.questionId;
    if (e.reason === "INVALID") {
      continue;
    } else if (e.reason === "MISSING" && id) {
      const value =
        id === "phoneNumber" ? toE164(input.customerPhone, input.country) : id === "nationality" ? input.country : `See booking note (vistachase.com ${input.bookingReference})`;
      if (!value) continue;
      const lists = answerLists(booking);
      if (lists.some(({ list }) => list.some((a) => a?.questionId === id && a.values?.length))) continue; // already answered
      let target: unknown;
      if (/^\/mainContactDetails/.test(e.path ?? "") || id === "phoneNumber" || id === "nationality") target = booking.mainContactDetails;
      else {
        const passenger = /^(\/activityBookings\/\d+\/passengers\/\d+)/.exec(e.path ?? "")?.[1];
        const owner = (at(booking, passenger ?? (/^(\/activityBookings\/\d+)/.exec(e.path ?? "")?.[1] ?? "/activityBookings/0")) ?? {}) as Record<string, unknown>;
        if (!Array.isArray(owner.answers)) {
          owner.answers = Array.isArray(owner.questions) ? owner.questions : [];
        }
        owner.questions = owner.answers;
        target = owner.answers;
      }
      if (Array.isArray(target)) {
        (target as Answer[]).push({ questionId: id, values: [value] });
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Reserves the booking in Bókun for payment taken by us; returns Bókun's confirmation code.
 * `beforeSubmit` runs just before the one call that creates the reservation, so a caller can
 * record that a reservation may exist if that call fails without an answer.
 */
export async function reserveInBokun(
  client: BokunApi,
  input: BokunReservationInput,
  beforeSubmit?: () => Promise<void>,
): Promise<string> {
  // Always the guest's own date and start time: never another day or another Bókun product.
  const activityId = input.productBokunId;
  const [list, detail] = await Promise.all([
    // One day either side: a same-day range (start = end) can come back empty from Bókun, and
    // Bókun's day stamps can sit a few hours off UTC midnight. findSlot keeps only the asked date.
    client.getAvailabilities(activityId, shiftDay(input.date, -1), shiftDay(input.date, 1)) as Promise<Availability[] | null>,
    client.fetch("GET", `/activity.json/${activityId}?lang=EN&currency=CAD`) as Promise<{ pricingCategories?: BokunCategory[]; bookingQuestions?: BokunQuestion[] } | null>,
  ]);

  const slot = input.anyStartThatDay
    ? (Array.isArray(list) ? list : []).filter((a) => slotDate(a) === input.date && !a.unavailable).sort((a, b) => slotTime(a).localeCompare(slotTime(b)))[0]
    : findSlot(Array.isArray(list) ? list : [], input.date, input.time, input.startTimeIds);
  const needed = input.category === "PRIVATE" ? 1 : input.adults + input.children;

  if (!slot || slot.unavailable) {
    const all = Array.isArray(list) ? list : [];
    const sameDay = all.filter((a) => slotDate(a) === input.date && !a.unavailable).map(slotTime);
    const closed = all.filter((a) => slotDate(a) === input.date && a.unavailable).map(slotTime);
    const nearby = [...new Set(all.map((a) => `${slotDate(a)} ${slotTime(a)}`))].slice(0, 6);
    throw new BokunUnavailableError(
      [
        `Bókun product ${input.productBokunId} doesn't offer this departure (${input.date} ${input.time}).`,
        `Bókun has ${sameDay.length ? `only ${[...new Set(sameDay)].join(", ")}` : "no start times"} on that day`,
        closed.length ? `(closed: ${[...new Set(closed)].join(", ")})` : "",
        `; ${nearby.length ? `Bókun returned ${nearby.join(", ")} around it` : "Bókun returned no dates at all around it"}.`,
        ` Add a ${input.time} start time with seats on that date to product ${input.productBokunId} in Bókun.`,
      ].join(" ").replace(/ ;/, ";").replace(/\s+/g, " ").trim(),
    );
  }
  const seatsLeft = Math.max(0, slot.availabilityCount ?? 0);
  if (slot.soldOut || seatsLeft < needed) throw new BokunUnavailableError(`Bókun has ${seatsLeft} seat(s) left.`);

  if (input.rateId != null && slot.rates?.length && !slot.rates.some((r) => Number(r.id) === Number(input.rateId))) {
    throw new BokunUnavailableError(`Bókun product ${input.productBokunId} doesn't offer rate ${input.rateId} on ${input.date} (it offers ${slot.rates.map((r) => r.id).join(", ")}).`);
  }
  const rateId = input.rateId ?? seasonRateId(input.rateIds, input.date, slot) ?? slot.defaultRateId ?? slot.rates?.[0]?.id;
  const perPersonRate = slot.rates?.find((r) => Number(r.id) === Number(rateId))?.pricedPerPerson === true;
  const party = input.pricedPerVehicle && perPersonRate ? { ...input, adults: 1, children: 0, infants: 0 } : input;
  const categories = (detail?.pricingCategories ?? []).map((c) => ({ id: c.id, title: c.title }));
  const { passengers, infantsInNote } = buildPassengers(party, categories);
  // Bókun refuses a booking it can't price ("Price not found"): say which rate needs a price.
  const unpriced = missingPrice(slot, rateId, passengers, categories);
  if (unpriced) {
    const rateName = slot.rates?.find((r) => Number(r.id) === Number(rateId))?.title?.trim();
    throw new BokunPriceMissingError(
      `Bókun has no price for ${unpriced} on rate ${rateName ? `"${rateName}" ` : ""}(${rateId}) of product ${input.productBokunId} on ${input.date}. ` +
        `In Bókun, open product ${input.productBokunId} → Pricing and give that rate a price for these guests on this date.`,
    );
  }
  const bookingDate = slotDate(slot);
  const directBooking = {
    externalBookingReference: input.bookingReference,
    mainContactDetails: mainContact(input),
    activityBookings: [
      {
        activityId: Number(activityId),
        rateId,
        date: bookingDate,
        startTimeId: slot.startTimeId,
        pickup: false,
        dropoff: false,
        passengers: withPassengerNames(passengers, input.customerName),
        extras: [],
        note: buildNote(input, infantsInNote),
      },
    ],
  };

  const options = (await client.fetch("POST", "/checkout.json/options/booking-request?currency=CAD", directBooking)) as {
    options?: { type: string; paymentMethods?: { allowedMethods?: string[] }; allowedMethods?: string[] }[];
  } | null;
  const option = options?.options?.find((o) => (o.paymentMethods?.allowedMethods ?? o.allowedMethods ?? []).includes(RESERVE));
  if (!option) throw new BokunUnavailableError("Bókun offers no reserve-for-external-payment checkout for this booking (check the API key's booking channel).");

  // Booking questions the product asks: answered on the activity booking and on each passenger.
  const asked = optionQuestions(options);
  const activityQuestions = asked.activity.length > 0 ? asked.activity : Array.isArray(detail?.bookingQuestions) ? detail!.bookingQuestions! : [];
  const activityAnswers = answerQuestions(activityQuestions, input);
  const booking0 = directBooking.activityBookings[0] as Record<string, unknown>;
  if (activityAnswers.length > 0) {
    booking0.answers = activityAnswers;
    booking0.questions = activityAnswers;
  }
  booking0.passengers = (booking0.passengers as Record<string, unknown>[]).map((p, i) => {
    const answers = answerQuestions(asked.passengers[i] ?? [], input);
    return answers.length > 0 ? { ...p, answers, questions: answers } : p;
  });

  await beforeSubmit?.();
  const submit = () =>
    client.fetch("POST", "/checkout.json/submit?currency=CAD", {
      checkoutOption: option.type,
      paymentMethod: RESERVE,
      source: "DIRECT_REQUEST",
      directBooking,
      // The site sends its own confirmation email and voucher.
      sendNotificationToMainContact: false,
    }) as Promise<{ booking?: { confirmationCode?: string } } | null>;
  let submitted: { booking?: { confirmationCode?: string } } | null = null;
  // A refused answer creates nothing, so sending it again is safe. Each refusal names the answers
  // Bókun didn't like: those are fixed (an invalid optional answer goes, it's in the note; a
  // missing one gets the guest's details or a pointer to the note) and the booking goes again.
  for (let attempt = 0; ; attempt++) {
    try {
      submitted = await submit();
      break;
    } catch (error) {
      const errors = answerErrors(error);
      if (!errors || attempt >= 3 || !repairAnswers(directBooking as unknown as Record<string, unknown>, errors, input)) throw error;
      console.warn(`[bokun] ${input.bookingReference}: Bókun refused ${errors.map((e) => `${e.questionId ?? e.path} (${e.reason})`).join(", ")}; fixed and sending again.`);
    }
  }
  const code = submitted?.booking?.confirmationCode?.trim();
  if (!code) throw new Error("Bókun accepted the reservation but returned no confirmation code.");
  return code;
}

/**
 * Confirms a reserved booking once we have the payment.
 *
 * `testAccount`: a Bókun test account (bokuntest.com) set up in another currency (e.g. INR) books
 * in that currency and refuses our CAD payment ("Payment currency must match the booking currency
 * INR"). Only then, and only on a test account, the confirmation is sent again in Bókun's currency
 * for Bókun's own total, so the test can finish. A live account never does this: a currency
 * mismatch there stops the booking for a person to look at.
 */
export async function confirmInBokun(
  client: BokunApi,
  code: string,
  reference: string,
  payment: BokunPayment,
  options: { testAccount?: boolean; bookingTotal?: number } = {},
) {
  const confirm = (value: number, currency: string) =>
    client.fetch("POST", `/checkout.json/confirm-reserved/${encodeURIComponent(code)}`, {
      externalBookingReference: reference,
      amount: value,
      currency,
      sendNotificationToMainContact: false,
      showPricesInNotification: false,
      transactionDetails: { transactionDate: new Date().toISOString(), transactionId: payment.transactionId ?? reference },
    });

  // Bókun takes the amount in major units (dollars); never a zero, negative or fractional-cent one.
  const amount = Number.isFinite(payment.amount) ? Math.round(payment.amount * 100) / 100 : 0;
  if (amount <= 0) {
    // Nothing was paid online (a 100% promo code, or staff approved it as "payment still due").
    // First, try confirming without payment on the reservation:
    try {
      await client.fetch("POST", `/checkout.json/confirm-reserved/${encodeURIComponent(code)}`, {
        externalBookingReference: reference,
        sendNotificationToMainContact: false,
        showPricesInNotification: false,
      });
      return;
    } catch (error) {
      // Bókun's confirm-reserved endpoint often strictly validates amount > 0
      // ("logic.InvalidDataException - Payment amount must be positive").
      // When that happens, fetch Bókun's own reservation total (or bookingTotal / 1.00)
      // and confirm with that positive value so the reservation is finalized and inventory locked.
      const requiresPositive =
        error instanceof BokunApiError &&
        (error.message.includes("Payment amount must be positive") ||
          error.message.includes("InvalidDataException") ||
          error.status === 400);

      if (requiresPositive) {
        const fallback = options.bookingTotal && options.bookingTotal > 0 ? options.bookingTotal : 1;
        const total = await bokunTotal(client, code, fallback);
        const positiveAmount = total > 0 ? total : fallback;
        try {
          await confirm(positiveAmount, payment.currency || "CAD");
          return;
        } catch (confirmError) {
          const bokunCurrency = options.testAccount ? currencyMismatch(confirmError) : null;
          if (bokunCurrency && bokunCurrency !== payment.currency) {
            console.warn(`[bokun] test account books in ${bokunCurrency}, not ${payment.currency}: confirming ${code} in ${bokunCurrency} (test only).`);
            await confirm(await bokunTotal(client, code, positiveAmount), bokunCurrency);
            return;
          }
          // If second attempt also failed with BokunApiError, throw the informative message
          if (confirmError instanceof BokunApiError && confirmError.status < 500) {
            throw new BokunApiError(
              confirmError.status,
              `Nothing was paid online for this booking (100% promo code, or approved with payment still due), and Bókun refused both unpaid and reservation-total confirmation: ${confirmError.message.slice(0, 300)}. Confirm ${code} in Bókun by hand.`,
            );
          }
          throw confirmError;
        }
      }

      if (error instanceof BokunApiError && error.status < 500) {
        throw new BokunApiError(
          error.status,
          `Nothing was paid online for this booking (100% promo code, or approved with payment still due), and Bókun won't confirm a reservation without a payment: ${error.message.slice(0, 300)}. Confirm ${code} in Bókun by hand and mark how it was paid.`,
        );
      }
      throw error;
    }
  }

  try {
    await confirm(amount, payment.currency);
  } catch (error) {
    const bokunCurrency = options.testAccount ? currencyMismatch(error) : null;
    if (!bokunCurrency || bokunCurrency === payment.currency) throw error;
    console.warn(`[bokun] test account books in ${bokunCurrency}, not ${payment.currency}: confirming ${code} in ${bokunCurrency} (test only).`);
    await confirm(await bokunTotal(client, code, amount), bokunCurrency);
  }
}

/** The booking currency Bókun asked for when it refused ours, if that was the refusal. */
export function currencyMismatch(error: unknown): string | null {
  if (!(error instanceof BokunApiError) || error.status !== 400) return null;
  return /currency must match the booking currency ([A-Z]{3})/i.exec(error.message)?.[1]?.toUpperCase() ?? null;
}

/** Bókun's total for a booking in its own currency (falls back to `fallback`). */
async function bokunTotal(client: BokunApi, code: string, fallback: number): Promise<number> {
  try {
    const b = (await client.fetch("GET", `/booking.json/booking/${encodeURIComponent(code)}`)) as Record<string, unknown> | null;
    for (const key of ["totalPrice", "totalDue", "priceWithDiscount", "totalPriceAmount"]) {
      const v = Number(b?.[key]);
      if (Number.isFinite(v) && v > 0) return v;
    }
  } catch {
    // Not readable: fall back to our amount.
  }
  return fallback;
}

/** A booking Bókun already has under our reference. `gone`: lapsed, aborted or cancelled. */
export interface BokunFoundBooking {
  code: string;
  status: string;
  gone: boolean;
}

/**
 * Bókun's booking with our reference (externalBookingReference), or null when Bókun's booking
 * search doesn't show one or can't be read. Only an exact match of our reference counts.
 */
export async function findInBokun(client: BokunApi, reference: string, exclude?: string): Promise<BokunFoundBooking | null> {
  try {
    const found = (await client.fetch("POST", "/booking.json/booking-search", {
      externalBookingReference: reference,
      textFilter: reference,
      page: 1,
      pageSize: 20,
    })) as { results?: Record<string, unknown>[]; items?: Record<string, unknown>[] } | null;
    const rows = (Array.isArray(found?.results) ? found!.results! : Array.isArray(found?.items) ? found!.items! : []).filter(
      (b) =>
        String(b?.externalBookingReference ?? "").trim() === reference &&
        typeof b?.confirmationCode === "string" &&
        b.confirmationCode &&
        // After a date change the old booking (still live until the new one is in) isn't the one we want.
        b.confirmationCode !== exclude,
    );
    const live = (b: Record<string, unknown>) => /^(CONFIRMED|RESERVED|ARRIVED)$/i.test(String(b.status ?? ""));
    const best = rows.find(live) ?? rows[0];
    if (!best) return null;
    const status = String(best.status ?? "").toUpperCase();
    return { code: String(best.confirmationCode), status: status === "ARRIVED" ? "CONFIRMED" : status, gone: /TIMEOUT|ABORTED|CANCELLED|EXPIRED/.test(status) };
  } catch (error) {
    console.warn(`[bokun] booking search for ${reference} failed: ${(error as Error).message.slice(0, 200)}`);
    return null;
  }
}

/** Releases a reservation that was never paid. */
export async function abortInBokun(client: BokunApi, code: string) {
  await client.fetch("POST", `/booking.json/${encodeURIComponent(code)}/abort-reserved`, {});
}

/** Cancels a confirmed booking in Bókun; the refund is handled by our payment provider. */
export async function cancelInBokun(client: BokunApi, code: string, note = "Cancelled on vistachase.com") {
  await client.fetch("POST", `/booking.json/cancel-booking/${encodeURIComponent(code)}`, { note, notify: false, refund: false });
}
