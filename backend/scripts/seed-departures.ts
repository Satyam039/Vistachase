// Seeds the rolling schedule of departures for the next five years (SEED_DAYS) for the instant-booking products
// (fixed times, capacity and prices below). Existing departures are left as they are.
// A year ahead (owner's doc, 2026-11-05: the Two-Day shared tour couldn't be booked past Jan 4
// 2027, the end of the old 60-day window). Bókun's live calendar still decides which dates are on
// sale: the seat check at booking time reads Bókun for every date (src/modules/bokun/bokun-seats.ts).
// Tours retired from the owner's product list (RETIRED_TOUR_SLUGS) get no new dates, and their
// future dates nobody has booked or held are taken off sale (retireRemovedTourDepartures). The
// winter tours below were retired again on 2026-11-25 (owner); their schedules are kept for reference.
//
// The winter tours (owner, 2026-11-11: bookable again) run December 1 to April 30, the operating
// period on their pages, at the prices on their pages: Winter Special CAD 199 a guest (16+ and 6-15;
// infants 0-5 ride free), Winter Signature Private CAD 999 a vehicle (SUV, up to 6 guests). Their
// dates left over from before they were retired (old prices, November dates) are put right once,
// when nobody has booked or held them (realignWinterDepartures).
//
// The Moraine Lake & Lake Louise shuttle runs June–September only, on the timetable in the owner's
// doc (same numbers as frontend/src/lib/shuttleSchedule.ts): seven departures a day in June–July,
// five in August–September. Its dates are seeded through the end of the coming season, so summer
// seats can be booked months ahead. Times stored are the Banff pickup and the Banff return.
//
// Prices are the owner's doc Pricing table (2026-11-04): summer (`summer`) runs June 1 to October 10,
// winter the rest of the year. The shared Columbia Icefield Adventure's summer starts May 15 (owner,
// 2026-12-10; SUMMER_START_BY_SLUG in frontend/src/lib/itineraries.ts); its unbooked dates already
// seeded at the other season's fare are put right on every run (realignSeasonFares). Shared tours and shuttles price adults (16+), youth (6-15, childPrice)
// and infants (0-5, infantPrice) separately; a priced infant takes a seat. Private tours are priced
// per vehicle, up to 14 guests. Shuttle departures each have their own fare (`fare` on the slot).
//
// Start times follow the live Bókun calendar (owner's choice, 2026-11-04) and the owner's rule of
// 2026-11-12: Banff & Yoho Discovery and Columbia Icefield Adventure, shared and private, at 08:00
// only (src/modules/departures/schedule-rules.ts), the winter tours at 08:00. Older dates at another
// time that nobody has booked are cancelled on every run (retireOffScheduleDepartures).
// Dates Bókun doesn't run are taken off sale by the seat sync (src/modules/bokun/availability-sync.ts).
//
// The owner confirmed these times, seats and prices as the real schedule on 2026-10-11, so the
// departures created here are LOCAL (listed and bookable). If a schedule below stops being
// real, change or remove it here, and take existing dates off sale with
// POST /api/admin/departures/inventory (inventorySource UNVERIFIED).
//
// Usage:
//   npx tsx scripts/seed-departures.ts
//   npm run seed:departures

import prisma from "../src/lib/db/prisma";
import { PRODUCT_MAP, REMOVED_TOUR_SLUGS } from "../src/modules/tours/product-map";
import { dateOnly, formatDateOnly, formatTimeOfDay, timeOfDay, todayInMountainTime } from "../src/lib/utils/time";
import { SUMMER_START_BY_SLUG, inSummerSeason } from "@site/itineraries";
import { FIXED_START_TIMES, PRIVATE_VEHICLE_CAPACITY, SHARED_CAPACITY, SHUTTLE_CAPACITY } from "../src/modules/departures/schedule-rules";

/** Cents: adult (or per vehicle), youth 6-15, infant 0-5. null = youth pay the adult fare / infants ride free. */
interface Fare {
  price: number;
  childPrice?: number | null;
  infantPrice?: number | null;
}

