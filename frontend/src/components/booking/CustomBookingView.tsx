"use client";

// A customer's private booking link (Admin → Custom booking links, owner 2026-12-12): the trip
// Vista Chase built for them, day by day, the agreed price and the policies, then a card payment
// in full or (when offered) a part payment followed by the balance. The backend computes every
// amount and confirms payments from Stripe (webhook, or by asking Stripe after the card step).

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, CheckCircle2, Clock, ExternalLink, MapPin, Users } from "lucide-react";
import { StripeCheckoutForm, stripeConfigured } from "@/components/booking/StripeCheckoutForm";

interface Day {
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  basePriceCents: number;
  pickup?: string;
  dropoff?: string;
  description?: string;
  charges: { label: string; amountCents: number }[];
  subtotalCents: number;
}

interface Booking {
  reference: string;
  state: "open" | "part_paid" | "paid" | "expired" | "revoked";
  tripType: string;
  title: string;
  customerName: string;
  guests: number;
  departureDate: string;
  expiresAt: string;
  currency: string;
  showItinerary: boolean;
  days: Day[];
  regularCents: number;
  discountedCents: number;
  discountCents: number;
  taxBasisPoints: number;
  taxCents: number;
  totalCents: number;
  paidCents: number;
  balanceCents: number;
  allowPartPayment: boolean;
  partPaymentCents: number | null;
  balanceDueDate: string | null;
  notes: string | null;
  policies: { key: string; title: string; points: string[]; url: string | null }[];
}

type Plan = "FULL" | "PART" | "BALANCE";

