// Tests for guest booking lookup without login (POST /api/bookings/lookup).

import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import prisma from "@/lib/db/prisma";
import { createApp } from "@/app";
import { hashPassword, signToken } from "@/lib/auth/auth";
import { createBooking } from "@/modules/bookings/booking.repository";
import { createPackageBooking } from "@/modules/bookings/package-booking";
import { dateOnly, timeOfDay } from "@/lib/utils/time";

const app = createApp();
let sharedTourId = "";
let privateBanffId = "";
let privateIcefieldId = "";
let stopId = "";

async function departureFor(tourId: string, dateStr: string, price = 15000) {
  return prisma.tourDeparture.create({
    data: {
      tourId,
      date: dateOnly(dateStr),
      departureTime: timeOfDay("08:30"),
      capacityTotal: 10,
      price,
      childPrice: 7500,
      status: "ACTIVE",
      inventorySource: "LOCAL",
    },
  });
}

beforeAll(async () => {
  sharedTourId = (await prisma.tour.findFirstOrThrow({ where: { category: "SHARED", bookingMode: "BOKUN" } })).id;
  privateBanffId = (await prisma.tour.findUniqueOrThrow({ where: { slug: "banff-private-tour" } })).id;
  privateIcefieldId = (await prisma.tour.findUniqueOrThrow({ where: { slug: "icefields-jasper-private-tour" } })).id;
  stopId = (await prisma.shuttleStop.findFirstOrThrow()).id;
});