interface Slot {
  time: string;
  returnTime?: string;
  /** Months (1-12) this slot runs; every day when omitted. */
  months?: number[];
  /** This departure's own fare, instead of the schedule's. */
  fare?: Fare;
}

interface ScheduleConfig extends Fare {
  slug: string;
  times: (string | Slot)[];
  capacity: number;
  /** Fare from June 1 (or the tour's own summer start) to October 10, when it differs. */
  summer?: Fare;
  /** Seed every date until the end of this month (1-12) of its next season, instead of SEED_DAYS. */
  seasonEndsMonth?: number;
  /** Optional MM-DD cutoff within seasonEndsMonth (e.g. "10-12" for Oct 12). */
  seasonEndMonthDay?: string;
}

const JUNE_JULY = [6, 7];
/** Shuttles: one fare for adults, youth and infants (same fare across all ages; every passenger requires a seat). */
const shuttleFare = (cents: number): Fare => ({ price: cents, childPrice: cents, infantPrice: cents });
const JUNE_OCTOBER = [6, 7, 8, 9, 10];
/** December 1 to April 30: the winter tours' operating period. */
export const WINTER_MONTHS = [12, 1, 2, 3, 4];

/** How far ahead tours get dates: 5 years (shuttles: to the end of their season). */
export const SEED_DAYS = 1825;

export const DEFAULT_SCHEDULES: ScheduleConfig[] = [
  {
    slug: "banff-highlights-tour", // Banff & Yoho Discovery
    times: ["08:00"],
    capacity: 12,
    price: 22000,
    childPrice: 22000,
    infantPrice: 17000,
  },
  {
    slug: "shared-tours-icefields-jasper", // Columbia Icefield Adventure
    times: ["08:00"],
    capacity: 12,
    price: 22000,
    childPrice: 22000,
    infantPrice: 17000,
    summer: { price: 32000, childPrice: 28000, infantPrice: 17000 },
  },
  {
    slug: "banff-private-tour",
    times: ["08:00"],
    capacity: PRIVATE_VEHICLE_CAPACITY,
    price: 124000,
    summer: { price: 175000 },
    childPrice: null,
  },
  {
    slug: "icefields-jasper-private-tour",
    times: ["08:00"],
    capacity: PRIVATE_VEHICLE_CAPACITY,
    price: 124000,
    summer: { price: 175000 },
    childPrice: null,
  },
  {
    slug: "winter-special", // Winter Special Shared Tour
    times: [{ time: "08:00", months: WINTER_MONTHS }],
    capacity: 12,
    price: 19900,
    childPrice: 19900,
    infantPrice: null,
  },
  {
    slug: "winter-signature-private-tour", // Special Winter Private Tour, per vehicle (SUV)
    times: [{ time: "08:00", months: WINTER_MONTHS }],
    capacity: 6,
    price: 99900,
    childPrice: null,
  },
  // Shuttle departures 3-7 (Morning to Late Afternoon). Same fare for every age.
  {
    slug: "full-day-at-lake-louise-and-moraine-lake",
    times: [
      { time: "06:30", returnTime: "13:00", months: JUNE_OCTOBER, fare: shuttleFare(12000) },
      { time: "10:15", returnTime: "15:45", months: JUNE_OCTOBER, fare: shuttleFare(12000) },
      { time: "11:30", returnTime: "18:00", months: JUNE_OCTOBER, fare: shuttleFare(10800) },
      { time: "14:00", returnTime: "20:30", months: JUNE_OCTOBER, fare: shuttleFare(10800) },
      { time: "16:45", returnTime: "22:00", months: JUNE_JULY, fare: shuttleFare(10800) },
    ],
    capacity: SHUTTLE_CAPACITY,
    ...shuttleFare(10800),
    seasonEndsMonth: 10,
    seasonEndMonthDay: "10-12",
  },
  // Shuttle departures 1-2 (Early Morning).
  {
    slug: "sunrise-shuttle-to-moraine-lake-and-lake-louise",
    times: [
      { time: "03:15", returnTime: "09:00", months: JUNE_JULY },
      { time: "04:15", returnTime: "10:30", months: JUNE_OCTOBER },
    ],
    capacity: SHUTTLE_CAPACITY,
    ...shuttleFare(13500),
    seasonEndsMonth: 10,
    seasonEndMonthDay: "10-12",
  },
];

