// Promo codes staff create in Admin → Promo codes: the checkout's Apply button, the booking's
// price, date windows, on/off, use limits (expired unpaid bookings give their use back), fixed
// amounts capped at the fare, the PROMO_CODES setting still working, and admin-only editing.

import { describe, it, expect, beforeAll, afterEach } from "vitest";
import request from "supertest";
import prisma from "@/lib/db/prisma";
import { createApp } from "@/app";
import { signToken } from "@/lib/auth/auth";
import { createBooking } from "@/modules/bookings/booking.repository";
import { setPaymentProviderForTests, type IPaymentProvider } from "@/lib/payment/payment.provider";
import { dateOnly, timeOfDay, todayInMountainTime } from "@/lib/utils/time";

const app = createApp();
let adminCookie = "";
let dispatcherCookie = "";
let tourId = "";
let day = 0;

const cookieFor = (u: { id: string; email: string; role: string; name: string }) =>
  `vc_token=${signToken({ userId: u.id, email: u.email, role: u.role as never, name: u.name })}`;

async function departure(capacityTotal = 8, forTour = tourId) {
  day += 1;
  const date = new Date(Date.UTC(2028, 4, 1 + day)).toISOString().slice(0, 10);
  return prisma.tourDeparture.create({
    data: { tourId: forTour, date: dateOnly(date), departureTime: timeOfDay("08:30"), capacityTotal, price: 20000, childPrice: 10000, status: "ACTIVE", inventorySource: "LOCAL" },
  });
}

const guest = (departureId: string, n: number, promoCode?: string) => ({
  departureId,
  customerName: `Promo Guest ${n}`,
  customerEmail: `promo.guest${n}@example.com`,
  customerPhone: "+1 403 555 0177",
  adultsCount: 2,
  childrenCount: 0,
  infantsCount: 0,
  promoCode,
});

const unpaid: IPaymentProvider = {
  name: "stripe",
  async createPaymentIntent(req) {
    return { clientSecret: "cs", intentId: `pi_${req.bookingReference}`, amount: req.amount, currency: req.currency, paid: false };
  },
  async refundPayment() {
    return { success: true, refundId: "re" };
  },
};

const create = (body: Record<string, unknown>) => request(app).post("/api/admin/promo-codes").set("Cookie", adminCookie).send(body);
// Each test checks from its own address, so the Apply rate limit (20 a minute) never trips.
let ip = 0;
const quote = (departureId: string, promoCode: string) => request(app).post("/api/pricing/quote").set("X-Forwarded-For", `198.51.100.${ip}`).send({ departureId, adultsCount: 2, promoCode });

beforeAll(async () => {
  const admin = await prisma.user.findFirstOrThrow({ where: { role: "ADMIN" } });
  const dispatcher = await prisma.user.findFirstOrThrow({ where: { role: "DISPATCHER" } });
  adminCookie = cookieFor(admin);
  dispatcherCookie = cookieFor(dispatcher);
  tourId = (await prisma.tour.findFirstOrThrow({ where: { category: "SHARED", bookingMode: "BOKUN" } })).id;
});

afterEach(() => {
  setPaymentProviderForTests(null);
  ip += 1;
});

