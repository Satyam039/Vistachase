"use client";

// Bookings list: opens on Upcoming Confirmed bookings (nearest upcoming tour dates first), with
// tabs for Past and All Bookings, tour-date filtering, pickup details, passenger breakdown, and
// pagination. Opening a row shows its full detail (BookingDetail) below.

import { useCallback, useEffect, useState } from "react";
import { Dropdown } from "@/components/forms/Dropdown";
import { BookingDetail } from "@/components/admin/staff/BookingDetail";
import {
  BOOKING_STATUS_STYLE,
  Chip,
  Empty,
  FLAG_LABEL,
  Grid,
  Loading,
  Panel,
  adminApi,
  errorOf,
  field,
  labelCls,
  money,
  quietBtn,
  words,
} from "@/components/admin/staff/shared";
import { tourDisplayName } from "@/lib/tourNames";

export interface BookingRow {
  id: string;
  bookingReference: string;
  status: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  totalSeats: number;
  totalAmount: number;
  currency: string;
  pickupStop?: { name: string; town: string } | null;
  pickupTime: string | null;
  pickupCustomText: string | null;
  specialRequests: string | null;
  adminNotes: string | null;
  isBoarded: boolean;
  createdAt: string;
  tourDepartureId: string | null;
  flags: { id: string; type: string }[];
  /** Day N of a multi-day trip, known by its Day 1 reference. */
  trip?: { title: string; reference: string; day: number; days: number } | null;
  tourDeparture: {
    date: string;
    departureTime: string | null;
    shuttleRouteId?: string | null;
    tour: { slug?: string | null; title: string; category?: string | null } | null;
    shuttleRoute: { name: string } | null;
  } | null;
}

type BookingView = "upcoming" | "past" | "all";
type SortOrder = "departure_asc" | "departure_desc" | "created_desc" | "created_asc";

interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

const STATUSES = [
  "PENDING_PAYMENT",
  "CONFIRMED",
  "PAID_UNSYNCED",
  "COMPLETED",
  "CANCELLED",
  "REFUNDED",
  "EXPIRED",
];

const VIEW_TABS: { id: BookingView; label: string }[] = [
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past" },
  { id: "all", label: "All Bookings" },
];

export const experienceOf = (b: Pick<BookingRow, "tourDeparture">) =>
  (b.tourDeparture?.tour?.title ? tourDisplayName(b.tourDeparture.tour) : undefined) ?? b.tourDeparture?.shuttleRoute?.name ?? "–";
/** "YYYY-MM-DD" from a date string or an ISO timestamp. */
export const dayOnly = (d: string) => String(d).slice(0, 10);
/** "HH:MM" from a clock string or a time-of-day stored as an ISO timestamp. */
export const clockOnly = (t: string) =>
  String(t).match(/T(\d{2}:\d{2})/)?.[1] ?? String(t).slice(0, 5);
export const dateOf = (b: Pick<BookingRow, "tourDeparture">) =>
  b.tourDeparture
    ? `${dayOnly(b.tourDeparture.date)}${b.tourDeparture.departureTime ? ` · ${clockOnly(b.tourDeparture.departureTime)}` : ""}`
    : "–";

function pickupSummary(b: BookingRow) {
  const place = b.pickupStop ? `${b.pickupStop.name} (${b.pickupStop.town})` : b.pickupCustomText?.trim() || "Not set";
  const time = b.pickupTime ? `Pickup ${clockOnly(b.pickupTime)}` : null;
  return { place, time };
}

function passengerBreakdown(b: BookingRow) {
  const parts: string[] = [];
  if (b.adultsCount > 0) parts.push(`${b.adultsCount}A`);
  if (b.childrenCount > 0) parts.push(`${b.childrenCount}C`);
  if (b.infantsCount > 0) parts.push(`${b.infantsCount}I`);
  return parts.length > 0 ? parts.join(" · ") : `${b.totalSeats} seats`;
}

