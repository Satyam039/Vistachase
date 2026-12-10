// Tests for Feature 3 (Admin Bookings Upcoming Confirmed default) & Feature 4 (Admin Download Reports).

import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import prisma from "@/lib/db/prisma";
import { createApp } from "@/app";
import { signToken, hashPassword } from "@/lib/auth/auth";
import { dateOnly, timeOfDay, todayInMountainTime, addDaysMountain } from "@/lib/utils/time";
import {
  classifyBookingCategory,
  computeBookingFinancials,
  resolveReportDateRange,
  ReportValidationError,
} from "@/modules/admin/booking-reports";
import { csvReportCell, reportToXlsx } from "@/modules/admin/booking-report-export";

const app = createApp();
let adminCookie = "";
let operatorCookie = "";
let dispatcherCookie = "";
let customerCookie = "";

let sharedBanffId = "";
let privateBanffId = "";
let shuttleTourId = "";
let stopCanmoreId = "";

const cookieFor = (u: { id: string; email: string; role: string; name: string }) =>
  `vc_token=${signToken({ userId: u.id, email: u.email, role: u.role as never, name: u.name })}`;

beforeAll(async () => {
  const admin = await prisma.user.findFirstOrThrow({ where: { role: "ADMIN" } });
  const dispatcher = await prisma.user.findFirstOrThrow({ where: { role: "DISPATCHER" } });
  const hash = await hashPassword("ValidPassword123!");
  const operator = await prisma.user.create({
    data: { email: `op-report-${Date.now()}@example.com`, name: "Report Operator", role: "OPERATOR", emailVerified: true, passwordHash: hash },
  });
  const customer = await prisma.user.findFirstOrThrow({ where: { role: "CUSTOMER" } });

  adminCookie = cookieFor(admin);
  operatorCookie = cookieFor(operator);
  dispatcherCookie = cookieFor(dispatcher);
  customerCookie = cookieFor(customer);

  sharedBanffId = (await prisma.tour.findUniqueOrThrow({ where: { slug: "banff-highlights-tour" } })).id;
  privateBanffId = (await prisma.tour.findUniqueOrThrow({ where: { slug: "banff-private-tour" } })).id;
  shuttleTourId = (await prisma.tour.findFirstOrThrow({ where: { category: "SHUTTLE" } })).id;
  stopCanmoreId = (await prisma.shuttleStop.findFirstOrThrow({ where: { town: { contains: "Canmore" } } })).id;
});

