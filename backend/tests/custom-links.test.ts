// Admin → Custom booking links (owner, 2026-12-12): staff build a private trip and agree a price;
// the customer opens a private link and pays in full, or a part payment and then the balance.

import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import prisma from "@/lib/db/prisma";
import { createApp } from "@/app";
import { signToken } from "@/lib/auth/auth";
import { linkTotals } from "@/modules/custom-links/custom-link.schema";

const app = createApp();
let adminCookie = "";
let dispatcherCookie = "";

const policy = (points: string[]) => ({ includeInEmail: true, showLink: false, url: "", points });
const future = (days: number) => new Date(Date.now() + days * 86_400_000);
const day = (days: number) => future(days).toISOString().slice(0, 10);

const body = (over: Record<string, unknown> = {}) => ({
  tripType: "Custom itinerary",
  title: "Anniversary in Banff",
  customerName: "Alex Morgan",
  customerEmail: "alex@example.com",
  customerPhone: "+1 4035550100",
  guests: 4,
  departureDate: day(40),
  expiresAt: future(7).toISOString(),
  packageSlugs: ["banff-private-tour"],
  showItinerary: true,
  days: [
    { date: day(40), startTime: "08:00", endTime: "18:00", title: "Banff and Lake Louise", basePriceCents: 120000, pickup: "Fairmont Banff Springs", dropoff: "", description: "08:00 AM – Hotel pickup", charges: [{ label: "Gondola tickets", amountCents: 30000 }] },
    { date: day(41), startTime: "08:00", endTime: "18:00", title: "Icefields Parkway", basePriceCents: 100000, pickup: "", dropoff: "", description: "", charges: [] },
  ],
  discountedCents: 230000,
  taxPercent: 5,
  allowPartPayment: false,
  notes: "Includes park fees.",
  policies: { privacy: policy(["We use your details to run your trip."]), terms: policy(["Prices are in CAD."]), cancellation: policy(["Full refund up to 72 hours before."]) },
  sendEmail: true,
  ...over,
});

beforeAll(async () => {
  const admin = await prisma.user.findFirstOrThrow({ where: { role: "ADMIN" } });
  const dispatcher = await prisma.user.findFirstOrThrow({ where: { role: "DISPATCHER" } });
  const cookie = (u: typeof admin) => `vc_token=${signToken({ userId: u.id, email: u.email, role: u.role, name: u.name })}`;
  adminCookie = cookie(admin);
  dispatcherCookie = cookie(dispatcher);
});

const tokenOf = (url: string) => url.split("/custom-booking/")[1];