export function BookingsPanel({
  notify,
  role,
}: {
  notify: (m: string) => void;
  role: string;
}) {
  const [bookings, setBookings] = useState<BookingRow[] | null>(null);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<BookingView>("upcoming");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("CONFIRMED");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [sort, setSort] = useState<SortOrder>("departure_asc");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  const switchView = (next: BookingView) => {
    setView(next);
    setPage(1);
    setOpenId(null);
    if (next === "upcoming") {
      setStatus("CONFIRMED");
      setSort("departure_asc");
    } else if (next === "past") {
      setStatus("ALL");
      setSort("departure_desc");
    } else {
      setStatus("ALL");
      setSort("created_desc");
    }
  };

  const load = useCallback(async () => {
    const params = new URLSearchParams({
      view,
      page: String(page),
      limit: "100",
      sort,
    });
    if (q.trim()) params.set("q", q.trim());
    params.set("status", status || "ALL");
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (flagged) params.set("flagged", "true");
    const res = await adminApi<{ bookings: BookingRow[]; pagination?: PaginationMeta }>(
      `/bookings?${params}`,
    );
    if (!res.ok) return setError(errorOf(res.data, "Couldn't load bookings."));
    setError("");
    setBookings(Array.isArray(res.data.bookings) ? res.data.bookings : []);
    setPagination(res.data.pagination ?? null);
  }, [view, q, status, from, to, flagged, sort, page]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-6">
      <Panel
        id="staff-bookings"
        title={view === "upcoming" ? "Upcoming confirmed bookings" : view === "past" ? "Past bookings" : "All bookings"}
        description={
          view === "upcoming"
            ? "Showing upcoming confirmed tours sorted with the nearest departure dates first. Open a booking for full history, payments and flags."
            : view === "past"
              ? "Previous tour departures (most recent first). Use Tour Date filters to inspect a specific window."
              : "All bookings across dates and statuses. Open any booking to see payments, flags and its history."
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-obsidian-900/[0.06] px-6 py-4">
          <div role="tablist" aria-label="Booking timeframe" className="inline-flex rounded-full bg-obsidian-50 p-1 ring-1 ring-obsidian-900/[0.07]">
            {VIEW_TABS.map((t) => {
              const selected = view === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => switchView(t.id)}
                  className={`min-h-10 rounded-full px-4 text-sm transition-colors ${
                    selected ? "bg-obsidian-900 text-white" : "text-slate-700 hover:bg-white/70"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          {pagination && (
            <p className="text-sm text-slate-600 tabular-nums">
              {pagination.total} matching booking{pagination.total === 1 ? "" : "s"}
            </p>
          )}
        </div>

        <div className="grid gap-3 border-b border-obsidian-900/[0.06] px-6 py-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="staff-bookings-q" className={labelCls}>
              Search
            </label>
            <input
              id="staff-bookings-q"
              type="search"
              className={field}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Reference, email or name"
            />
          </div>
          <Dropdown
            id="staff-bookings-status"
            label="Status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={[
              { value: "ALL", label: "Any status" },
              ...STATUSES.map((s) => ({ value: s, label: words(s) })),
            ]}
          />
          <div>
            <label htmlFor="staff-bookings-from" className={labelCls}>
              Tour date from
            </label>
            <input
              id="staff-bookings-from"
              type="date"
              className={field}
              value={from}
              max={to || undefined}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div>
            <label htmlFor="staff-bookings-to" className={labelCls}>
              Tour date to
            </label>
            <input
              id="staff-bookings-to"
              type="date"
              className={field}
              value={to}
              min={from || undefined}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="flex flex-col justify-between gap-2">
            <Dropdown
              id="staff-bookings-sort"
              label="Sort order"
              value={sort}
              onChange={(v) => {
                setSort(v as SortOrder);
                setPage(1);
              }}
              options={[
                { value: "departure_asc", label: "Nearest tour date" },
                { value: "departure_desc", label: "Latest tour date" },
                { value: "created_desc", label: "Newest booked" },
                { value: "created_asc", label: "Oldest booked" },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2 lg:col-span-6">
            <label
              htmlFor="staff-bookings-flagged"
              className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-obsidian-900"
            >
              <input
                id="staff-bookings-flagged"
                type="checkbox"
                className="h-4 w-4 accent-ocean-600"
                checked={flagged}
                onChange={(e) => {
                  setFlagged(e.target.checked);
                  setPage(1);
                }}
              />
              Flagged only
            </label>
            {(q || from || to || flagged || (view === "upcoming" && status !== "CONFIRMED")) && (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  setFrom("");
                  setTo("");
                  setFlagged(false);
                  setStatus(view === "upcoming" ? "CONFIRMED" : "ALL");
                  setPage(1);
                }}
                className="text-sm text-ocean-700 underline underline-offset-2 hover:text-ocean-900"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mx-6 my-4 rounded-2xl bg-red-50 px-5 py-4 text-sm text-red-800 ring-1 ring-red-200"
          >
            {error}
          </p>
        )}

        {!bookings ? (
          <Loading />
        ) : bookings.length === 0 ? (
          <Empty>
            {view === "upcoming"
              ? "No upcoming bookings match these filters."
              : "No bookings match."}
          </Empty>
        ) : (
          <>
            <Grid
              label="Bookings"
              minWidth="min-w-[74rem]"
              head={[
                ["Reference"],
                ["Guest"],
                ["Tour"],
                ["Tour date / time"],
                ["Passengers", true],
                ["Pickup details"],
                ["Total", true],
                ["Status"],
                ["Open flags"],
              ]}
            >
              {bookings.map((b) => {
                const isOpen = openId === b.id;
                const pickup = pickupSummary(b);
                return (
                  <tr
                    key={b.id}
                    className={`align-top ${isOpen ? "bg-ocean-50/60" : "hover:bg-obsidian-50/60"}`}
                  >
                    <td className="px-6 py-4">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls="staff-booking-detail"
                        onClick={() => setOpenId(isOpen ? null : b.id)}
                        className="rounded font-mono text-base text-ocean-700 underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ocean-600"
                      >
                        {b.bookingReference}
                        <span className="sr-only">
                          {isOpen ? ", close details" : ", open details"}
                        </span>
                      </button>
                      {b.trip && (
                        <span className="mt-1 block text-xs text-slate-600">
                          Day {b.trip.day} of {b.trip.days} · {b.trip.reference}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      <span className="block text-base text-obsidian-900">
                        {b.customerName}
                      </span>
                      <span className="block break-all text-slate-600">
                        {b.customerEmail}
                      </span>
                    </td>
                    <td className="max-w-[16rem] px-6 py-4 text-sm">
                      {experienceOf(b)}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm tabular-nums">
                      {dateOf(b)}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-right tabular-nums">
                      <span className="block text-base text-obsidian-900">{b.totalSeats}</span>
                      <span className="block text-xs text-slate-600">{passengerBreakdown(b)}</span>
                    </td>
                    <td className="max-w-[15rem] px-6 py-4 text-sm">
                      <span className="block text-obsidian-900">{pickup.place}</span>
                      {pickup.time && <span className="block text-xs text-slate-600">{pickup.time}</span>}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-right text-sm tabular-nums">
                      {money(b.totalAmount, b.currency)}
                    </td>
                    <td className="px-6 py-4">
                      <Chip
                        className={
                          BOOKING_STATUS_STYLE[b.status] ??
                          "bg-obsidian-100 text-slate-700"
                        }
                      >
                        {words(b.status)}
                      </Chip>
                    </td>
                    <td className="px-6 py-4">
                      {!b.flags?.length ? (
                        <span className="text-sm text-slate-600">–</span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {b.flags.map((f) => (
                            <Chip
                              key={f.id}
                              className="bg-summit-100 text-obsidian-900"
                            >
                              {FLAG_LABEL[f.type] ?? words(f.type)}
                            </Chip>
                          ))}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Grid>

            {pagination && pagination.totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-obsidian-900/[0.06] px-6 py-4 text-sm">
                <p className="text-slate-600 tabular-nums">
                  Page {pagination.page} of {pagination.totalPages} ({pagination.total} bookings)
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={quietBtn}
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className={quietBtn}
                    disabled={!pagination.hasMore}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </Panel>

      {openId && (
        <BookingDetail
          key={openId}
          id={openId}
          role={role}
          notify={notify}
          onChanged={load}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}
