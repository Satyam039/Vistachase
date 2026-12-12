"use client";

// Admin → Custom booking data: every private booking link, what was paid and what is still owed.
// Copy or open the customer's link, email it again, or revoke it (stops new payments; it never
// refunds or cancels anything already paid).

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Copy, ExternalLink, Mail, Plus, Search } from "lucide-react";
import { Dropdown } from "@/components/forms/Dropdown";
import { Empty, Loading, Panel, adminApi, dangerBtn, field, isDenied, quietBtn } from "@/components/admin/staff/shared";
import { cad } from "@/lib/customBookingLinks";

interface LinkRow {
  id: string;
  reference: string;
  status: "ACTIVE" | "PART_PAID" | "PAID" | "REVOKED";
  expired: boolean;
  tripType: string;
  title: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  guests: number;
  departureDate: string;
  expiresAt: string;
  dayCount: number;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  url: string;
  emailedAt: string | null;
  createdAt: string;
}

const STATUS_OPTIONS = [
  { value: "", label: "All links" },
  { value: "ACTIVE", label: "Waiting for payment" },
  { value: "PART_PAID", label: "Part paid" },
  { value: "PAID", label: "Paid" },
  { value: "REVOKED", label: "Revoked" },
];

function statusChip(l: LinkRow) {
  if (l.status === "PAID") return { label: "Paid", cls: "bg-emerald-50 text-emerald-800" };
  if (l.status === "PART_PAID") return { label: "Part paid", cls: "bg-summit-100 text-obsidian-900" };
  if (l.status === "REVOKED") return { label: "Revoked", cls: "bg-red-50 text-red-800" };
  if (l.expired) return { label: "Expired", cls: "bg-obsidian-100 text-slate-700" };
  return { label: "Waiting for payment", cls: "bg-ocean-50 text-ocean-800" };
}

const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" });

export function CustomLinksTable({ notify, onDenied }: { notify: (m: string) => void; onDenied: () => void }) {
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<LinkRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (q.trim()) params.set("q", q.trim());
    const res = await adminApi<{ links: LinkRow[] }>(`/custom-links${params.size ? `?${params}` : ""}`);
    if (isDenied(res.status)) return onDenied();
    if (!res.ok) return notify(res.data.error ?? "Couldn't load the links.");
    setRows(res.data.links);
  }, [status, q, notify, onDenied]);

  useEffect(() => {
    void load();
    // Search runs on submit; the status filter reloads at once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  async function act(row: LinkRow, action: "revoke" | "email") {
    if (action === "revoke" && !window.confirm(`Revoke ${row.reference}? The customer won't be able to pay it. Nothing already paid is refunded.`)) return;
    setBusy(row.id + action);
    const res = await adminApi(`/custom-links/${row.id}/${action}`, "POST");
    setBusy(null);
    notify(res.ok ? (action === "revoke" ? `${row.reference} revoked.` : `Link emailed to ${row.customerEmail}.`) : (res.data.error ?? "That didn't work."));
    if (res.ok) void load();
  }

  return (
    <Panel
      id="custom-data"
      title="Custom booking data"
      description="Private booking links you created, with what each customer has paid."
      actions={
        <Link href="/admin/custom-links" className={quietBtn}>
          <Plus className="h-4 w-4" aria-hidden="true" /> New booking link
        </Link>
      }
    >
      <form
        className="flex flex-col gap-3 border-b border-obsidian-900/[0.06] px-6 py-4 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <label className="block flex-1">
          <span className="sr-only">Search</span>
          <input className={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reference, customer, email or trip title" />
        </label>
        <div className="sm:w-60">
          <Dropdown label="Status" hideLabel value={status} onChange={setStatus} options={STATUS_OPTIONS} />
        </div>
        <button type="submit" className={quietBtn}>
          <Search className="h-4 w-4" aria-hidden="true" /> Search
        </button>
      </form>

      {rows === null ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty>No custom booking links yet.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="bg-obsidian-50 text-slate-600">
              <tr>
                <th className="px-6 py-3 font-normal">Booking</th>
                <th className="px-4 py-3 font-normal">Customer</th>
                <th className="px-4 py-3 font-normal">Trip</th>
                <th className="px-4 py-3 font-normal">Total</th>
                <th className="px-4 py-3 font-normal">Paid / balance</th>
                <th className="px-4 py-3 font-normal">Status</th>
                <th className="px-6 py-3 font-normal">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => {
                const chip = statusChip(l);
                return (
                  <tr key={l.id} className="border-t border-obsidian-900/[0.06] align-top">
                    <td className="px-6 py-4">
                      <span className="block font-mono text-obsidian-900">{l.reference}</span>
                      <span className="block text-slate-600">Created {when(l.createdAt)}</span>
                    </td>
                    <td className="px-4 py-4">
                      <span className="block text-obsidian-900">{l.customerName}</span>
                      <span className="block text-slate-600">{l.customerEmail}</span>
                      {l.customerPhone && <span className="block text-slate-600">{l.customerPhone}</span>}
                    </td>
                    <td className="px-4 py-4">
                      <span className="block text-obsidian-900">{l.title}</span>
                      <span className="block text-slate-600">
                        {l.tripType} · {l.departureDate} · {l.dayCount} {l.dayCount === 1 ? "day" : "days"} · {l.guests} {l.guests === 1 ? "guest" : "guests"}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-obsidian-900">{cad(l.totalCents)}</td>
                    <td className="px-4 py-4">
                      <span className="block text-obsidian-900">{cad(l.paidCents)}</span>
                      <span className="block text-slate-600">{l.balanceCents > 0 ? `${cad(l.balanceCents)} owed` : "Nothing owed"}</span>
                    </td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex rounded-full px-3 py-1 text-xs ${chip.cls}`}>{chip.label}</span>
                      <span className="mt-1 block text-slate-600">{l.status === "ACTIVE" ? `Expires ${when(l.expiresAt)}` : ""}</span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={quietBtn} onClick={() => { void navigator.clipboard?.writeText(l.url); notify(`Link for ${l.reference} copied.`); }}>
                          <Copy className="h-4 w-4" aria-hidden="true" /> Copy
                        </button>
                        <a href={l.url} target="_blank" rel="noopener noreferrer" className={quietBtn} aria-label={`Open ${l.reference} customer page`}>
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </a>
                        {l.status !== "REVOKED" && l.status !== "PAID" && (
                          <button type="button" className={quietBtn} disabled={busy === l.id + "email"} onClick={() => act(l, "email")} aria-label={`Email ${l.reference} to the customer`}>
                            <Mail className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                        {l.status !== "REVOKED" && l.status !== "PAID" && (
                          <button type="button" className={dangerBtn} disabled={busy === l.id + "revoke"} onClick={() => act(l, "revoke")}>
                            Revoke
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
