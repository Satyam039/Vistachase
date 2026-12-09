"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Calendar, Download, FileSpreadsheet, FileText, RefreshCw } from "lucide-react";

type PeriodPreset = "7d" | "14d" | "15d" | "month" | "custom";
type DateField = "tour" | "booked";

interface CategoryOption {
  key: string;
  label: string;
}

const DEFAULT_CATEGORIES: CategoryOption[] = [
  { key: "SHARED_BANFF", label: "Shared Banff & Yoho" },
  { key: "SHARED_ICEFIELD", label: "Shared Columbia Icefield" },
  { key: "TWO_DAY", label: "Two-Day Rockies Explorer" },
  { key: "THREE_DAY", label: "Three-Day Rockies Discovery" },
  { key: "FOUR_DAY", label: "Four-Day Rockies & Jasper" },
  { key: "PRIVATE_BANFF", label: "Private Banff & Yoho" },
  { key: "PRIVATE_ICEFIELD", label: "Private Columbia Icefield" },
  { key: "AIRPORT_TRANSFERS", label: "Airport Transfers" },
  { key: "SHUTTLES", label: "Shuttles" },
  { key: "HISTORICAL_OTHER", label: "Other / Historical" },
];

interface ReportRow {
  id: string;
  bookingReference: string;
  bookedDateMT: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  tourName: string;
  tripReference: string | null;
  tripDayLabel: string | null;
  categoryLabel: string;
  hasAirportTransfer: boolean;
  airportTransferSummary: string | null;
  tourDate: string;
  departureTime: string | null;
  pickupLocation: string;
  pickupTime: string | null;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  totalPassengers: number;
  paymentPlan: string;
  totalAmountCents: number;
  amountPaidCents: number;
  outstandingCents: number;
  refundedCents: number;
  promoCode: string | null;
  discountCents: number;
  transferNetCents: number | null;
  currency: string;
  paymentStatus: string;
  bookingStatus: string;
  bookingSource: string;
  bokunBookingId: string | null;
  bokunSyncStatus: string;
  isCancelled: boolean;
}

interface ReportSummary {
  totalBookings: number;
  confirmedBookings: number;
  pendingBookings: number;
  cancelledBookings: number;
  confirmedAdults: number;
  confirmedChildren: number;
  confirmedInfants: number;
  confirmedTotalPassengers: number;
  totalBookingValueCents: number;
  amountCollectedCents: number;
  outstandingBalanceCents: number;
  refundedAmountCents: number;
  airportTransferBookings: number;
  currency: string;
}

interface ReportResponse {
  success: boolean;
  error?: string;
  range: { period: PeriodPreset; dateField: DateField; from: string; to: string; month: string };
  availableCategories?: CategoryOption[];
  summary: ReportSummary;
  rows: ReportRow[];
  totalRows: number;
  page: number;
  limit: number;
  totalPages: number;
}

const currentMountainMonth = () => {
  const now = new Date();
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", year: "numeric", month: "2-digit" }).format(now);
};

