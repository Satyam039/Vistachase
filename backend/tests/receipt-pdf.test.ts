import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { priceLines } from "@/modules/bookings/receipt-pdf";
import { voucherPdf, itineraryPdf } from "@/modules/bookings/voucher-pdf";

const t = (hm: string) => new Date(`1970-01-01T${hm}:00Z`);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function booking(over: Record<string, unknown> = {}): any {
  return {
    id: "b1", bookingReference: "VC-2026-TEST0001", voucherCode: "TESTCODE", status: "CONFIRMED",
    customerName: "Test Guest", customerEmail: "guest@example.com", customerPhone: "+1 403 555 0100",
    adultsCount: 2, childrenCount: 1, infantsCount: 0, totalSeats: 3, totalAmount: 52830, currency: "CAD",
    createdAt: new Date("2026-12-08T19:24:56Z"), paymentPlan: "FULL", balanceDueAt: null, balancePaidAt: null, depositAmount: null,
    specialRequests: null, pickupCustomText: null, pickupTime: null, qrCodeUrl: null, trackingToken: null, trackingTokenExpiresAt: null, items: [],
    pickupStop: null,
    priceSnapshot: {
      pricing: "PER_GUEST", adultUnitCents: 22900, childUnitCents: 12900, infantUnitCents: 0, party: { adults: 2, children: 1, infants: 0 },
      fareCents: 58700, discountCents: 5870, promo: { code: "SAVE10", percent: 10, appliesTo: ["SHARED"] }, addOns: [], taxCents: 0,
    },
    payments: [{ id: "p1", amount: 52830, currency: "CAD", provider: "offline", transactionId: "offline_cash_0123456789abcdef", kind: "FULL", status: "SUCCEEDED", createdAt: new Date("2026-12-08T19:24:56Z") }],
    tourDeparture: {
      date: new Date("2027-06-05T00:00:00Z"), departureTime: t("07:30"), returnTime: t("18:30"), shuttleRouteId: null, shuttleRoute: null,
      tour: { slug: "shared-tours-icefields-jasper", title: "Columbia Icefield Adventure", category: "SHARED", featuredImage: "" },
    },
    ...over,
  };
}

describe("ticket PDF receipt page", () => {
  it("breaks the price down into fare, coupon and total that add up", () => {
    const lines = priceLines(booking());
    expect(lines.map((l) => l.label)).toEqual(["$229.00 x 2 adults", "$129.00 x 1 child", "Coupon SAVE10 (10% off)"]);
    expect(lines.reduce((n, l) => n + l.cents, 0)).toBe(52830);
  });

  it("shows a staff change to the total as its own line", () => {
    const lines = priceLines(booking({ totalAmount: 50000 }));
    expect(lines.at(-1)).toEqual({ label: "Booking changes", cents: -2830 });
  });

  it("falls back to one fare line without a price snapshot", () => {
    expect(priceLines(booking({ priceSnapshot: null }))).toEqual([{ label: "Tour fare", cents: 52830 }]);
  });

  it("puts the receipt in front of the voucher and the emailed itinerary", async () => {
    const voucher = await PDFDocument.load(await voucherPdf(booking()));
    expect(voucher.getPageCount()).toBeGreaterThanOrEqual(2);
    const emailed = await PDFDocument.load(await itineraryPdf([booking()], null));
    expect(emailed.getPageCount()).toBeGreaterThanOrEqual(2);
  });
});