/** The fare a new departure gets: the slot's own, else the season's, else the schedule's. */
export function fareFor(item: ScheduleConfig, slot: string | Slot, date: string) {
  const own = typeof slot === "string" ? undefined : slot.fare;
  const fare = own ?? (item.summer && isSummerSeason(date, item.slug) ? item.summer : item);
  return { price: fare.price, childPrice: fare.childPrice ?? null, infantPrice: fare.infantPrice ?? null };
}

/** June 1 (or the tour's own summer start, e.g. May 15) to October 10, for a YYYY-MM-DD date. */
export function isSummerSeason(date: string, slug?: string | null): boolean {
  return inSummerSeason(date, slug);
}

/** Days from `today` to the last day of `month` in its next season (this year's, or next year's once it has passed). */
export function daysToSeasonEnd(today: string, month: number): number {
  const [y, m] = today.split("-").map(Number);
  const year = m <= month ? y : y + 1;
  const end = Date.UTC(year, month, 0); // day 0 of the following month = last day of `month`
  return Math.round((end - Date.UTC(y, m - 1, Number(today.slice(8, 10)))) / 86_400_000);
}

async function seedFallbackSchedule(daysCount = SEED_DAYS) {
  console.log(`📅 Generating rolling ${daysCount}-day departures schedule for all tours...`);
  const today = todayInMountainTime();
  const startDate = new Date(dateOnly(today));

  let totalCreated = 0;
  let totalExisting = 0;

  for (const item of DEFAULT_SCHEDULES.filter((s) => !REMOVED_TOUR_SLUGS.includes(s.slug))) {
    const tour = await prisma.tour.findUnique({
      where: { slug: item.slug },
      select: { id: true, slug: true, currency: true, category: true },
    });

    if (!tour) {
      console.warn(`⚠️ Tour not found for slug: ${item.slug}, skipping.`);
      continue;
    }

    const days = item.seasonEndsMonth ? daysToSeasonEnd(today, item.seasonEndsMonth) : daysCount;
    for (let dayOffset = 1; dayOffset <= days; dayOffset++) {
      const targetDate = new Date(startDate);
      targetDate.setUTCDate(startDate.getUTCDate() + dayOffset);
      const isoDateStr = targetDate.toISOString().slice(0, 10);
      if (item.seasonEndMonthDay && isoDateStr.slice(5, 10) > item.seasonEndMonthDay) continue;

      const month = Number(isoDateStr.slice(5, 7));
      for (const slot of item.times) {
        const { time: timeStr, returnTime, months } = typeof slot === "string" ? { time: slot } as Slot : slot;
        if (months && !months.includes(month)) continue;
        const existing = await prisma.tourDeparture.findFirst({
          where: {
            tourId: tour.id,
            date: dateOnly(isoDateStr),
            departureTime: timeOfDay(timeStr),
          },
        });

        if (existing) {
          totalExisting++;
          continue;
        }

        await prisma.tourDeparture.create({
          data: {
            tourId: tour.id,
            date: dateOnly(isoDateStr),
            departureTime: timeOfDay(timeStr),
            returnTime: returnTime ? timeOfDay(returnTime) : null,
            capacityTotal: item.capacity,
            capacityBooked: 0,
            capacityHeld: 0,
            ...fareFor(item, slot, isoDateStr),
            currency: tour.currency || "CAD",
            status: "ACTIVE",
            inventorySource: "LOCAL",
          },
        });
        totalCreated++;
      }
    }
    console.log(`  ✓ ${item.slug}: verified/seeded schedule for next ${days} days`);
  }

  console.log(`\n✅ Finished: Created ${totalCreated} new departures (${totalExisting} already existed).`);
}

/** The winter tours' schedules, by slug. */
export const WINTER_SCHEDULE_SLUGS = ["winter-special", "winter-signature-private-tour"];