describe("POST /api/bookings/lookup (guest lookup without login)", () => {
  it("looks up a booking by lowercase reference + email without authentication and issues usable tokens", async () => {
    const dep = await departureFor(sharedTourId, "2029-07-10");
    const made = await createBooking({
      departureId: dep.id,
      pickupStopId: stopId,
      customerName: "Guest Lookup",
      customerEmail: "Guest.Lookup@Example.com",
      customerPhone: "+1 403 555 0191",
      adultsCount: 2,
      childrenCount: 1,
      infantsCount: 0,
    });
    expect(made.success).toBe(true);
    const ref = made.booking!.bookingReference;

    await prisma.booking.update({
      where: { bookingReference: ref },
      data: { bokunBookingId: "BOK-998877" },
    });

    // Unauthenticated GET /api/bookings?ref= still rejects without ?t=
    const unauthGet = await request(app).get(`/api/bookings?ref=${encodeURIComponent(ref)}`);
    expect(unauthGet.status).toBe(404);

    // Lowercase ref + trimmed uppercase email works
    const res = await request(app)
      .post("/api/bookings/lookup")
      .set("X-Forwarded-For", "198.51.100.10")
      .send({ reference: ref.toLowerCase(), email: "  GUEST.LOOKUP@example.com " });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.bookings).toHaveLength(1);
    const dto = res.body.bookings[0];
    expect(dto.bookingReference).toBe(ref);
    expect(dto.voucherToken).toBeTruthy();
    expect(dto.reviewToken).toBeTruthy();
    expect(dto.tourDeparture?.tour?.title).toBeTruthy();

    // Voucher code lookup also works
    const byVoucher = await request(app)
      .post("/api/bookings/lookup")
      .set("X-Forwarded-For", "198.51.100.11")
      .send({ reference: made.booking!.voucherCode.toLowerCase(), email: "guest.lookup@example.com" });
    expect(byVoucher.status).toBe(200);
    expect(byVoucher.body.bookings[0].bookingReference).toBe(ref);

    // Bókun confirmation ID lookup also works
    const byBokun = await request(app)
      .post("/api/bookings/lookup")
      .set("X-Forwarded-For", "198.51.100.12")
      .send({ reference: "bok-998877", email: "guest.lookup@example.com" });
    expect(byBokun.status).toBe(200);
    expect(byBokun.body.bookings[0].bookingReference).toBe(ref);

    // Issued voucherToken unlocks GET /api/bookings and voucher.pdf
    const authVoucher = await request(app).get(`/api/bookings?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(dto.voucherToken)}`);
    expect(authVoucher.status).toBe(200);
    const pdfRes = await request(app).get(`/api/bookings/voucher.pdf?ref=${encodeURIComponent(ref)}&t=${encodeURIComponent(dto.voucherToken)}`);
    expect(pdfRes.status).toBe(200);
  });

  it("refuses wrong email without leaking booking PII and returns 404 for unknown reference", async () => {
    const dep = await departureFor(sharedTourId, "2029-07-11");
    const made = await createBooking({
      departureId: dep.id,
      customerName: "Secret Traveler",
      customerEmail: "real.owner@example.com",
      customerPhone: "+1 403 555 0192",
      adultsCount: 1,
      childrenCount: 0,
      infantsCount: 0,
    });
    const ref = made.booking!.bookingReference;

    const wrongEmail = await request(app)
      .post("/api/bookings/lookup")
      .set("X-Forwarded-For", "198.51.100.13")
      .send({ reference: ref, email: "attacker@example.com" });
    expect(wrongEmail.status).toBe(403);
    expect(wrongEmail.body.code).toBe("EMAIL_MISMATCH");
    expect(wrongEmail.body.bookings).toBeUndefined();
    expect(JSON.stringify(wrongEmail.body)).not.toContain("Secret Traveler");

    const unknownRef = await request(app)
      .post("/api/bookings/lookup")
      .set("X-Forwarded-For", "198.51.100.14")
      .send({ reference: "VC-9999-00000", email: "someone@example.com" });
    expect(unknownRef.status).toBe(404);
    expect(unknownRef.body.code).toBe("NOT_FOUND");
  });

  it("works when signed in as unverified account and returns all multi-day package sibling bookings", async () => {
    const d1 = await departureFor(privateBanffId, "2029-08-15", 120000);
    const d2 = await departureFor(privateIcefieldId, "2029-08-16", 120000);
    const pkg = await createPackageBooking({
      packageSlug: "two-day-rockies-explorer-private",
      departureIds: [d1.id, d2.id],
      customerName: "Package Lookup Guest",
      customerEmail: "pkg.lookup@example.com",
      customerPhone: "+1 403 555 0193",
      adultsCount: 4,
      childrenCount: 0,
      infantsCount: 0,
    });
    expect(pkg.success).toBe(true);
    const refs = pkg.bookings!.map((b) => b.bookingReference);

    const user = await prisma.user.create({
      data: {
        email: "unverified.reader@example.com",
        name: "Unverified",
        role: "CUSTOMER",
        emailVerified: false,
        passwordHash: await hashPassword("ValidPassword123!"),
      },
    });
    const cookie = `vc_token=${signToken({ userId: user.id, email: user.email, role: "CUSTOMER", name: user.name })}`;

    const res = await request(app)
      .post("/api/bookings/lookup")
      .set("Cookie", cookie)
      .set("X-Forwarded-For", "198.51.100.15")
      .send({ reference: refs[1], email: "pkg.lookup@example.com" });
    expect(res.status).toBe(200);
    expect(res.body.bookings.map((b: { bookingReference: string }) => b.bookingReference).sort()).toEqual([...refs].sort());
    expect(res.body.bookings[0].trip?.days).toBe(2);
    expect(res.body.bookings[0].trip?.references).toEqual(refs);
    expect(res.body.bookings[0].voucherToken).toBeTruthy();
  });

  it("enforces per-reference lookup rate limit", async () => {
    const dep = await departureFor(sharedTourId, "2029-07-12");
    const made = await createBooking({
      departureId: dep.id,
      customerName: "Rate Limit Target",
      customerEmail: "ratelimit@example.com",
      customerPhone: "+1 403 555 0194",
      adultsCount: 1,
      childrenCount: 0,
      infantsCount: 0,
    });
    const ref = made.booking!.bookingReference;

    for (let i = 0; i < 10; i++) {
      const r = await request(app)
        .post("/api/bookings/lookup")
        .set("X-Forwarded-For", `198.51.100.${50 + i}`)
        .send({ reference: ref, email: "wrong@example.com" });
      expect(r.status).toBe(403);
    }
    const blocked = await request(app)
      .post("/api/bookings/lookup")
      .set("X-Forwarded-For", "198.51.100.70")
      .send({ reference: ref, email: "ratelimit@example.com" });
    expect(blocked.status).toBe(429);
  });
});