describe("custom booking links", () => {
  it("prices days and charges, then the discount, then tax once", () => {
    const t = linkTotals([{ basePriceCents: 120000, charges: [{ label: "x", amountCents: 30000 }] }, { basePriceCents: 100000, charges: [] }], 230000, 5);
    expect(t).toEqual({ regularCents: 250000, discountedCents: 230000, discountCents: 20000, taxBasisPoints: 500, taxCents: 11500, totalCents: 241500 });
    expect(linkTotals([{ basePriceCents: 1000, charges: [] }], null, 0).totalCents).toBe(1000);
  });

  it("is for admins and operators only", async () => {
    expect((await request(app).post("/api/admin/custom-links").send(body())).status).toBe(403);
    expect((await request(app).post("/api/admin/custom-links").set("Cookie", dispatcherCookie).send(body())).status).toBe(403);
  });

  it("refuses a discount above the regular price, a past expiry and a bad part payment", async () => {
    const dear = await request(app).post("/api/admin/custom-links").set("Cookie", adminCookie).send(body({ discountedCents: 999999 }));
    expect(dear.status).toBe(400);
    const past = await request(app).post("/api/admin/custom-links").set("Cookie", adminCookie).send(body({ expiresAt: future(-1).toISOString() }));
    expect(past.status).toBe(400);
    const part = await request(app).post("/api/admin/custom-links").set("Cookie", adminCookie).send(body({ allowPartPayment: true, partPaymentCents: 999999 }));
    expect(part.status).toBe(400);
  });

  it("creates a link with server totals; the customer sees the trip and pays in full", async () => {
    const res = await request(app).post("/api/admin/custom-links").set("Cookie", adminCookie).send(body({ discountedCents: 230000 }));
    expect(res.status).toBe(201);
    expect(res.body.link.totalCents).toBe(241500);
    expect(res.body.emailed).toBe(true);
    const token = tokenOf(res.body.url);

    const view = await request(app).get(`/api/custom-links/${token}`);
    expect(view.status).toBe(200);
    expect(view.body.booking).toMatchObject({ state: "open", title: "Anniversary in Banff", totalCents: 241500, taxCents: 11500, discountCents: 20000 });
    expect(view.body.booking.days[0].subtotalCents).toBe(150000);
    expect(JSON.stringify(view.body)).not.toContain(res.body.link.id);

    const pay = await request(app).post(`/api/custom-links/${token}/pay`).send({ plan: "FULL" });
    expect(pay.body).toMatchObject({ success: true, paid: true });
    const after = await request(app).get(`/api/custom-links/${token}`);
    expect(after.body.booking).toMatchObject({ state: "paid", paidCents: 241500, balanceCents: 0 });
    const saved = await prisma.customBookingLink.findUniqueOrThrow({ where: { token } });
    expect(saved.status).toBe("PAID");
    // Paying again does nothing.
    expect((await request(app).post(`/api/custom-links/${token}/pay`).send({ plan: "FULL" })).body.paid).toBe(true);
    expect(await prisma.customBookingPayment.count({ where: { linkId: saved.id, status: "SUCCEEDED" } })).toBe(1);
  });

  it("takes a part payment, then the balance", async () => {
    const res = await request(app).post("/api/admin/custom-links").set("Cookie", adminCookie).send(body({ discountedCents: null, taxPercent: 0, allowPartPayment: true, partPaymentCents: 50000, balanceDueDate: day(30) }));
    expect(res.status).toBe(201);
    const token = tokenOf(res.body.url);
    expect((await request(app).post(`/api/custom-links/${token}/pay`).send({ plan: "BALANCE" })).status).toBe(400);
    expect((await request(app).post(`/api/custom-links/${token}/pay`).send({ plan: "PART" })).body.paid).toBe(true);
    const mid = await request(app).get(`/api/custom-links/${token}`);
    expect(mid.body.booking).toMatchObject({ state: "part_paid", paidCents: 50000, balanceCents: 200000, allowPartPayment: false });
    expect((await request(app).post(`/api/custom-links/${token}/pay`).send({ plan: "FULL" })).status).toBe(400);
    expect((await request(app).post(`/api/custom-links/${token}/pay`).send({ plan: "BALANCE" })).body.paid).toBe(true);
    expect((await request(app).get(`/api/custom-links/${token}`)).body.booking.state).toBe("paid");
  });

  it("stops payments on a revoked or expired link and lists links for staff", async () => {
    const res = await request(app).post("/api/admin/custom-links").set("Cookie", adminCookie).send(body({ sendEmail: false, title: "Revoke me" }));
    const token = tokenOf(res.body.url);
    const revoked = await request(app).post(`/api/admin/custom-links/${res.body.link.id}/revoke`).set("Cookie", adminCookie);
    expect(revoked.body.link.status).toBe("REVOKED");
    expect((await request(app).post(`/api/custom-links/${token}/pay`).send({ plan: "FULL" })).status).toBe(409);
    expect((await request(app).get(`/api/custom-links/${token}`)).body.booking.state).toBe("revoked");

    const other = await request(app).post("/api/admin/custom-links").set("Cookie", adminCookie).send(body({ sendEmail: false, title: "Expire me" }));
    await prisma.customBookingLink.update({ where: { id: other.body.link.id }, data: { expiresAt: future(-1) } });
    expect((await request(app).post(`/api/custom-links/${tokenOf(other.body.url)}/pay`).send({ plan: "FULL" })).status).toBe(409);

    const list = await request(app).get("/api/admin/custom-links?q=Revoke").set("Cookie", adminCookie);
    expect(list.status).toBe(200);
    expect(list.body.links[0]).toMatchObject({ title: "Revoke me", status: "REVOKED" });
    expect((await request(app).get("/api/custom-links/not-a-real-token-123456789")).status).toBe(404);
  });
});