/**
 * What to do with a winter tour's existing future date nobody has booked or held: take it off sale
 * outside December-April, else give it the schedule's fare and seats. null = already right.
 */
export function winterRealignment(
  item: ScheduleConfig,
  dep: { date: string; price: number; childPrice: number | null; infantPrice: number | null; capacityTotal: number; status: string },
): { status: "CANCELLED" } | { price: number; childPrice: number | null; infantPrice: number | null; capacityTotal: number } | null {
  if (dep.status === "CANCELLED") return null;
  if (!WINTER_MONTHS.includes(Number(dep.date.slice(5, 7)))) return { status: "CANCELLED" };
  const fare = fareFor(item, item.times[0], dep.date);
  const same = dep.price === fare.price && dep.childPrice === fare.childPrice && dep.infantPrice === fare.infantPrice && dep.capacityTotal === item.capacity;
  return same ? null : { ...fare, capacityTotal: item.capacity };
}

async function realignWinterDepartures() {
  const today = dateOnly(todayInMountainTime());
  for (const item of DEFAULT_SCHEDULES.filter((s) => WINTER_SCHEDULE_SLUGS.includes(s.slug) && !REMOVED_TOUR_SLUGS.includes(s.slug))) {
    const deps = await prisma.tourDeparture.findMany({
      where: { tour: { slug: item.slug }, date: { gt: today }, capacityBooked: 0, capacityHeld: 0, inventorySource: "LOCAL" },
      select: { id: true, date: true, price: true, childPrice: true, infantPrice: true, capacityTotal: true, status: true },
    });
    let changed = 0;
    for (const d of deps) {
      const fix = winterRealignment(item, {
        date: d.date.toISOString().slice(0, 10),
        price: Number(d.price),
        childPrice: d.childPrice == null ? null : Number(d.childPrice),
        infantPrice: d.infantPrice == null ? null : Number(d.infantPrice),
        capacityTotal: d.capacityTotal,
        status: d.status,
      });
      if (!fix) continue;
      await prisma.tourDeparture.update({ where: { id: d.id }, data: fix });
      changed++;
    }
    console.log(`  ✓ ${item.slug}: ${changed} unbooked older dates put on the winter schedule`);
  }
}

/**
 * The fare an existing date of a seasonal tour should have, when nobody has booked or held it and
 * its fare is the other season's (a tour whose summer start moved, e.g. the shared Columbia Icefield
 * Adventure to May 15). null = already right, or a fare staff set by hand (neither season's).
 */
export function seasonFareFix(
  item: ScheduleConfig,
  dep: { date: string; departureTime: string; price: number; childPrice: number | null; infantPrice: number | null },
): { price: number; childPrice: number | null; infantPrice: number | null } | null {
  if (!item.summer) return null;
  const slot = item.times.find((t) => (typeof t === "string" ? t : t.time) === dep.departureTime) ?? item.times[0];
  if (typeof slot !== "string" && slot.fare) return null;
  const want = fareFor(item, slot, dep.date);
  const same = (f: { price: number; childPrice?: number | null; infantPrice?: number | null }) =>
    dep.price === f.price && dep.childPrice === (f.childPrice ?? null) && dep.infantPrice === (f.infantPrice ?? null);
  if (same(want)) return null;
  const other = isSummerSeason(dep.date, item.slug) ? item : item.summer;
  return same(other) ? want : null;
}

/** Puts unbooked future dates of tours with their own summer start (SUMMER_START_BY_SLUG) on their season's fare. */
async function realignSeasonFares() {
  const today = dateOnly(todayInMountainTime());
  for (const item of DEFAULT_SCHEDULES.filter((s) => SUMMER_START_BY_SLUG[s.slug] && s.summer && !REMOVED_TOUR_SLUGS.includes(s.slug))) {
    const deps = await prisma.tourDeparture.findMany({
      where: { tour: { slug: item.slug }, date: { gt: today }, capacityBooked: 0, capacityHeld: 0, status: { not: "CANCELLED" } },
      select: { id: true, date: true, departureTime: true, price: true, childPrice: true, infantPrice: true },
    });
    let changed = 0;
    for (const d of deps) {
      const fix = seasonFareFix(item, {
        date: d.date.toISOString().slice(0, 10),
        departureTime: formatTimeOfDay(d.departureTime),
        price: Number(d.price),
        childPrice: d.childPrice == null ? null : Number(d.childPrice),
        infantPrice: d.infantPrice == null ? null : Number(d.infantPrice),
      });
      if (!fix) continue;
      await prisma.tourDeparture.update({ where: { id: d.id }, data: fix });
      changed++;
    }
    console.log(`  ✓ ${item.slug}: ${changed} unbooked dates moved to their season's fare (summer from ${SUMMER_START_BY_SLUG[item.slug]})`);
  }
}