const todayMountainDate = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const money = (cents: number, currency = "CAD") =>
  `${currency} ${(cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_STYLE: Record<string, string> = {
  CONFIRMED: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  COMPLETED: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
  PAID_UNSYNCED: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  PENDING_PAYMENT: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  CANCELLED: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  REFUNDED: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
  EXPIRED: "bg-obsidian-100 text-obsidian-600 ring-1 ring-obsidian-200",
};

const PAYMENT_STYLE: Record<string, string> = {
  PAID: "bg-emerald-50 text-emerald-700",
  "FREE ($0)": "bg-emerald-50 text-emerald-700",
  "PARTIALLY PAID": "bg-amber-50 text-amber-800",
  PENDING: "bg-amber-50 text-amber-700",
  REFUNDED: "bg-rose-50 text-rose-700",
  "PAID (CANCELLED)": "bg-obsidian-100 text-obsidian-700",
  "NOT PAID": "bg-obsidian-100 text-obsidian-600",
};

export function ReportsPanel({ notify }: { notify: (msg: string) => void }) {
  const [period, setPeriod] = useState<PeriodPreset>("month");
  const [dateField, setDateField] = useState<DateField>("tour");
  const [month, setMonth] = useState<string>(currentMountainMonth);
  const [from, setFrom] = useState<string>(() => `${currentMountainMonth()}-01`);
  const [to, setTo] = useState<string>(todayMountainDate);
  const [status, setStatus] = useState<string>("ALL");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [page, setPage] = useState<number>(1);

  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [downloading, setDownloading] = useState<"xlsx" | "csv" | null>(null);
  const [error, setError] = useState<string>("");

  const categories = data?.availableCategories ?? DEFAULT_CATEGORIES;
  const allToursSelected = selectedCategories.length === 0;

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    params.set("period", period);
    params.set("dateField", dateField);
    params.set("status", status);
    if (period === "month" && month) params.set("month", month);
    if (period === "custom") {
      if (from) params.set("from", from);
      if (to) params.set("to", to);
    }
    if (selectedCategories.length > 0) {
      params.set("categories", selectedCategories.join(","));
    }
    return params;
  }, [period, dateField, month, from, to, status, selectedCategories]);

  const loadReport = useCallback(
    async (targetPage = page) => {
      if (period === "custom" && (!from || !to)) return;
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams(queryParams);
        params.set("page", String(targetPage));
        params.set("limit", "50");
        const res = await fetch(`/api/admin/reports/bookings?${params.toString()}`);
        const json = (await res.json().catch(() => ({}))) as ReportResponse;
        if (!res.ok || !json.success) {
          setError(json.error || "Could not load booking report.");
          return;
        }
        setData(json);
      } catch {
        setError("Could not reach the reporting service.");
      } finally {
        setLoading(false);
      }
    },
    [period, from, to, queryParams, page],
  );

  useEffect(() => {
    loadReport(page);
  }, [loadReport, page]);

  const toggleCategory = (key: string) => {
    setPage(1);
    setSelectedCategories((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const selectAllTours = () => {
    setPage(1);
    setSelectedCategories([]);
  };

  const handleDownload = async (format: "xlsx" | "csv") => {
    if (period === "custom" && (!from || !to)) {
      setError("Please select both From and To dates before exporting.");
      return;
    }
    setDownloading(format);
    setError("");
    try {
      const params = new URLSearchParams(queryParams);
      params.set("format", format);
      const res = await fetch(`/api/admin/reports/bookings/export?${params.toString()}`);
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        setError(errJson.error || `Failed to generate ${format.toUpperCase()} export.`);
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") ?? "";
      const match = cd.match(/filename="?([^"]+)"?/i);
      const filename = match?.[1] || `vistachase-bookings-report.${format}`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      notify(`Downloaded ${filename}.`);
    } catch {
      setError("Could not download the report file.");
    } finally {
      setDownloading(null);
    }
  };

  const s = data?.summary;
  const currency = s?.currency ?? "CAD";

  return (
    <div className="space-y-6">
      {/* Filter card */}
      <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-obsidian-100 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-medium text-obsidian-950">Report Filters</h2>
            <p className="text-sm text-obsidian-500">
              Filter by reporting period, date type, and tour category, then preview or download Excel / CSV.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownload("xlsx")}
              disabled={downloading !== null || loading}
              className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {downloading === "xlsx" ? "Preparing Excel…" : "Download Excel (.xlsx)"}
            </button>
            <button
              type="button"
              onClick={() => handleDownload("csv")}
              disabled={downloading !== null || loading}
              className="inline-flex items-center gap-2 rounded-full bg-obsidian-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-obsidian-800 disabled:opacity-50"
            >
              <FileText className="h-4 w-4" />
              {downloading === "csv" ? "Preparing CSV…" : "Download CSV (.csv)"}
            </button>
          </div>
        </div>

        {/* Period & Date field */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-1.5">
            <span className="block text-xs font-semibold uppercase tracking-wider text-obsidian-500">
              Reporting period
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["7d", "Last 7 days"],
                  ["14d", "Last 14 days"],
                  ["15d", "Last 15 days"],
                  ["month", "Full month"],
                  ["custom", "Custom range"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setPeriod(key);
                    setPage(1);
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    period === key
                      ? "bg-obsidian-900 text-white"
                      : "bg-obsidian-50 text-obsidian-700 ring-1 ring-obsidian-200 hover:bg-obsidian-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 space-y-1.5">
            <span className="block text-xs font-semibold uppercase tracking-wider text-obsidian-500">
              Filter date by
            </span>
            <div className="inline-flex rounded-full bg-obsidian-100 p-1">
              {(
                [
                  ["tour", "Tour date"],
                  ["booked", "Booked date"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setDateField(key);
                    setPage(1);
                  }}
                  className={`rounded-full px-3.5 py-1 text-xs font-medium transition ${
                    dateField === key ? "bg-white text-obsidian-950 shadow-sm" : "text-obsidian-600 hover:text-obsidian-900"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-1.5">
            <label htmlFor="report-status" className="block text-xs font-semibold uppercase tracking-wider text-obsidian-500">
              Booking status
            </label>
            <select
              id="report-status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-obsidian-200 bg-white px-3 py-2 text-sm text-obsidian-900"
            >
              <option value="ALL">All statuses</option>
              <option value="CONFIRMED">Confirmed only</option>
              <option value="COMPLETED">Completed only</option>
              <option value="PENDING_PAYMENT">Pending payment</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="REFUNDED">Refunded</option>
              <option value="EXPIRED">Expired</option>
            </select>
          </div>
        </div>

        {/* Month / Custom pickers */}
        {(period === "month" || period === "custom") && (
          <div className="flex flex-wrap items-end gap-4 rounded-2xl bg-obsidian-50/70 p-4 ring-1 ring-obsidian-100">
            {period === "month" && (
              <div>
                <label htmlFor="report-month" className="block text-xs font-medium text-obsidian-600 mb-1">
                  Select month
                </label>
                <input
                  id="report-month"
                  type="month"
                  value={month}
                  onChange={(e) => {
                    setMonth(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-xl border border-obsidian-200 bg-white px-3 py-1.5 text-sm text-obsidian-900"
                />
              </div>
            )}
            {period === "custom" && (
              <>
                <div>
                  <label htmlFor="report-from" className="block text-xs font-medium text-obsidian-600 mb-1">
                    From date
                  </label>
                  <input
                    id="report-from"
                    type="date"
                    value={from}
                    onChange={(e) => {
                      setFrom(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-xl border border-obsidian-200 bg-white px-3 py-1.5 text-sm text-obsidian-900"
                  />
                </div>
                <div>
                  <label htmlFor="report-to" className="block text-xs font-medium text-obsidian-600 mb-1">
                    To date
                  </label>
                  <input
                    id="report-to"
                    type="date"
                    value={to}
                    onChange={(e) => {
                      setTo(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-xl border border-obsidian-200 bg-white px-3 py-1.5 text-sm text-obsidian-900"
                  />
                </div>
              </>
            )}
            {data?.range && (
              <p className="inline-flex items-center gap-1.5 text-xs text-obsidian-500 pb-2">
                <Calendar className="h-3.5 w-3.5" />
                Active window: <strong className="text-obsidian-800">{data.range.from}</strong> to{" "}
                <strong className="text-obsidian-800">{data.range.to}</strong> ({data.range.dateField === "booked" ? "Booked Date MT" : "Tour Date"})
              </p>
            )}
          </div>
        )}

        {/* Tour Categories multi-select */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-obsidian-500">
              Tour categories (multi-select)
            </span>
            {data?.range && period !== "month" && period !== "custom" && (
              <span className="text-xs text-obsidian-500">
                Window: {data.range.from} to {data.range.to}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={selectAllTours}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                allToursSelected
                  ? "bg-ocean-700 text-white shadow-sm"
                  : "bg-obsidian-50 text-obsidian-700 ring-1 ring-obsidian-200 hover:bg-obsidian-100"
              }`}
            >
              All Tours
            </button>
            {categories.map((cat) => {
              const active = selectedCategories.includes(cat.key);
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => toggleCategory(cat.key)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-ocean-700 text-white shadow-sm"
                      : "bg-obsidian-50 text-obsidian-700 ring-1 ring-obsidian-200 hover:bg-obsidian-100"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800 ring-1 ring-rose-200">
            {error}
          </p>
        )}
      </section>

      {/* KPI Summary */}
      {s && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-obsidian-100">
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-500">Bookings</p>
            <p className="mt-1 text-2xl font-semibold text-obsidian-950">{s.confirmedBookings} confirmed</p>
            <p className="mt-1 text-xs text-obsidian-500">
              {s.totalBookings} total · {s.pendingBookings} pending · {s.cancelledBookings} cancelled/refunded
            </p>
          </div>

          <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-obsidian-100">
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-500">Confirmed passengers</p>
            <p className="mt-1 text-2xl font-semibold text-obsidian-950">{s.confirmedTotalPassengers}</p>
            <p className="mt-1 text-xs text-obsidian-500">
              {s.confirmedAdults}A · {s.confirmedChildren}C · {s.confirmedInfants}I (excludes cancelled)
            </p>
          </div>

          <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-obsidian-100">
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-500">Confirmed value & paid</p>
            <p className="mt-1 text-2xl font-semibold text-obsidian-950">{money(s.amountCollectedCents, currency)}</p>
            <p className="mt-1 text-xs text-obsidian-500">
              Confirmed booking total: {money(s.totalBookingValueCents, currency)}
            </p>
          </div>

          <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-obsidian-100">
            <p className="text-xs font-semibold uppercase tracking-wider text-obsidian-500">Outstanding & refunded</p>
            <p className="mt-1 text-2xl font-semibold text-obsidian-950">{money(s.outstandingBalanceCents, currency)}</p>
            <p className="mt-1 text-xs text-obsidian-500">
              Refunded: {money(s.refundedAmountCents, currency)} · Transfers: {s.airportTransferBookings}
            </p>
          </div>
        </section>
      )}

      {/* Preview Table */}
      <section className="rounded-3xl bg-white shadow-sm ring-1 ring-obsidian-100 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-obsidian-100 px-6 py-4">
          <div>
            <h3 className="text-base font-medium text-obsidian-950">Preview ({data?.totalRows ?? 0} bookings)</h3>
            <p className="text-xs text-obsidian-500">
              Showing page {data?.page ?? 1} of {data?.totalPages ?? 1}. Exports always include all matching records.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadReport(page)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-obsidian-200 px-3 py-1.5 text-xs font-medium text-obsidian-700 hover:bg-obsidian-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-obsidian-100 text-left text-xs">
            <thead className="bg-obsidian-50/70 text-[11px] font-semibold uppercase tracking-wider text-obsidian-500">
              <tr>
                <th className="px-4 py-3">Reference</th>
                <th className="px-4 py-3">Guest</th>
                <th className="px-4 py-3">Tour & Category</th>
                <th className="px-4 py-3">Tour Date & Pickup</th>
                <th className="px-4 py-3">Pax</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Due / Refunded</th>
                <th className="px-4 py-3">Payment & Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-obsidian-100">
              {loading && !data ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-obsidian-500">
                    Loading report…
                  </td>
                </tr>
              ) : !data || data.rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-obsidian-500">
                    No bookings matched these filters.
                  </td>
                </tr>
              ) : (
                data.rows.map((r) => (
                  <tr key={r.id} className={r.isCancelled ? "bg-rose-50/35 text-obsidian-600" : "hover:bg-obsidian-50/50"}>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <p className="font-mono font-medium text-obsidian-950">{r.bookingReference}</p>
                      <p className="text-[11px] text-obsidian-500">Booked {r.bookedDateMT}</p>
                      <p className="text-[11px] text-obsidian-500">{r.bookingSource}</p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <p className="font-medium text-obsidian-900">{r.customerName}</p>
                      <p className="text-[11px] text-obsidian-500">{r.customerEmail}</p>
                      <p className="text-[11px] text-obsidian-500">{r.customerPhone}</p>
                    </td>
                    <td className="px-4 py-3 align-top max-w-[260px]">
                      <p className="font-medium text-obsidian-900">{r.tourName}</p>
                      <p className="text-[11px] text-obsidian-500">{r.categoryLabel}</p>
                      {r.tripDayLabel && (
                        <p className="text-[11px] text-ocean-700">{r.tripDayLabel}</p>
                      )}
                      {r.hasAirportTransfer && (
                        <span className="mt-1 inline-block rounded-full bg-ocean-50 px-2 py-0.5 text-[10px] font-medium text-ocean-800">
                          Airport transfer{r.transferNetCents === 0 ? " ($0)" : ""}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top max-w-[220px]">
                      <p className="font-medium text-obsidian-900 whitespace-nowrap">
                        {r.tourDate} {r.departureTime ? `· ${r.departureTime}` : ""}
                      </p>
                      <p className="text-[11px] text-obsidian-600">
                        {r.pickupTime ? `${r.pickupTime} · ` : ""}
                        {r.pickupLocation}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <p className="font-medium text-obsidian-900">{r.totalPassengers} pax</p>
                      <p className="text-[11px] text-obsidian-500">
                        {r.adultsCount}A / {r.childrenCount}C / {r.infantsCount}I
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap font-medium text-obsidian-900">
                      {money(r.totalAmountCents, r.currency)}
                      {r.promoCode && (
                        <p className="text-[11px] font-normal text-emerald-700">{r.promoCode}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap text-obsidian-800">
                      {money(r.amountPaidCents, r.currency)}
                    </td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      {r.refundedCents > 0 ? (
                        <span className="text-rose-700">Refund {money(r.refundedCents, r.currency)}</span>
                      ) : r.outstandingCents > 0 ? (
                        <span className="text-amber-800">Due {money(r.outstandingCents, r.currency)}</span>
                      ) : (
                        <span className="text-obsidian-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top whitespace-nowrap space-y-1">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLE[r.bookingStatus] ?? "bg-obsidian-100 text-obsidian-700"}`}>
                        {r.bookingStatus}
                      </span>
                      <div>
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${PAYMENT_STYLE[r.paymentStatus] ?? "bg-obsidian-100 text-obsidian-700"}`}>
                          {r.paymentStatus}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-obsidian-100 px-6 py-3 text-xs text-obsidian-600">
            <span>
              Page {data.page} of {data.totalPages} ({data.totalRows} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-full border border-obsidian-200 px-3 py-1 font-medium hover:bg-obsidian-50 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={data.page >= data.totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-full border border-obsidian-200 px-3 py-1 font-medium hover:bg-obsidian-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
