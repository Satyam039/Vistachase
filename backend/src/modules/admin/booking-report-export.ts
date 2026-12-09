// Export helpers for Admin Booking & Passenger Reports: UTF-8 BOM CSV (with spreadsheet
// formula neutralization) and multi-sheet Excel (.xlsx) workbooks via ExcelJS.

import ExcelJS from "exceljs";
import {
  REPORT_CATEGORY_LABEL,
  type BookingReportResult,
  type ReportBookingRow,
} from "@/modules/admin/booking-reports";

const CSV_BOM = "\uFEFF";
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Escapes a single CSV value and neutralizes leading spreadsheet formula characters. */
export function csvReportCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const centsToDollarsNumber = (cents: number): number => Number((cents / 100).toFixed(2));
const centsToDollarsString = (cents: number): string => (cents / 100).toFixed(2);

const DETAIL_HEADERS = [
  "Booking Reference",
  "Booking Date (MT)",
  "Tour Date",
  "Departure Time",
  "Guest Name",
  "Guest Email",
  "Guest Phone",
  "Tour Name",
  "Category",
  "Multi-Day Trip",
  "Adults",
  "Children",
  "Infants",
  "Total Passengers",
  "Pickup Time",
  "Pickup Location",
  "Airport Transfer",
  "Transfer Net",
  "Payment Plan",
  "Promo Code",
  "Discount",
  "Total Amount",
  "Amount Paid",
  "Outstanding Balance",
  "Refunded Amount",
  "Currency",
  "Payment Status",
  "Booking Status",
  "Booking Source",
  "Bokun Booking ID",
  "Bokun Sync Status",
] as const;

function detailRowValues(r: ReportBookingRow, asNumbers: boolean) {
  const money = (c: number) => (asNumbers ? centsToDollarsNumber(c) : centsToDollarsString(c));
  return [
    r.bookingReference,
    r.bookedDateMT,
    r.tourDate,
    r.departureTime ?? "",
    r.customerName,
    r.customerEmail,
    r.customerPhone,
    r.tourName,
    r.categoryLabel,
    r.tripDayLabel ? `${r.tripDayLabel} (${r.tripReference})` : "",
    r.adultsCount,
    r.childrenCount,
    r.infantsCount,
    r.totalPassengers,
    r.pickupTime ?? "",
    r.pickupLocation,
    r.airportTransferSummary ?? "",
    r.transferNetCents != null ? money(r.transferNetCents) : "",
    r.paymentPlan,
    r.promoCode ?? "",
    money(r.discountCents),
    money(r.totalAmountCents),
    money(r.amountPaidCents),
    money(r.outstandingCents),
    money(r.refundedCents),
    r.currency,
    r.paymentStatus,
    r.bookingStatus,
    r.bookingSource,
    r.bokunBookingId ?? "",
    r.bokunSyncStatus,
  ];
}

/** Descriptive filename safe for Content-Disposition headers. */
export function buildReportFilename(report: BookingReportResult, ext: "csv" | "xlsx"): string {
  const scope = report.range.dateField === "booked" ? "booked" : "tour";
  return `vistachase-bookings-${scope}-${report.range.from}-to-${report.range.to}.${ext}`;
}

/** Generates UTF-8 BOM CSV with summary footer block and formula-safe cells. */
export function reportToCsv(report: BookingReportResult): string {
  const lines: string[] = [
    DETAIL_HEADERS.map(csvReportCell).join(","),
    ...report.rows.map((r) => detailRowValues(r, false).map(csvReportCell).join(",")),
    "",
    ["Summary Metric", "Value"].map(csvReportCell).join(","),
    ["Report Period", `${report.range.from} to ${report.range.to} (${report.range.dateField === "booked" ? "Booked Date" : "Tour Date"})`].map(csvReportCell).join(","),
    ["Categories", report.categories ? report.categories.map((c) => REPORT_CATEGORY_LABEL[c]).join("; ") : "All Tours"].map(csvReportCell).join(","),
    ["Confirmed Bookings", report.summary.confirmedBookings].map(csvReportCell).join(","),
    ["Pending Payment Bookings", report.summary.pendingBookings].map(csvReportCell).join(","),
    ["Cancelled / Refunded / Expired Bookings", report.summary.cancelledBookings].map(csvReportCell).join(","),
    ["Confirmed Adults", report.summary.confirmedAdults].map(csvReportCell).join(","),
    ["Confirmed Children", report.summary.confirmedChildren].map(csvReportCell).join(","),
    ["Confirmed Infants", report.summary.confirmedInfants].map(csvReportCell).join(","),
    ["Confirmed Total Passengers (Excl. Cancelled)", report.summary.confirmedTotalPassengers].map(csvReportCell).join(","),
    ["Confirmed Booking Value", `${report.summary.currency} ${centsToDollarsString(report.summary.totalBookingValueCents)}`].map(csvReportCell).join(","),
    ["Amount Collected", `${report.summary.currency} ${centsToDollarsString(report.summary.amountCollectedCents)}`].map(csvReportCell).join(","),
    ["Outstanding Balance", `${report.summary.currency} ${centsToDollarsString(report.summary.outstandingBalanceCents)}`].map(csvReportCell).join(","),
    ["Refunded Amount", `${report.summary.currency} ${centsToDollarsString(report.summary.refundedAmountCents)}`].map(csvReportCell).join(","),
  ];

  return CSV_BOM + lines.join("\r\n") + "\r\n";
}