/** Bookings that keep a departure: anything a guest still holds or has had confirmed. */
const LIVE_BOOKING_STATUSES = ["CONFIRMED", "PENDING_PAYMENT", "PAID_UNSYNCED", "COMPLETED"] as const;

/**
 * Cancels today's and future departures of the fixed-time tours (FIXED_START_TIMES) at any other
 * time, unless one of our bookings or an active hold is on it. Those few are listed so staff can
 * move the guest; they are never listed or sold again either way (schedule-rules.ts).
 */
/** Which dates a clean-up step touches: today onwards on deploy; one day in tests (they share a database). */
export interface CleanupDays { from?: string; to?: string }
const cleanupDates = (days: CleanupDays = {}) => ({
  gte: days.from ? dateOnly(days.from) : dateOnly(todayInMountainTime()),
  ...(days.to ? { lte: dateOnly(days.to) } : {}),
});

/**
 * Takes today's and future dates of tours taken off the website (REMOVED_TOUR_SLUGS) off sale.
 * A date one of our bookings or an active hold is on stays for that guest, but its free seats are
 * closed (seats = booked + held), so nothing more can be sold; those dates are listed for staff.
 */
export async function retireRemovedTourDepartures(days: CleanupDays = {}) {
  const deps = await prisma.tourDeparture.findMany({
    where: { tour: { slug: { in: REMOVED_TOUR_SLUGS } }, date: cleanupDates(days), status: { not: "CANCELLED" } },
    select: { id: true, date: true, departureTime: true, capacityTotal: true, capacityBooked: true, capacityHeld: true, tour: { select: { slug: true } } },
  });
  let cancelled = 0;
  const kept: string[] = [];
  for (const d of deps) {
    const [booked, held] = await Promise.all([
      prisma.booking.count({ where: { tourDepartureId: d.id, status: { in: [...LIVE_BOOKING_STATUSES] } } }),
      prisma.reservationHold.count({ where: { tourDepartureId: d.id, status: "ACTIVE", expiresAt: { gt: new Date() } } }),
    ]);
    if (booked > 0 || held > 0) {
      kept.push(`${d.tour?.slug} ${formatDateOnly(d.date)} ${formatTimeOfDay(d.departureTime)}`);
      const taken = d.capacityBooked + d.capacityHeld;
      if (d.capacityTotal > taken) await prisma.tourDeparture.update({ where: { id: d.id }, data: { capacityTotal: taken } });
      continue;
    }
    await prisma.tourDeparture.update({ where: { id: d.id }, data: { status: "CANCELLED" } });
    cancelled++;
  }
  console.log(`  ✓ tours off the website: ${cancelled} future departures taken off sale${kept.length ? `; kept for existing bookings: ${kept.join(", ")}` : ""}`);
}

export async function retireOffScheduleDepartures(days: CleanupDays = {}) {
  for (const [slug, time] of Object.entries(FIXED_START_TIMES)) {
    const deps = await prisma.tourDeparture.findMany({
      where: { tour: { slug }, date: cleanupDates(days), status: { not: "CANCELLED" }, departureTime: { not: timeOfDay(time) } },
      select: { id: true, date: true, departureTime: true },
    });
    let cancelled = 0;
    const kept: string[] = [];
    for (const d of deps) {
      const [booked, held] = await Promise.all([
        prisma.booking.count({ where: { tourDepartureId: d.id, status: { in: [...LIVE_BOOKING_STATUSES] } } }),
        prisma.reservationHold.count({ where: { tourDepartureId: d.id, status: "ACTIVE", expiresAt: { gt: new Date() } } }),
      ]);
      if (booked > 0 || held > 0) {
        kept.push(`${formatDateOnly(d.date)} ${formatTimeOfDay(d.departureTime)}`);
        continue;
      }
      await prisma.tourDeparture.update({ where: { id: d.id }, data: { status: "CANCELLED" } });
      cancelled++;
    }
    console.log(`  ✓ ${slug}: ${cancelled} departures not at ${time} cancelled${kept.length ? `; kept for existing bookings: ${kept.join(", ")}` : ""}`);
  }
}