const cad = (cents: number) => `$${(cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const clock12 = (t: string) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export function CustomBookingView({ token }: { token: string }) {
  const [booking, setBooking] = useState<Booking | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [paying, setPaying] = useState<{ plan: Plan; clientSecret: string; amountCents: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const apply = (json: { success?: boolean; booking?: Booking; error?: string }) => {
    if (json.booking) setBooking(json.booking);
    else setLoadError(json.error ?? "This booking link couldn't be opened.");
  };

  const load = useCallback(async (sync = false) => {
    const res = await fetch(`/api/custom-links/${encodeURIComponent(token)}${sync ? "/sync" : ""}`, { method: sync ? "POST" : "GET", cache: "no-store" }).catch(() => null);
    if (!res) return setLoadError("We couldn't reach Vista Chase just now. Please try again.");
    apply(await res.json().catch(() => ({})));
  }, [token]);

  useEffect(() => {
    // Back from a bank check (3-D Secure): ask the server to confirm with Stripe first.
    const back = new URLSearchParams(window.location.search).has("payment_intent");
    void load(back);
  }, [load]);

  async function startPayment(plan: Plan) {
    setError(null);
    if (!agreed) {
      setError("Please confirm you've read the policies below.");
      return;
    }
    setBusy(true);
    const res = await fetch(`/api/custom-links/${encodeURIComponent(token)}/pay`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan }) }).catch(() => null);
    const json = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok || !json.success) {
      setError(json.error ?? "The payment couldn't start. Please try again.");
      return;
    }
    if (json.paid) return void load();
    if (!stripeConfigured) {
      setError("Card payments aren't available right now. Please contact us at support@vistachase.com.");
      return;
    }
    setPaying({ plan, clientSecret: json.clientSecret, amountCents: json.amountCents });
  }

  async function afterCard() {
    setConfirming(true);
    setPaying(null);
    // The webhook usually lands within seconds; the sync call asks Stripe directly meanwhile.
    for (let i = 0; i < 6; i++) {
      const res = await fetch(`/api/custom-links/${encodeURIComponent(token)}/sync`, { method: "POST", cache: "no-store" }).catch(() => null);
      const json = res ? await res.json().catch(() => ({})) : {};
      if (json.booking) {
        setBooking(json.booking);
        if (json.booking.state === "paid" || json.booking.paidCents > (booking?.paidCents ?? 0)) break;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
    setConfirming(false);
  }

  if (loadError) {
    return (
      <Shell>
        <div className="rounded-none bg-white p-8 ring-1 ring-obsidian-900/[0.07]">
          <h1 className="text-3xl font-light text-obsidian-900">Booking link not found</h1>
          <p className="mt-3 text-base text-slate-600">{loadError}</p>
          <p className="mt-3 text-base text-slate-600">
            Need help? Email <a className="text-ocean-600 underline" href="mailto:support@vistachase.com">support@vistachase.com</a> or call +1 (825) 734-9456.
          </p>
        </div>
      </Shell>
    );
  }
  if (!booking) {
    return (
      <Shell>
        <p className="py-20 text-center text-base text-slate-600" role="status">
          Loading your trip…
        </p>
      </Shell>
    );
  }

  const b = booking;
  const lastDay = [...b.days.map((d) => d.date)].sort().pop() ?? b.departureDate;
  const payable = b.state === "open" || b.state === "part_paid";

  return (
    <Shell>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <header className="rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07] sm:p-8">
            <p className="text-sm uppercase tracking-[0.2em] text-ocean-700">Your private trip · {b.reference}</p>
            <h1 className="mt-2 text-3xl font-light leading-tight text-obsidian-900 sm:text-4xl">{b.title}</h1>
            <p className="mt-2 text-base text-slate-600">Prepared for {b.customerName}</p>
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-700">
              <li className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-ocean-600" aria-hidden="true" />
                {longDay(b.departureDate)}
                {lastDay !== b.departureDate ? ` – ${longDay(lastDay)}` : ""}
              </li>
              <li className="flex items-center gap-2">
                <Users className="h-4 w-4 text-ocean-600" aria-hidden="true" />
                {b.guests} {b.guests === 1 ? "guest" : "guests"}
              </li>
              <li>{b.tripType}</li>
            </ul>
          </header>

          <section aria-labelledby="days-heading" className="rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07] sm:p-8">
            <h2 id="days-heading" className="text-2xl font-light text-obsidian-900">
              {b.showItinerary ? "Your itinerary" : "Your days"}
            </h2>
            <ol className="mt-4 divide-y divide-obsidian-900/[0.07]">
              {b.days.map((d, i) => (
                <li key={i} className="py-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg text-obsidian-900">
                      Day {i + 1} · {longDay(d.date)}
                    </h3>
                    <span className="text-base text-obsidian-900">{cad(d.subtotalCents)}</span>
                  </div>
                  {d.title && <p className="text-base text-obsidian-900">{d.title}</p>}
                  {(d.startTime || d.endTime) && (
                    <p className="mt-1 flex items-center gap-2 text-sm text-slate-600">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      {[clock12(d.startTime), clock12(d.endTime)].filter(Boolean).join(" – ")}
                    </p>
                  )}
                  {d.pickup && (
                    <p className="mt-1 flex items-start gap-2 text-sm text-slate-600">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> Pickup: {d.pickup}
                    </p>
                  )}
                  {d.dropoff && (
                    <p className="mt-1 flex items-start gap-2 text-sm text-slate-600">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> Drop-off: {d.dropoff}
                    </p>
                  )}
                  {d.description && <p className="mt-3 whitespace-pre-line text-base leading-relaxed text-slate-700">{d.description}</p>}
                  {d.charges.length > 0 && (
                    <dl className="mt-3 space-y-1 text-sm text-slate-600">
                      <div className="flex justify-between gap-4">
                        <dt>Base price</dt>
                        <dd>{cad(d.basePriceCents)}</dd>
                      </div>
                      {d.charges.map((c, k) => (
                        <div key={k} className="flex justify-between gap-4">
                          <dt>{c.label}</dt>
                          <dd>{cad(c.amountCents)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              ))}
            </ol>
          </section>

          {b.notes && (
            <section aria-labelledby="notes-heading" className="rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07] sm:p-8">
              <h2 id="notes-heading" className="text-2xl font-light text-obsidian-900">
                Notes and inclusions
              </h2>
              <p className="mt-3 whitespace-pre-line text-base leading-relaxed text-slate-700">{b.notes}</p>
            </section>
          )}

          <section aria-labelledby="policies-heading" className="rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07] sm:p-8">
            <h2 id="policies-heading" className="text-2xl font-light text-obsidian-900">
              Policies for this booking
            </h2>
            {b.policies
              .filter((p) => p.points.length || p.url)
              .map((p) => (
                <div key={p.key} className="mt-5">
                  <h3 className="text-lg text-obsidian-900">{p.title}</h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-base leading-relaxed text-slate-700">
                    {p.points.map((pt, k) => (
                      <li key={k}>{pt}</li>
                    ))}
                  </ul>
                  {p.url && (
                    <a href={p.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm text-ocean-600 underline underline-offset-4 hover:text-obsidian-900">
                      Read the full {p.title.toLowerCase()} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              ))}
          </section>
        </div>

        <aside aria-labelledby="pay-heading" className="min-w-0 space-y-4 lg:sticky lg:top-[calc(var(--vc-header-h,80px)+1.5rem)]">
          <section className="rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07]">
            <h2 id="pay-heading" className="text-2xl font-light text-obsidian-900">
              Price
            </h2>
            <dl className="mt-4 space-y-2 text-base text-slate-700">
              {b.discountCents > 0 && (
                <>
                  <Row label="Regular price" value={cad(b.regularCents)} />
                  <Row label="Discount" value={`-${cad(b.discountCents)}`} />
                </>
              )}
              <Row label="Price before tax" value={cad(b.discountedCents)} />
              <Row label={`Tax (${b.taxBasisPoints / 100}%)`} value={cad(b.taxCents)} />
              <div className="flex justify-between gap-4 border-t border-obsidian-900/10 pt-2 text-lg text-obsidian-900">
                <dt>Total</dt>
                <dd>
                  {cad(b.totalCents)} {b.currency}
                </dd>
              </div>
              {b.paidCents > 0 && <Row label="Paid" value={cad(b.paidCents)} />}
              {b.paidCents > 0 && b.balanceCents > 0 && <Row label="Balance" value={cad(b.balanceCents)} strong />}
            </dl>
          </section>

          {b.state === "paid" && (
            <div role="status" className="flex gap-3 rounded-none bg-emerald-50 p-6 text-emerald-900 ring-1 ring-emerald-200">
              <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" />
              <p className="text-base">Paid in full. Thank you! A receipt is on its way to your email, and our team will contact you before your first day.</p>
            </div>
          )}
          {b.state === "expired" && <Notice text="This booking link has expired. Please contact us and we'll send you a new one." />}
          {b.state === "revoked" && <Notice text="This booking link is no longer active. Please contact us if you have questions." />}

          {confirming && (
            <p role="status" className="rounded-none bg-ocean-50 p-4 text-base text-ocean-900">
              Confirming your payment…
            </p>
          )}

          {payable && !confirming && (
            <section className="space-y-4 rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07]">
              {paying ? (
                <>
                  <p className="text-base text-obsidian-900">Pay {cad(paying.amountCents)} {b.currency} by card</p>
                  <StripeCheckoutForm clientSecret={paying.clientSecret} amountLabel={`${cad(paying.amountCents)} ${b.currency}`} onPaid={afterCard} />
                  <button type="button" className="text-sm text-slate-600 underline underline-offset-4" onClick={() => setPaying(null)}>
                    Choose a different payment option
                  </button>
                </>
              ) : (
                <>
                  <label className="flex items-start gap-3 text-sm text-slate-700">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-obsidian-900" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                    I&apos;ve read the itinerary and the policies for this booking.
                  </label>
                  {b.state === "part_paid" ? (
                    <PayButton disabled={busy} onClick={() => startPayment("BALANCE")} label={`Pay balance ${cad(b.balanceCents)}`} note={b.balanceDueDate ? `Due by ${longDay(b.balanceDueDate)}` : undefined} />
                  ) : (
                    <>
                      <PayButton disabled={busy} onClick={() => startPayment("FULL")} label={`Pay in full ${cad(b.totalCents)}`} />
                      {b.allowPartPayment && b.partPaymentCents && (
                        <PayButton
                          secondary
                          disabled={busy}
                          onClick={() => startPayment("PART")}
                          label={`Pay part now ${cad(b.partPaymentCents)}`}
                          note={`Balance ${cad(b.totalCents - b.partPaymentCents)}${b.balanceDueDate ? ` due by ${longDay(b.balanceDueDate)}` : " due before your trip"}`}
                        />
                      )}
                      <p className="text-sm text-slate-600">
                        This link is valid until {new Date(b.expiresAt).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })}.
                      </p>
                    </>
                  )}
                  {error && (
                    <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
                      {error}
                    </p>
                  )}
                  <p className="text-sm text-slate-600">Secure card payment by Stripe. Vista Chase never sees your card details.</p>
                </>
              )}
            </section>
          )}

          <p className="text-sm text-slate-600">
            Questions? Email <a className="text-ocean-600 underline" href="mailto:support@vistachase.com">support@vistachase.com</a> or call{" "}
            <a className="text-ocean-600 underline" href="tel:+18257349456">+1 (825) 734-9456</a>.
          </p>
        </aside>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-obsidian-50 text-obsidian-900">
      <div className="mx-auto max-w-7xl px-page py-10 sm:py-14">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-slate-600">
          <Link href="/" className="hover:text-obsidian-900 hover:underline">
            Home
          </Link>{" "}
          / Your private trip
        </nav>
        {children}
      </div>
    </div>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "text-obsidian-900" : ""}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Notice({ text }: { text: string }) {
  return <p className="rounded-none bg-summit-100 p-6 text-base text-obsidian-900 ring-1 ring-summit-300">{text}</p>;
}

function PayButton({ label, note, onClick, disabled, secondary = false }: { label: string; note?: string; onClick: () => void; disabled?: boolean; secondary?: boolean }) {
  return (
    <div>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`${secondary ? "border border-obsidian-900/20 bg-white text-obsidian-900 hover:bg-obsidian-50" : "golden-summit-btn"} inline-flex h-12 w-full items-center justify-center rounded-full px-6 text-base disabled:opacity-60`}
      >
        {label}
      </button>
      {note && <p className="mt-1.5 text-center text-sm text-slate-600">{note}</p>}
    </div>
  );
}