describe("Booking Report Pure Unit Helpers", () => {
  it("resolves 7d, 14d, 15d, month, and custom Mountain Time windows", () => {
    const fixedNow = new Date("2027-07-15T18:00:00Z"); // 2027-07-15 12:00 MDT
    expect(resolveReportDateRange({ period: "7d" }, fixedNow)).toMatchObject({ from: "2027-07-09", to: "2027-07-15" });
    expect(resolveReportDateRange({ period: "14d" }, fixedNow)).toMatchObject({ from: "2027-07-02", to: "2027-07-15" });
    expect(resolveReportDateRange({ period: "15d" }, fixedNow)).toMatchObject({ from: "2027-07-01", to: "2027-07-15" });
    expect(resolveReportDateRange({ period: "month", month: "2027-02" }, fixedNow)).toMatchObject({ from: "2027-02-01", to: "2027-02-28" });
    expect(resolveReportDateRange({ period: "custom", from: "2027-06-01", to: "2027-06-30" }, fixedNow)).toMatchObject({
      from: "2027-06-01",
      to: "2027-06-30",
    });
    expect(() => resolveReportDateRange({ period: "custom", from: "2027-06-15", to: "2027-06-01" })).toThrow(ReportValidationError);
  });

  it("classifies tour categories consistently across day tours, packages, shuttles, and legacy tours", () => {
    expect(classifyBookingCategory({ slug: "banff-highlights-tour", category: "SHARED" })).toBe("SHARED_BANFF");
    expect(classifyBookingCategory({ slug: "shared-tours-icefields-jasper", category: "SHARED" })).toBe("SHARED_ICEFIELD");
    expect(classifyBookingCategory({ slug: "banff-private-tour", category: "PRIVATE" })).toBe("PRIVATE_BANFF");
    expect(classifyBookingCategory({ slug: "icefields-jasper-private-tour", category: "PRIVATE" })).toBe("PRIVATE_ICEFIELD");
    expect(
      classifyBookingCategory({ slug: "banff-highlights-tour", priceSnapshot: { package: { slug: "two-day-rockies-explorer" } } }),
    ).toBe("TWO_DAY");
    expect(
      classifyBookingCategory({ slug: "banff-private-tour", priceSnapshot: { package: { slug: "two-day-rockies-explorer-private" } } }),
    ).toBe("TWO_DAY");
    expect(
      classifyBookingCategory({ slug: "banff-private-tour", priceSnapshot: { package: { slug: "three-day-rockies-discovery" } } }),
    ).toBe("THREE_DAY");
    expect(
      classifyBookingCategory({ slug: "icefields-jasper-private-tour", priceSnapshot: { package: { slug: "four-day-rockies-and-jasper" } } }),
    ).toBe("FOUR_DAY");
    expect(classifyBookingCategory({ slug: "moraine-lake-shuttle", category: "SHUTTLE", shuttleRouteId: "r1" })).toBe("SHUTTLES");
    expect(classifyBookingCategory({ slug: "winter-special", category: "SHARED" })).toBe("HISTORICAL_OTHER");
  });

  it("reconciles financials for paid, partial deposit, $0 free, cancelled & refunded bookings", () => {
    expect(
      computeBookingFinancials({
        status: "CONFIRMED",
        totalAmount: 10000,
        paymentPlan: "FULL",
        depositAmount: null,
        priceSnapshot: null,
        payments: [{ amount: 10000, status: "SUCCEEDED" }],
        flags: [],
      }),
    ).toMatchObject({ amountPaidCents: 10000, outstandingCents: 0, paymentStatus: "PAID", isCancelled: false });

    expect(
      computeBookingFinancials({
        status: "CONFIRMED",
        totalAmount: 200000,
        paymentPlan: "DEPOSIT",
        depositAmount: 40000,
        priceSnapshot: null,
        payments: [{ amount: 40000, status: "SUCCEEDED" }],
        flags: [],
      }),
    ).toMatchObject({ amountPaidCents: 40000, outstandingCents: 160000, paymentStatus: "PARTIALLY PAID" });

    expect(
      computeBookingFinancials({
        status: "CONFIRMED",
        totalAmount: 0,
        paymentPlan: "FULL",
        depositAmount: null,
        priceSnapshot: null,
        payments: [],
        flags: [],
      }),
    ).toMatchObject({ amountPaidCents: 0, outstandingCents: 0, paymentStatus: "FREE ($0)" });

    expect(
      computeBookingFinancials({
        status: "REFUNDED",
        totalAmount: 50000,
        paymentPlan: "FULL",
        depositAmount: null,
        priceSnapshot: null,
        payments: [{ amount: 50000, status: "REFUNDED" }],
        flags: [{ type: "REFUND_DUE", status: "RESOLVED", amountCents: 45000 }],
      }),
    ).toMatchObject({ amountPaidCents: 5000, refundedCents: 45000, outstandingCents: 0, paymentStatus: "REFUNDED", isCancelled: true });
  });

  it("neutralizes CSV formula injection characters and builds a valid Excel workbook", async () => {
    expect(csvReportCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(csvReportCell("+14035550100")).toBe("'+14035550100");
    expect(csvReportCell("-100")).toBe("'-100");
    expect(csvReportCell("@SUM(A1)")).toBe("'@SUM(A1)");

    const buf = await reportToXlsx({
      range: { period: "7d", dateField: "tour", from: "2027-07-01", to: "2027-07-07", month: "2027-07" },
      categories: null,
      summary: {
        totalBookings: 1,
        confirmedBookings: 1,
        pendingBookings: 0,
        cancelledBookings: 0,
        confirmedAdults: 2,
        confirmedChildren: 0,
        confirmedInfants: 0,
        confirmedTotalPassengers: 2,
        totalBookingValueCents: 30000,
        amountCollectedCents: 30000,
        outstandingBalanceCents: 0,
        refundedAmountCents: 0,
        airportTransferBookings: 0,
        currency: "CAD",
      },
      rows: [
        {
          id: "b1",
          bookingReference: "VC-2027-10001",
          bookedAt: "2027-07-01T12:00:00.000Z",
          bookedDateMT: "2027-07-01",
          customerName: "Excel Guest",
          customerEmail: "excel@example.com",
          customerPhone: "+1 403 555 0100",
          tourName: "SHARED - BANFF & YOHO DISCOVERY",
          tripReference: null,
          tripDayLabel: null,
          categoryKey: "SHARED_BANFF",
          categoryLabel: "Shared Banff & Yoho",
          hasAirportTransfer: false,
          airportTransferSummary: null,
          tourDate: "2027-07-05",
          departureTime: "08:30",
          pickupLocation: "Mount Royal Hotel (Banff)",
          pickupTime: "08:30",
          adultsCount: 2,
          childrenCount: 0,
          infantsCount: 0,
          totalPassengers: 2,
          totalSeats: 2,
          paymentPlan: "FULL",
          totalAmountCents: 30000,
          amountPaidCents: 30000,
          outstandingCents: 0,
          refundedCents: 0,
          discountCents: 0,
          promoCode: null,
          transferNetCents: null,
          currency: "CAD",
          paymentStatus: "PAID",
          bookingStatus: "CONFIRMED",
          bookingSource: "Website",
          bokunBookingId: null,
          bokunSyncStatus: "NOT_REQUIRED",
          isCancelled: false,
          isConfirmedActive: true,
        },
      ],
      totalRows: 1,
      page: 1,
      limit: 1,
      totalPages: 1,
    });
    // PK zip magic bytes for .xlsx
    expect(buf.subarray(0, 2).toString()).toBe("PK");
  });
});

describe("Admin Bookings Upcoming Default & Reports Endpoints", () => {
  it("defaults /api/admin/bookings to upcoming CONFIRMED nearest first, supports Past & All views and passenger/pickup fields", async () => {
    const today = todayInMountainTime();
    const yesterday = addDaysMountain(today, -1);
    const tomorrow = addDaysMountain(today, 1);
    const nextWeek = addDaysMountain(today, 7);

    const depPast = await prisma.tourDeparture.create({
      data: { tourId: sharedBanffId, date: dateOnly(yesterday), departureTime: timeOfDay("09:00"), capacityTotal: 10, price: 15000, status: "ACTIVE", inventorySource: "LOCAL" },
    });
    const depNear = await prisma.tourDeparture.create({
      data: { tourId: sharedBanffId, date: dateOnly(tomorrow), departureTime: timeOfDay("09:00"), capacityTotal: 10, price: 15000, status: "ACTIVE", inventorySource: "LOCAL" },
    });
    const depFar = await prisma.tourDeparture.create({
      data: { tourId: privateBanffId, date: dateOnly(nextWeek), departureTime: timeOfDay("09:30"), capacityTotal: 1, price: 120000, status: "ACTIVE", inventorySource: "LOCAL" },
    });

    await prisma.booking.createMany({
      data: [
        {
          bookingReference: "VC-ADMIN-PAST1",
          voucherCode: "VCH-ADMIN-PAST1",
          tourDepartureId: depPast.id,
          customerName: "Past Confirmed Guest",
          customerEmail: "past.adm@example.com",
          customerPhone: "+14035550001",
          adultsCount: 1,
          childrenCount: 0,
          infantsCount: 0,
          totalSeats: 1,
          subtotal: 15000,
          totalAmount: 15000,
          status: "CONFIRMED",
        },
        {
          bookingReference: "VC-ADMIN-CANC1",
          voucherCode: "VCH-ADMIN-CANC1",
          tourDepartureId: depNear.id,
          customerName: "Upcoming Cancelled Guest",
          customerEmail: "canc.adm@example.com",
          customerPhone: "+14035550002",
          adultsCount: 2,
          childrenCount: 0,
          infantsCount: 0,
          totalSeats: 2,
          subtotal: 30000,
          totalAmount: 30000,
          status: "CANCELLED",
        },
        {
          bookingReference: "VC-ADMIN-FAR1",
          voucherCode: "VCH-ADMIN-FAR1",
          tourDepartureId: depFar.id,
          customerName: "Future Far Guest",
          customerEmail: "far.adm@example.com",
          customerPhone: "+14035550003",
          pickupStopId: stopCanmoreId,
          adultsCount: 4,
          childrenCount: 1,
          infantsCount: 1,
          totalSeats: 6,
          subtotal: 120000,
          totalAmount: 120000,
          status: "CONFIRMED",
        },
        {
          bookingReference: "VC-ADMIN-NEAR1",
          voucherCode: "VCH-ADMIN-NEAR1",
          tourDepartureId: depNear.id,
          customerName: "Future Near Guest",
          customerEmail: "near.adm@example.com",
          customerPhone: "+14035550004",
          pickupStopId: stopCanmoreId,
          adultsCount: 2,
          childrenCount: 2,
          infantsCount: 0,
          totalSeats: 4,
          subtotal: 50000,
          totalAmount: 50000,
          status: "CONFIRMED",
        },
      ],
    });

    // Default call: Upcoming Confirmed, nearest first
    const upcomingRes = await request(app).get("/api/admin/bookings").set("Cookie", dispatcherCookie);
    expect(upcomingRes.status).toBe(200);
    expect(upcomingRes.body.view).toBe("upcoming");
    const refs = upcomingRes.body.bookings.map((b: { bookingReference: string }) => b.bookingReference);
    expect(refs).toContain("VC-ADMIN-NEAR1");
    expect(refs).toContain("VC-ADMIN-FAR1");
    expect(refs).not.toContain("VC-ADMIN-PAST1");
    expect(refs).not.toContain("VC-ADMIN-CANC1");
    expect(refs.indexOf("VC-ADMIN-NEAR1")).toBeLessThan(refs.indexOf("VC-ADMIN-FAR1"));

    const nearRow = upcomingRes.body.bookings.find((b: { bookingReference: string }) => b.bookingReference === "VC-ADMIN-NEAR1");
    expect(nearRow).toMatchObject({
      adultsCount: 2,
      childrenCount: 2,
      infantsCount: 0,
      pickupTime: "08:30", // Canmore -30m from 09:00
    });
    expect(nearRow.pickupStop?.name).toBeTruthy();

    // Past view shows yesterday's booking, not future ones
    const pastRes = await request(app).get("/api/admin/bookings?view=past").set("Cookie", dispatcherCookie);
    expect(pastRes.status).toBe(200);
    const pastRefs = pastRes.body.bookings.map((b: { bookingReference: string }) => b.bookingReference);
    expect(pastRefs).toContain("VC-ADMIN-PAST1");
    expect(pastRefs).not.toContain("VC-ADMIN-NEAR1");

    // All view with custom range includes cancelled and past
    const allRes = await request(app)
      .get(`/api/admin/bookings?view=all&from=${yesterday}&to=${tomorrow}`)
      .set("Cookie", dispatcherCookie);
    expect(allRes.status).toBe(200);
    const allRefs = allRes.body.bookings.map((b: { bookingReference: string }) => b.bookingReference);
    expect(allRefs).toContain("VC-ADMIN-PAST1");
    expect(allRefs).toContain("VC-ADMIN-CANC1");
    expect(allRefs).toContain("VC-ADMIN-NEAR1");
    expect(allRefs).not.toContain("VC-ADMIN-FAR1");
  });

  it("enforces manager roles on reports, excludes cancelled from confirmed passengers, and exports CSV & XLSX with audit log", async () => {
    // Role checks
    expect((await request(app).get("/api/admin/reports/bookings").set("Cookie", dispatcherCookie)).status).toBe(403);
    expect((await request(app).get("/api/admin/reports/bookings").set("Cookie", customerCookie)).status).toBe(403);
    expect((await request(app).get("/api/admin/reports/bookings").set("Cookie", operatorCookie)).status).toBe(200);

    const depDate = "2031-08-10";
    const dep = await prisma.tourDeparture.create({
      data: { tourId: shuttleTourId, date: dateOnly(depDate), departureTime: timeOfDay("07:30"), capacityTotal: 20, price: 8000, status: "ACTIVE", inventorySource: "LOCAL" },
    });
    const privDep = await prisma.tourDeparture.create({
      data: { tourId: privateBanffId, date: dateOnly(depDate), departureTime: timeOfDay("08:00"), capacityTotal: 1, price: 100000, status: "ACTIVE", inventorySource: "LOCAL" },
    });

    await prisma.booking.create({
      data: {
        bookingReference: "VC-RPT-CONF1",
        voucherCode: "VCH-RPT-CONF1",
        tourDepartureId: dep.id,
        customerName: "Confirmed Shuttle",
        customerEmail: "rpt1@example.com",
        customerPhone: "+14035551001",
        adultsCount: 3,
        childrenCount: 1,
        infantsCount: 0,
        totalSeats: 4,
        subtotal: 28000,
        totalAmount: 28000,
        status: "CONFIRMED",
        payments: { create: { amount: 28000, provider: "mock", transactionId: "tx_rpt_1", kind: "FULL", status: "SUCCEEDED" } },
      },
    });
    await prisma.booking.create({
      data: {
        bookingReference: "VC-RPT-CANC1",
        voucherCode: "VCH-RPT-CANC1",
        tourDepartureId: privDep.id,
        customerName: "=Cancelled Private",
        customerEmail: "rpt2@example.com",
        customerPhone: "+14035551002",
        adultsCount: 5,
        childrenCount: 0,
        infantsCount: 0,
        totalSeats: 5,
        subtotal: 100000,
        totalAmount: 100000,
        status: "CANCELLED",
        priceSnapshot: {
          bookingSource: "CONCIERGE",
          airportTransfer: { type: "ONE_WAY_ARRIVAL", area: "BANFF", unitCents: 36400, priceCents: 36400 },
        },
      },
    });

    // Multi-category report: SHUTTLES only -> only VC-RPT-CONF1
    const shuttleReport = await request(app)
      .get(`/api/admin/reports/bookings?period=custom&from=2031-08-01&to=2031-08-31&categories=SHUTTLES`)
      .set("Cookie", adminCookie);
    expect(shuttleReport.status).toBe(200);
    expect(shuttleReport.headers["cache-control"]).toBe("no-store");
    expect(shuttleReport.body.summary).toMatchObject({
      totalBookings: 1,
      confirmedBookings: 1,
      cancelledBookings: 0,
      confirmedAdults: 3,
      confirmedChildren: 1,
      confirmedTotalPassengers: 4,
      totalBookingValueCents: 28000,
      amountCollectedCents: 28000,
    });

    // All categories for 2031-08: confirms 4 passengers (cancels 5 excluded from confirmedTotalPassengers)
    const allReport = await request(app)
      .get(`/api/admin/reports/bookings?period=month&month=2031-08`)
      .set("Cookie", adminCookie);
    expect(allReport.status).toBe(200);
    expect(allReport.body.summary).toMatchObject({
      totalBookings: 2,
      confirmedBookings: 1,
      cancelledBookings: 1,
      confirmedTotalPassengers: 4,
    });
    const cancRow = allReport.body.rows.find((r: { bookingReference: string }) => r.bookingReference === "VC-RPT-CANC1");
    expect(cancRow.bookingSource).toBe("Concierge");
    expect(cancRow.hasAirportTransfer).toBe(true);

    // CSV export
    const csvRes = await request(app)
      .get(`/api/admin/reports/bookings/export?period=month&month=2031-08&format=csv`)
      .set("Cookie", adminCookie);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers["content-type"]).toContain("text/csv");
    expect(csvRes.headers["cache-control"]).toBe("no-store");
    expect(csvRes.text).toContain("VC-RPT-CONF1");
    expect(csvRes.text).toContain("'=Cancelled Private");

    // XLSX export
    const xlsxRes = await request(app)
      .get(`/api/admin/reports/bookings/export?period=month&month=2031-08&format=xlsx&categories=SHUTTLES,AIRPORT_TRANSFERS`)
      .set("Cookie", adminCookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (d) => chunks.push(d));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers["content-type"]).toContain("spreadsheetml.sheet");
    expect((xlsxRes.body as Buffer).subarray(0, 2).toString()).toBe("PK");

    // Audit logs recorded for exports
    const exportsLogged = await prisma.auditLog.count({ where: { action: "EXPORT_BOOKING_REPORT", entityId: "2031-08-01_2031-08-31" } });
    expect(exportsLogged).toBe(2);
  });
});