const SHUTTLE_SLUGS = DEFAULT_SCHEDULES.filter((s) => s.seasonEndsMonth).map((s) => s.slug);

/**
 * One vehicle size per product: shuttles take 14 guests a departure (owner, 2026-11-12) and the
 * private day tours one vehicle of up to 13 ("Private, up to 13 guests" on every page). Sets the
 * product's group size (the guest picker's limit) and the seats of today's and future departures.
 * A departure is only lowered when no more than that many seats are already booked or held on it.
 */
export const CAPACITY_BY_SLUG: Record<string, number> = {
  ...Object.fromEntries(SHUTTLE_SLUGS.map((slug) => [slug, SHUTTLE_CAPACITY])),
  "banff-private-tour": PRIVATE_VEHICLE_CAPACITY,
  "icefields-jasper-private-tour": PRIVATE_VEHICLE_CAPACITY,
};

export async function alignCapacity(days: CleanupDays = {}) {
  for (const [slug, seats] of Object.entries(CAPACITY_BY_SLUG)) {
    const tour = await prisma.tour.updateMany({ where: { slug, maxGroupSize: { not: seats } }, data: { maxGroupSize: seats } });
    const raised = await prisma.tourDeparture.updateMany({
      where: { tour: { slug }, date: cleanupDates(days), capacityTotal: { lt: seats } },
      data: { capacityTotal: seats },
    });
    const larger = await prisma.tourDeparture.findMany({
      where: { tour: { slug }, date: cleanupDates(days), capacityTotal: { gt: seats } },
      select: { id: true, capacityBooked: true, capacityHeld: true },
    });
    let lowered = 0;
    for (const d of larger) {
      if (d.capacityBooked + d.capacityHeld > seats) continue;
      await prisma.tourDeparture.update({ where: { id: d.id }, data: { capacityTotal: seats } });
      lowered++;
    }
    console.log(`  ✓ ${slug}: ${seats} seats (${tour.count} product, ${raised.count + lowered} departures updated)`);
  }
}

/**
 * Shared tours run in one 15-passenger van (owner, 2026-11-12): lowers today's and future shared
 * departures that offer more than 15 seats, unless more than 15 are already booked or held.
 * Never raises a departure.
 */
export async function capSharedDepartures(days: CleanupDays = {}) {
  const larger = await prisma.tourDeparture.findMany({
    where: { tour: { category: "SHARED" }, date: cleanupDates(days), status: { not: "CANCELLED" }, capacityTotal: { gt: SHARED_CAPACITY } },
    select: { id: true, capacityBooked: true, capacityHeld: true },
  });
  let lowered = 0;
  for (const d of larger) {
    if (d.capacityBooked + d.capacityHeld > SHARED_CAPACITY) continue;
    await prisma.tourDeparture.update({ where: { id: d.id }, data: { capacityTotal: SHARED_CAPACITY } });
    lowered++;
  }
  console.log(`  ✓ shared tours: at most ${SHARED_CAPACITY} seats (${lowered} departures lowered, ${larger.length - lowered} kept: already more booked)`);
}

async function main() {
  await seedFallbackSchedule(SEED_DAYS);
  await realignWinterDepartures();
  await realignSeasonFares();
  await retireRemovedTourDepartures();
  await retireOffScheduleDepartures();
  await alignCapacity();
  await capSharedDepartures();
}

if (!process.env.VITEST) main()
  .catch((err) => {
    console.error("❌ Error in seed-departures:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