/** Generates a formatted two-sheet Excel (.xlsx) workbook buffer. */
export async function reportToXlsx(report: BookingReportResult): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Vista Chase Admin";
  wb.created = new Date();

  const summarySheet = wb.addWorksheet("Summary");
  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 42 },
    { header: "Value", key: "value", width: 34 },
  ];
  summarySheet.getRow(1).font = { bold: true };
  summarySheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6FF" } };

  const categoryText = report.categories
    ? report.categories.map((c) => REPORT_CATEGORY_LABEL[c]).join(", ")
    : "All Tours";

  const summaryEntries: [string, string | number, boolean?][] = [
    ["Report Range", `${report.range.from} to ${report.range.to}`],
    ["Date Filter Type", report.range.dateField === "booked" ? "Booked Date (MT)" : "Tour Date"],
    ["Categories", categoryText],
    ["Total Matching Bookings", report.summary.totalBookings],
    ["Confirmed Bookings", report.summary.confirmedBookings],
    ["Pending Payment Bookings", report.summary.pendingBookings],
    ["Cancelled / Refunded / Expired Bookings", report.summary.cancelledBookings],
    ["Confirmed Adults", report.summary.confirmedAdults],
    ["Confirmed Children", report.summary.confirmedChildren],
    ["Confirmed Infants", report.summary.confirmedInfants],
    ["Confirmed Total Passengers (Excl. Cancelled)", report.summary.confirmedTotalPassengers],
    ["Confirmed Booking Value", centsToDollarsNumber(report.summary.totalBookingValueCents), true],
    ["Amount Collected", centsToDollarsNumber(report.summary.amountCollectedCents), true],
    ["Outstanding Balance", centsToDollarsNumber(report.summary.outstandingBalanceCents), true],
    ["Refunded Amount", centsToDollarsNumber(report.summary.refundedAmountCents), true],
    ["Airport Transfer Bookings (Confirmed)", report.summary.airportTransferBookings],
  ];

  for (const [metric, value, isCurrency] of summaryEntries) {
    const row = summarySheet.addRow({ metric, value });
    if (isCurrency) {
      row.getCell("value").numFmt = '"$"#,##0.00';
    }
  }

  const detailsSheet = wb.addWorksheet("Booking Details", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const colWidths = [
    18, 16, 13, 14, 24, 28, 18, 34, 24, 28, 9, 10, 9, 16, 12, 32, 36, 14, 13, 14, 13, 14, 14, 18, 16, 10, 18, 16, 22, 18, 18,
  ];
  detailsSheet.columns = DETAIL_HEADERS.map((header, i) => ({
    header,
    key: `col_${i}`,
    width: colWidths[i] ?? 16,
  }));

  const headerRow = detailsSheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FF0F172A" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  headerRow.alignment = { vertical: "middle" };

  // 1-based column indexes for currency fields: Transfer Net (18), Discount (21), Total (22), Paid (23), Outstanding (24), Refunded (25)
  const moneyColIndexes = [18, 21, 22, 23, 24, 25];

  for (const r of report.rows) {
    const excelRow = detailsSheet.addRow(detailRowValues(r, true));
    for (const colIdx of moneyColIndexes) {
      const cell = excelRow.getCell(colIdx);
      if (typeof cell.value === "number") {
        cell.numFmt = '"$"#,##0.00';
      }
    }
    if (r.isCancelled) {
      excelRow.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF2F2" } };
        cell.font = { color: { argb: "FF991B1B" } };
      });
    }
  }

  if (report.rows.length > 0) {
    detailsSheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: report.rows.length + 1, column: DETAIL_HEADERS.length },
    };
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.isBuffer(out) ? out : Buffer.from(out);
}