describe("promo codes", () => {
  it("an admin creates a percent code; Apply succeeds and the booking is charged the discounted price", async () => {
    const made = await create({ code: "welcome15", kind: "PERCENT", value: 15, note: "Newsletter" });
    expect(made.status).toBe(201);
    expect(made.body.promo.code).toBe("WELCOME15");

    const dep = await departure();
    const q = await quote(dep.id, " Welcome15 ");
    expect(q.status).toBe(200);
    expect(q.body).toMatchObject({ success: true, promoCode: "WELCOME15", discountPercent: 15, amountOff: 0, discountAmount: 60 });
    expect(q.body.message).toContain("15% off");

    const result = await createBooking(guest(dep.id, 1, "welcome15"));
    expect(result.success).toBe(true);
    const b = await prisma.booking.findUniqueOrThrow({ where: { id: result.booking!.id } });
    expect(b.totalAmount).toBe(34000);
    expect(b.priceSnapshot).toMatchObject({ fareCents: 40000, discountCents: 6000, promo: { code: "WELCOME15", percent: 15 } });

    const list = await request(app).get("/api/admin/promo-codes").set("Cookie", adminCookie);
    const row = list.body.promos.find((p: { code: string }) => p.code === "WELCOME15");
    expect(row).toMatchObject({ kind: "PERCENT", value: 15, uses: 1, paidBookings: 1, state: "LIVE", label: "15% off" });
    expect(list.body.fromSettings.map((p: { code: string }) => p.code)).toContain("BANFF10");
  });

  it("a fixed-amount code takes off at most the fare", async () => {
    expect((await create({ code: "SAVE50", kind: "AMOUNT", value: 50 })).status).toBe(201);
    expect((await create({ code: "HUGE", kind: "AMOUNT", value: 5000 })).status).toBe(201);
    const dep = await departure();
    const q = await quote(dep.id, "save50");
    expect(q.body).toMatchObject({ success: true, discountPercent: 0, amountOff: 50, discountAmount: 50 });
    const r = await createBooking(guest(dep.id, 2, "SAVE50"));
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: r.booking!.id } })).totalAmount).toBe(35000);

    const dep2 = await departure();
    const r2 = await createBooking(guest(dep2.id, 3, "HUGE"));
    expect(r2.success).toBe(true);
    const b2 = await prisma.booking.findUniqueOrThrow({ where: { id: r2.booking!.id } });
    expect(b2.totalAmount).toBe(0);
    expect(b2.status).toBe("CONFIRMED"); // free bookings need no payment
  });

  it("refuses codes that are off, not started, expired or used up, with a clear message", async () => {
    const today = todayInMountainTime();
    const plus = (n: number) => {
      const d = dateOnly(today);
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
    await create({ code: "OFFCODE", kind: "PERCENT", value: 10, isActive: false });
    await create({ code: "LATER", kind: "PERCENT", value: 10, startsOn: plus(3) });
    await create({ code: "OLD", kind: "PERCENT", value: 10, startsOn: plus(-10), endsOn: plus(-1) });
    await create({ code: "TODAYONLY", kind: "PERCENT", value: 10, startsOn: today, endsOn: today });
    const dep = await departure();
    expect((await quote(dep.id, "OFFCODE")).body.error).toMatch(/no longer active/);
    expect((await quote(dep.id, "LATER")).body.error).toMatch(/isn't active yet/);
    expect((await quote(dep.id, "OLD")).body.error).toMatch(/expired/);
    expect((await quote(dep.id, "TODAYONLY")).status).toBe(200);
    expect((await quote(dep.id, "NOPE123")).status).toBe(404);

    // A code applied at checkout that expires before the guest pays: the booking is refused, not overcharged.
    const refused = await createBooking(guest(dep.id, 4, "OLD"));
    expect(refused.success).toBe(false);
    expect(refused.error).toMatch(/expired/);
    // An unknown code (e.g. a partner voucher) is ignored, as before.
    const ignored = await createBooking(guest(dep.id, 5, "NOPE123"));
    expect(ignored.success).toBe(true);
  });

  it("counts uses; an unpaid booking that expires gives its use back", async () => {
    await create({ code: "ONCE", kind: "PERCENT", value: 20, maxUses: 1 });
    setPaymentProviderForTests(unpaid);
    const dep = await departure();
    const first = await createBooking(guest(dep.id, 6, "ONCE"));
    expect(first.success).toBe(true);
    expect((await quote(dep.id, "ONCE")).body.error).toMatch(/fully used/);
    const second = await createBooking(guest(dep.id, 7, "ONCE"));
    expect(second.success).toBe(false);

    await prisma.booking.update({ where: { id: first.booking!.id }, data: { status: "EXPIRED" } });
    expect((await quote(dep.id, "ONCE")).status).toBe(200);
  });

  it("still accepts codes from the PROMO_CODES setting, and a table code overrides one", async () => {
    const dep = await departure();
    expect((await quote(dep.id, "banff10")).body).toMatchObject({ success: true, discountPercent: 10 });
    const off = await create({ code: "BANFF10", kind: "PERCENT", value: 10, isActive: false });
    expect(off.status).toBe(201);
    expect((await quote(dep.id, "BANFF10")).status).toBe(404);
    await request(app).delete(`/api/admin/promo-codes/${off.body.promo.id}`).set("Cookie", adminCookie);
    expect((await quote(dep.id, "BANFF10")).status).toBe(200);
  });

  it("Where does it apply: a code works only on the chosen shared tours, private tours and shuttles", async () => {
    const shuttleTour = await prisma.tour.findFirstOrThrow({ where: { category: "SHUTTLE" } });
    const privateTour = await prisma.tour.findFirstOrThrow({ where: { category: "PRIVATE" } });
    expect((await create({ code: "NOWHERE", kind: "PERCENT", value: 10, appliesTo: [] })).status).toBe(400);
    const made = await create({ code: "SHUTTLE20", kind: "PERCENT", value: 20, appliesTo: ["SHUTTLE"] });
    expect(made.status).toBe(201);
    expect(made.body.promo.appliesTo).toEqual(["SHUTTLE"]);
    await create({ code: "PRIVSHUT", kind: "PERCENT", value: 10, appliesTo: ["SHUTTLE", "PRIVATE"] });
    await create({ code: "ALL3", kind: "PERCENT", value: 10, appliesTo: ["PRIVATE", "SHARED", "SHUTTLE"] });

    const shared = await departure();
    const shuttle = await departure(12, shuttleTour.id);
    const priv = await departure(13, privateTour.id);

    // Shuttle-only code: refused on a shared tour (Apply and booking), accepted on a shuttle.
    const sharedQuote = await quote(shared.id, "shuttle20");
    expect(sharedQuote.status).toBe(404);
    expect(sharedQuote.body.error).toMatch(/works on shuttles only/);
    const refused = await createBooking(guest(shared.id, 20, "SHUTTLE20"));
    expect(refused.success).toBe(false);
    expect(refused.error).toMatch(/shuttles only/);
    expect((await quote(shuttle.id, "SHUTTLE20")).body).toMatchObject({ success: true, discountPercent: 20 });
    const ok = await createBooking(guest(shuttle.id, 21, "SHUTTLE20"));
    expect(ok.success).toBe(true);
    const b = await prisma.booking.findUniqueOrThrow({ where: { id: ok.booking!.id } });
    expect((b.priceSnapshot as { promo?: { code?: string } }).promo?.code).toBe("SHUTTLE20");

    // Two of three.
    expect((await quote(priv.id, "PRIVSHUT")).status).toBe(200);
    expect((await quote(shuttle.id, "PRIVSHUT")).status).toBe(200);
    expect((await quote(shared.id, "PRIVSHUT")).body.error).toMatch(/private tours and shuttles only/);
    // All three, and codes saved before this setting (empty list) work everywhere.
    for (const d of [shared, shuttle, priv]) expect((await quote(d.id, "ALL3")).status).toBe(200);
    const legacy = await prisma.promoCode.create({ data: { code: "LEGACY5", percentOff: 5 } });
    expect(legacy.appliesTo).toEqual([]);
    for (const d of [shared, shuttle, priv]) expect((await quote(d.id, "LEGACY5")).status).toBe(200);
    const list = await request(app).get("/api/admin/promo-codes").set("Cookie", adminCookie);
    expect(list.body.promos.find((p: { code: string }) => p.code === "LEGACY5").appliesTo).toEqual(["SHARED", "PRIVATE", "SHUTTLE", "AIRPORT_TRANSFER"]);

    // Editing where it applies; a package checks every day's tour.
    const edited = await request(app).patch(`/api/admin/promo-codes/${made.body.promo.id}`).set("Cookie", adminCookie).send({ appliesTo: ["SHARED"] });
    expect(edited.body.promo.appliesTo).toEqual(["SHARED"]);
    expect((await quote(shared.id, "SHUTTLE20")).status).toBe(200);
    const pkgShared = await request(app).post("/api/pricing/promo").set("X-Forwarded-For", "198.51.100.250").send({ promoCode: "SHUTTLE20", packageSlug: "two-day-rockies-explorer" });
    expect(pkgShared.status).toBe(200);
    const pkgPrivate = await request(app).post("/api/pricing/promo").set("X-Forwarded-For", "198.51.100.250").send({ promoCode: "SHUTTLE20", packageSlug: "two-day-rockies-explorer-private" });
    expect(pkgPrivate.status).toBe(404);
  });

  it("only admins create, edit and delete; values and dates are checked", async () => {
    expect((await request(app).post("/api/admin/promo-codes").set("Cookie", dispatcherCookie).send({ code: "NOPE", kind: "PERCENT", value: 5 })).status).toBe(403);
    expect((await request(app).get("/api/admin/promo-codes").set("Cookie", dispatcherCookie)).status).toBe(403);
    expect((await create({ code: "BAD CODE", kind: "PERCENT", value: 5 })).status).toBe(400);
    expect((await create({ code: "TOOMUCH", kind: "PERCENT", value: 150 })).status).toBe(400);
    expect((await create({ code: "BACKWARDS", kind: "PERCENT", value: 5, startsOn: "2027-05-10", endsOn: "2027-05-01" })).status).toBe(400);
    const made = await create({ code: "EDITME", kind: "PERCENT", value: 5 });
    expect((await create({ code: "editme", kind: "PERCENT", value: 5 })).status).toBe(409);
    const edited = await request(app).patch(`/api/admin/promo-codes/${made.body.promo.id}`).set("Cookie", adminCookie).send({ kind: "AMOUNT", value: 25, maxUses: 3 });
    expect(edited.status).toBe(200);
    expect(edited.body.promo).toMatchObject({ percentOff: null, amountOffCents: 2500, maxUses: 3 });
    expect(await prisma.auditLog.count({ where: { entityType: "PromoCode", entityId: made.body.promo.id } })).toBe(2);
  });

  it("AIRPORT_TRANSFER 100% coupon makes airport transfer $0, keeps tour fare unchanged, enforces limits, and refuses regular tours", async () => {
    const made = await create({
      code: "FREEAIRPORT100",
      kind: "PERCENT",
      value: 100,
      appliesTo: ["AIRPORT_TRANSFER"],
      startsOn: "2020-01-01",
      endsOn: "2099-12-31",
      maxUses: 1,
      note: "Complimentary airport transfer",
    });
    expect(made.status).toBe(201);
    expect(made.body.promo.appliesTo).toEqual(["AIRPORT_TRANSFER"]);

    const shared = await departure();
    const privateTour = await prisma.tour.findFirstOrThrow({ where: { category: "PRIVATE" } });
    const priv = await departure(13, privateTour.id);

    // Rejected on regular shared tours (quote + booking)
    const sharedQuote = await quote(shared.id, "FREEAIRPORT100");
    expect(sharedQuote.status).toBe(404);
    expect(sharedQuote.body.error).toMatch(/airport transfers only/);
    const sharedBook = await createBooking(guest(shared.id, 31, "FREEAIRPORT100"));
    expect(sharedBook.success).toBe(false);
    expect(sharedBook.error).toMatch(/airport transfers only/);

    // Rejected on private tour without an airport transfer
    const privNoTransferBook = await createBooking({
      ...guest(priv.id, 32, "FREEAIRPORT100"),
      adultsCount: 2,
    });
    expect(privNoTransferBook.success).toBe(false);
    expect(privNoTransferBook.error).toMatch(/airport transfers only/i);

    // /api/pricing/promo rejects without airport transfer, accepts with airport transfer
    const pkgNoXfer = await request(app)
      .post("/api/pricing/promo")
      .set("X-Forwarded-For", "198.51.100.251")
      .send({ promoCode: "FREEAIRPORT100", packageSlug: "two-day-rockies-explorer-private", hasAirportTransfer: false });
    expect(pkgNoXfer.status).toBe(404);
    const pkgShared = await request(app)
      .post("/api/pricing/promo")
      .set("X-Forwarded-For", "198.51.100.251")
      .send({ promoCode: "FREEAIRPORT100", packageSlug: "two-day-rockies-explorer", hasAirportTransfer: true });
    expect(pkgShared.status).toBe(404);
    const pkgOk = await request(app)
      .post("/api/pricing/promo")
      .set("X-Forwarded-For", "198.51.100.251")
      .send({ promoCode: "FREEAIRPORT100", packageSlug: "two-day-rockies-explorer-private", hasAirportTransfer: true });
    expect(pkgOk.status).toBe(200);
    expect(pkgOk.body).toMatchObject({ success: true, discountPercent: 100, appliesToTours: false, appliesToAirportTransfer: true });

    // Applied to private tour with priced airport transfer: transfer payable becomes $0, tour fare stays $200.00 (20000 cents)
    const ok = await createBooking({
      ...guest(priv.id, 33, "FREEAIRPORT100"),
      adultsCount: 2,
      airportTransfer: {
        type: "ARRIVAL",
        area: "BANFF",
        arrivalDate: "2028-07-01",
        arrivalTime: "14:00",
        from: "Calgary Airport (YYC)",
        to: "Fairmont Banff Springs",
      },
    });
    expect(ok.success).toBe(true);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: ok.booking!.id }, include: { items: true } });
    expect(booking.subtotal).toBe(20000);
    expect(booking.addOnsTotal).toBe(0);
    expect(booking.totalAmount).toBe(20000);
    expect(booking.priceSnapshot).toMatchObject({
      fareCents: 20000,
      discountCents: 0,
      promo: { code: "FREEAIRPORT100", transferOnly: true, appliesTo: ["AIRPORT_TRANSFER"] },
      airportTransfer: { priceCents: 36400, discountCents: 36400, promoCode: "FREEAIRPORT100" },
    });
    expect(booking.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Calgary Airport transfer, arrival only (Banff)", price: 36400 }),
        expect.objectContaining({ name: "Promo FREEAIRPORT100: airport transfer discount", price: -36400 }),
      ]),
    );

    // Usage limit enforced on second attempt
    const priv2 = await departure(13, privateTour.id);
    const second = await createBooking({
      ...guest(priv2.id, 34, "FREEAIRPORT100"),
      adultsCount: 2,
      airportTransfer: {
        type: "ARRIVAL",
        area: "BANFF",
        arrivalDate: "2028-07-02",
        arrivalTime: "14:00",
        from: "Calgary Airport (YYC)",
        to: "Fairmont Banff Springs",
      },
    });
    expect(second.success).toBe(false);
    expect(second.error).toMatch(/fully used|limit|reached/i);
  });
});
