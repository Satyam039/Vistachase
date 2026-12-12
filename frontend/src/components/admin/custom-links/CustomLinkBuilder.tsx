"use client";

// Admin → Custom booking links (owner, 2026-12-12, modelled on Banff Elite's screen): build a
// private trip day by day, agree a price (discount, tax, optional part payment), tailor the
// policies, and create a private link the customer opens to pay. The server recomputes every
// price; the boxes here are a preview. Opened from Messages with ?name=&email=… to prefill a
// "Customize your itinerary" request.

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, Plus, Trash2 } from "lucide-react";
import { Dropdown } from "@/components/forms/Dropdown";
import { PhoneField } from "@/components/forms/PhoneField";
import { dialCode } from "@/lib/countries";
import { adminApi, Panel, field, labelCls, primaryBtn, quietBtn } from "@/components/admin/staff/shared";
import {
  CUSTOM_PACKAGES,
  CUSTOM_TRIP_TYPES,
  POLICY_TITLES,
  addDays,
  cad,
  daySubtotal,
  defaultPolicies,
  emptyDay,
  previewTotals,
  toCents,
  type CustomDayDraft,
  type PolicyDraft,
  type PolicyKey,
} from "@/lib/customBookingLinks";

const TRIP_TYPE_OPTIONS = CUSTOM_TRIP_TYPES.map((t) => ({ value: t, label: t }));
const summaryBox = "rounded-xl bg-ocean-50 px-4 py-3 text-sm leading-relaxed text-obsidian-900";
const fieldset = "rounded-xl border border-obsidian-900/10 p-4 sm:p-5";
const legend = "px-2 text-base text-ocean-800";
const textarea = `${field} min-h-[88px] leading-relaxed`;

/** A datetime-local value (the admin's own clock) a week from now, at :00 or :30. */
function defaultExpiry() {
  const d = new Date(Date.now() + 7 * 86_400_000);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const todayLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

interface Created {
  url: string;
  reference: string;
  totalCents: number;
  emailed: boolean;
  emailError?: string;
}

export function CustomLinkBuilder({ notify }: { notify: (message: string) => void }) {
  const [tripType, setTripType] = useState<string>(CUSTOM_TRIP_TYPES[0]);
  const [title, setTitle] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [phoneCountry, setPhoneCountry] = useState("CA");
  const [phoneLocal, setPhoneLocal] = useState("");
  const [departureDate, setDepartureDate] = useState("");
  const [guests, setGuests] = useState("1");
  const [expiry, setExpiry] = useState("");
  const [packages, setPackages] = useState<string[]>([]);
  const [showItinerary, setShowItinerary] = useState(true);
  const [days, setDays] = useState<CustomDayDraft[]>([emptyDay()]);
  const [discounted, setDiscounted] = useState("");
  const [taxPercent, setTaxPercent] = useState("5");
  const [allowPart, setAllowPart] = useState(false);
  const [partAmount, setPartAmount] = useState("");
  const [balanceDue, setBalanceDue] = useState("");
  const [notes, setNotes] = useState("");
  const [policies, setPolicies] = useState<Record<PolicyKey, PolicyDraft>>(defaultPolicies);
  const [sendEmail, setSendEmail] = useState(true);
  const [enquiryId, setEnquiryId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<Created | null>(null);
  const [copied, setCopied] = useState(false);

  // Defaults that depend on the admin's clock, and the Messages prefill, once mounted.
  useEffect(() => {
    setExpiry(defaultExpiry());
    const q = new URLSearchParams(window.location.search);
    const date = q.get("date") ?? "";
    if (q.get("name")) setCustomerName(q.get("name")!);
    if (q.get("email")) setCustomerEmail(q.get("email")!);
    if (q.get("phone")) {
      const m = q.get("phone")!.match(/^\+(\d{1,4})\s*(.*)$/);
      setPhoneLocal(m ? m[2] : q.get("phone")!);
    }
    if (q.get("guests")) setGuests(q.get("guests")!);
    if (q.get("title")) setTitle(q.get("title")!);
    if (q.get("enquiry")) setEnquiryId(q.get("enquiry")!);
    if (q.get("notes")) setNotes(q.get("notes")!);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setDepartureDate(date);
      const n = Math.min(Math.max(Number(q.get("days")) || 1, 1), 14);
      setDays(Array.from({ length: n }, (_, i) => emptyDay(addDays(date, i))));
    }
  }, []);

  const totals = useMemo(() => previewTotals(days, discounted, taxPercent), [days, discounted, taxPercent]);

  const updateDay = (i: number, patch: Partial<CustomDayDraft>) => setDays((prev) => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const updateCharge = (i: number, c: number, patch: Partial<{ label: string; amount: string }>) =>
    setDays((prev) => prev.map((d, j) => (j === i ? { ...d, charges: d.charges.map((x, k) => (k === c ? { ...x, ...patch } : x)) } : d)));

  const nextDate = () => {
    const last = [...days].map((d) => d.date).filter(Boolean).sort().pop();
    return last ? addDays(last, 1) : departureDate;
  };

  function importPackages() {
    if (!packages.length) {
      notify("Tick one or more packages first.");
      return;
    }
    const imported = CUSTOM_PACKAGES.filter((p) => packages.includes(p.slug)).flatMap((p) => p.days());
    setDays((prev) => {
      // An untouched first day is replaced; otherwise the package days follow the last day.
      const blank = prev.length === 1 && !prev[0].title && !prev[0].description && !prev[0].basePrice;
      const base = blank ? [] : prev;
      let start = blank ? prev[0].date || departureDate : [...base].map((d) => d.date).filter(Boolean).sort().pop();
      if (!blank && start) start = addDays(start, 1);
      const added = imported.map((d, i) => ({ ...d, date: start ? addDays(start, i) : "" }));
      return [...base, ...added];
    });
    if (!title) setTitle(CUSTOM_PACKAGES.filter((p) => packages.includes(p.slug)).map((p) => p.label.replace(/^[A-Z -]+ - /, "")).join(" + "));
    notify(`Imported ${imported.length} ${imported.length === 1 ? "day" : "days"}. Add each day's price before creating the link.`);
  }

  const updatePolicy = (key: PolicyKey, patch: Partial<PolicyDraft>) => setPolicies((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    const errs: Record<string, string> = {};
    if (title.trim().length < 2) errs.title = "Give the trip a title.";
    if (customerName.trim().length < 2) errs.customerName = "Enter the customer's name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(customerEmail.trim())) errs.customerEmail = "Enter a valid email address.";
    if (!departureDate) errs.departureDate = "Choose the departure date.";
    if (!expiry) errs.expiresAt = "Choose when the link expires.";
    if (days.some((d) => !d.date)) errs.days = "Give every day a date.";
    if (totals.total < 100) errs.days = "Add day prices or charges: the total must be at least CAD 1.00.";
    if (allowPart && (toCents(partAmount) < 100 || toCents(partAmount) >= totals.total)) errs.partPaymentCents = "The part payment must be at least CAD 1.00 and less than the final total.";
    if (Object.keys(errs).length) {
      setFieldErrors(errs);
      setError(Object.values(errs)[0]);
      return;
    }
    setBusy(true);
    const payload = {
      tripType,
      title: title.trim(),
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim(),
      customerPhone: phoneLocal.trim() ? `+${dialCode(phoneCountry)} ${phoneLocal.trim()}` : "",
      guests: Math.max(1, Math.round(Number(guests) || 1)),
      departureDate,
      expiresAt: new Date(expiry).toISOString(),
      packageSlugs: packages,
      showItinerary,
      days: days.map((d) => ({
        date: d.date,
        startTime: d.startTime,
        endTime: d.endTime,
        title: d.title.trim(),
        basePriceCents: toCents(d.basePrice),
        pickup: d.pickup.trim(),
        dropoff: d.dropoff.trim(),
        description: d.description.trim(),
        charges: d.charges.filter((c) => c.label.trim() || toCents(c.amount)).map((c) => ({ label: c.label.trim() || "Charge", amountCents: toCents(c.amount) })),
      })),
      discountedCents: discounted.trim() === "" ? null : toCents(discounted),
      taxPercent: Number(taxPercent) || 0,
      allowPartPayment: allowPart,
      partPaymentCents: allowPart ? toCents(partAmount) : null,
      balanceDueDate: allowPart && balanceDue ? balanceDue : null,
      notes: notes.trim(),
      policies: Object.fromEntries(
        (Object.keys(policies) as PolicyKey[]).map((k) => [k, { ...policies[k], url: policies[k].url.trim(), points: policies[k].points.map((p) => p.trim()).filter(Boolean) }]),
      ),
      sendEmail,
      enquiryId,
    };
    const res = await adminApi<{ url: string; link: { reference: string; totalCents: number }; emailed: boolean; emailError?: string; fields?: Record<string, string> }>("/custom-links", "POST", payload);
    setBusy(false);
    if (!res.ok) {
      setFieldErrors((res.data.fields as unknown as Record<string, string>) ?? {});
      setError(res.data.error ?? "The link couldn't be created. Please check the form.");
      return;
    }
    setCreated({ url: res.data.url, reference: res.data.link.reference, totalCents: res.data.link.totalCents, emailed: res.data.emailed, emailError: res.data.emailError });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (created) {
    return (
      <Panel id="link-created" title="Private booking link created" description={`Booking ${created.reference} · final total ${cad(created.totalCents)} CAD`}>
        <div className="space-y-5 px-6 py-6">
          <p className="text-base text-slate-700">
            {created.emailed
              ? `The link was emailed to ${customerEmail}.`
              : sendEmail
                ? `The link was created but the email couldn't be sent${created.emailError ? ` (${created.emailError})` : ""}. Copy the link and send it yourself, or resend it from Custom booking data.`
                : "Copy the link below and send it to your customer."}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input readOnly value={created.url} className={`${field} font-mono text-sm`} aria-label="Private booking link" onFocus={(e) => e.currentTarget.select()} />
            <button
              type="button"
              className={primaryBtn}
              onClick={() => {
                void navigator.clipboard?.writeText(created.url);
                setCopied(true);
              }}
            >
              {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={created.url} target="_blank" rel="noopener noreferrer" className={quietBtn}>
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open customer page
            </a>
            <Link href="/admin/custom-links/data" className={quietBtn}>
              View custom booking data
            </Link>
            <button type="button" className={quietBtn} onClick={() => window.location.assign("/admin/custom-links")}>
              Create another link
            </button>
          </div>
        </div>
      </Panel>
    );
  }

  const fe = (k: string) =>
    fieldErrors[k] ? (
      <span role="alert" className="mt-1.5 block text-sm text-red-700">
        {fieldErrors[k]}
      </span>
    ) : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <Panel id="trip" title="Trip and customer">
        <div className="grid gap-5 px-6 py-6 md:grid-cols-2">
          <div>
            <Dropdown label="Trip type" value={tripType} onChange={setTripType} options={TRIP_TYPE_OPTIONS} />
          </div>
          <label className="block">
            <span className={labelCls}>Trip title</span>
            <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Anniversary trip in Banff" maxLength={160} />
            {fe("title")}
          </label>
          <label className="block">
            <span className={labelCls}>Customer name</span>
            <input className={field} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="e.g. Alex Morgan" autoComplete="off" />
            {fe("customerName")}
          </label>
          <label className="block">
            <span className={labelCls}>Customer email</span>
            <input className={field} type="email" value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="e.g. guest@example.com" autoComplete="off" />
            {fe("customerEmail")}
          </label>
          <div>
            <PhoneField label="Customer phone" country={phoneCountry} onCountryChange={setPhoneCountry} value={phoneLocal} onChange={setPhoneLocal} heightClass="h-12" roundedClass="rounded-xl" />
          </div>
          <label className="block">
            <span className={labelCls}>Departure date</span>
            <input
              className={field}
              type="date"
              min={todayLocal()}
              value={departureDate}
              onChange={(e) => {
                const v = e.target.value;
                setDepartureDate(v);
                // The first day follows the departure date until staff set it themselves.
                setDays((prev) => (prev.length && (!prev[0].date || prev[0].date === departureDate) ? prev.map((d, i) => ({ ...d, date: v ? addDays(v, i) : d.date })) : prev));
              }}
            />
            <span className="mt-1.5 block text-sm text-slate-600">The trip&apos;s first day. Day dates follow it.</span>
            {fe("departureDate")}
          </label>
          <label className="block">
            <span className={labelCls}>Guests</span>
            <input className={field} type="number" min={1} max={60} value={guests} onChange={(e) => setGuests(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelCls}>Link expiry (your local time)</span>
            <input className={field} type="datetime-local" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
            <span className="mt-1.5 block text-sm text-slate-600">After this the customer can&apos;t pay the link (a started balance still can be).</span>
            {fe("expiresAt")}
          </label>
        </div>
      </Panel>

      <Panel
        id="itinerary"
        title="Packages and itinerary"
        description="Package selection is optional. Import adds each package's days with that day's itinerary in its description. Prices are CAD totals for the whole group; these links don't hold seats on public departures."
      >
        <div className="space-y-5 px-6 py-6">
          <fieldset className={fieldset}>
            <legend className="sr-only">Packages</legend>
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {CUSTOM_PACKAGES.map((p) => (
                <label key={p.slug} className="flex items-center gap-3 text-sm text-obsidian-900">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-ocean-600"
                    checked={packages.includes(p.slug)}
                    onChange={(e) => setPackages((prev) => (e.target.checked ? [...prev, p.slug] : prev.filter((s) => s !== p.slug)))}
                  />
                  {p.label}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="button" className={quietBtn} onClick={importPackages}>
            Import package stops into separate days
          </button>
          <label className="flex items-center gap-3 text-sm text-obsidian-900">
            <input type="checkbox" className="h-4 w-4 accent-ocean-600" checked={showItinerary} onChange={(e) => setShowItinerary(e.target.checked)} />
            Show the custom itinerary to the customer
          </label>
          {fe("days")}

          {days.map((d, i) => (
            <fieldset key={i} className={fieldset}>
              <legend className={legend}>Day {i + 1}</legend>
              <div className="grid gap-4 md:grid-cols-3">
                <label className="block">
                  <span className={labelCls}>Date</span>
                  <input className={field} type="date" value={d.date} onChange={(e) => updateDay(i, { date: e.target.value })} />
                  <span className="mt-1.5 block text-sm text-slate-600">Gaps between days are allowed.</span>
                </label>
                <label className="block">
                  <span className={labelCls}>Start time</span>
                  <input className={field} type="time" value={d.startTime} onChange={(e) => updateDay(i, { startTime: e.target.value })} />
                </label>
                <label className="block">
                  <span className={labelCls}>End time</span>
                  <input className={field} type="time" value={d.endTime} onChange={(e) => updateDay(i, { endTime: e.target.value })} />
                </label>
                <label className="block md:col-span-3">
                  <span className={labelCls}>Day title (optional)</span>
                  <input className={field} value={d.title} onChange={(e) => updateDay(i, { title: e.target.value })} placeholder="e.g. Banff and Lake Louise" maxLength={160} />
                </label>
                <label className="block">
                  <span className={labelCls}>Base price (CAD)</span>
                  <input className={field} inputMode="decimal" value={d.basePrice} onChange={(e) => updateDay(i, { basePrice: e.target.value })} placeholder="e.g. 1599.00" />
                </label>
                <div className={`${summaryBox} md:col-span-2`}>
                  Base price: {cad(toCents(d.basePrice))}
                  {d.charges.length > 0 && <> · Charges: {cad(daySubtotal(d) - toCents(d.basePrice))}</>}
                  <br />
                  <strong className="font-medium">Day subtotal (before booking discount and tax): {cad(daySubtotal(d))}</strong>
                </div>
                <label className="block md:col-span-1">
                  <span className={labelCls}>Pickup location / address</span>
                  <textarea className={textarea} value={d.pickup} onChange={(e) => updateDay(i, { pickup: e.target.value })} placeholder="e.g. Hotel name and pickup address" />
                </label>
                <label className="block md:col-span-2">
                  <span className={labelCls}>Drop-off location / address</span>
                  <textarea className={textarea} value={d.dropoff} onChange={(e) => updateDay(i, { dropoff: e.target.value })} placeholder="e.g. Hotel, airport or drop-off address" />
                </label>
                <label className="block md:col-span-3">
                  <span className={labelCls}>Description / timed itinerary</span>
                  <textarea
                    className={`${textarea} min-h-[140px]`}
                    value={d.description}
                    onChange={(e) => updateDay(i, { description: e.target.value })}
                    placeholder={"08:00 AM – Hotel pickup\n09:30 AM – Lake Louise\n12:30 PM – Lunch break"}
                  />
                </label>
              </div>

              <div className="mt-5">
                <p className="text-sm text-obsidian-900">Additional charges</p>
                {d.charges.map((c, k) => (
                  <div key={k} className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto] sm:items-end">
                    <label className="block">
                      <span className={labelCls}>Charge name</span>
                      <input className={field} value={c.label} onChange={(e) => updateCharge(i, k, { label: e.target.value })} placeholder="e.g. Gondola tickets, airport transfer" />
                    </label>
                    <label className="block">
                      <span className={labelCls}>Amount (CAD)</span>
                      <input className={field} inputMode="decimal" value={c.amount} onChange={(e) => updateCharge(i, k, { amount: e.target.value })} placeholder="0.00" />
                    </label>
                    <button type="button" className={quietBtn} aria-label={`Remove charge ${k + 1} on day ${i + 1}`} onClick={() => updateDay(i, { charges: d.charges.filter((_, x) => x !== k) })}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                <div className="mt-3 flex flex-wrap gap-3">
                  <button type="button" className={quietBtn} onClick={() => updateDay(i, { charges: [...d.charges, { label: "", amount: "" }] })}>
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add charge
                  </button>
                  {days.length > 1 && (
                    <button type="button" className={quietBtn} onClick={() => setDays((prev) => prev.filter((_, j) => j !== i))}>
                      Remove day
                    </button>
                  )}
                </div>
              </div>
            </fieldset>
          ))}
          <button type="button" className={quietBtn} onClick={() => setDays((prev) => [...prev, emptyDay(nextDate())])}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Add day
          </button>
        </div>
      </Panel>

      <Panel id="price" title="Agreed price and payment" description="Regular price is the sum of all day prices and named charges. Enter the discounted price; tax is applied once to that discounted booking total.">
        <div className="grid gap-5 px-6 py-6 md:grid-cols-2">
          <label className="block">
            <span className={labelCls}>Regular price before tax (CAD)</span>
            <input className={`${field} bg-obsidian-50`} readOnly value={(totals.regular / 100).toFixed(2)} />
            <span className="mt-1.5 block text-sm text-slate-600">Calculated from all days and charges.</span>
          </label>
          <label className="block">
            <span className={labelCls}>Discounted price before tax (CAD)</span>
            <input className={field} inputMode="decimal" value={discounted} onChange={(e) => setDiscounted(e.target.value)} placeholder="Leave blank to use the regular price" />
            {fe("discountedCents")}
          </label>
          <label className="block">
            <span className={labelCls}>Booking tax (%)</span>
            <input className={field} type="number" min={0} max={20} step="0.01" value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} />
            <span className="mt-1.5 block text-sm text-slate-600">5% GST by default. Set 0 if your price already includes tax.</span>
          </label>
          <div className={`${summaryBox} md:col-span-2`}>
            Regular price: {cad(totals.regular)}
            <br />
            Discount: -{cad(totals.discount)}
            <br />
            Discounted price: {cad(totals.discounted)}
            <br />
            Tax ({totals.taxPercent}%): {cad(totals.tax)}
            <br />
            <strong className="font-medium">Final booking total: {cad(totals.total)} CAD</strong>
          </div>
          <label className="flex items-center gap-3 text-sm text-obsidian-900 md:col-span-2">
            <input
              type="checkbox"
              className="h-4 w-4 accent-ocean-600"
              checked={allowPart}
              onChange={(e) => {
                setAllowPart(e.target.checked);
                if (e.target.checked && !partAmount && totals.total) setPartAmount(((Math.round(totals.total * 0.2) / 100).toFixed(2)));
              }}
            />
            Allow part payment as an alternative to full payment
          </label>
          {allowPart && (
            <>
              <label className="block">
                <span className={labelCls}>Part payment now (CAD)</span>
                <input className={field} inputMode="decimal" value={partAmount} onChange={(e) => setPartAmount(e.target.value)} placeholder="e.g. 20% of the total" />
                <span className="mt-1.5 block text-sm text-slate-600">
                  Balance after it: {cad(Math.max(0, totals.total - toCents(partAmount)))}. The customer pays it through the same link.
                </span>
                {fe("partPaymentCents")}
              </label>
              <label className="block">
                <span className={labelCls}>Balance due date (optional)</span>
                <input className={field} type="date" value={balanceDue} max={[...days.map((d) => d.date)].filter(Boolean).sort()[0]} onChange={(e) => setBalanceDue(e.target.value)} />
                {fe("balanceDueDate")}
              </label>
            </>
          )}
          <label className="block md:col-span-2">
            <span className={labelCls}>Customer notes / inclusions / terms</span>
            <textarea className={textarea} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Add inclusions, special requests and customer notes" maxLength={6000} />
          </label>
        </div>
      </Panel>

      <Panel
        id="policies"
        title="Privacy, terms and cancellation policies"
        description="Vista Chase's policies are filled in. Tailor the text and links for this trip before creating it. The policy text always shows on the customer's booking page; choose which ones go in the email and whether to show full-policy link buttons."
      >
        <div className="space-y-5 px-6 py-6">
          {(Object.keys(POLICY_TITLES) as PolicyKey[]).map((key) => {
            const p = policies[key];
            return (
              <fieldset key={key} className={fieldset}>
                <legend className={legend}>{POLICY_TITLES[key]}</legend>
                <div className="space-y-4">
                  <label className="flex items-center gap-3 text-sm text-obsidian-900">
                    <input type="checkbox" className="h-4 w-4 accent-ocean-600" checked={p.includeInEmail} onChange={(e) => updatePolicy(key, { includeInEmail: e.target.checked })} />
                    Include this policy in the customer email
                  </label>
                  <label className="flex items-center gap-3 text-sm text-obsidian-900">
                    <input type="checkbox" className="h-4 w-4 accent-ocean-600" checked={p.showLink} onChange={(e) => updatePolicy(key, { showLink: e.target.checked })} />
                    Show a full-policy link button in the email and on the booking page
                  </label>
                  <label className="block">
                    <span className={labelCls}>Full policy URL (optional)</span>
                    <input className={field} value={p.url} onChange={(e) => updatePolicy(key, { url: e.target.value })} />
                  </label>
                  <div>
                    <p className="text-sm text-ocean-800">{POLICY_TITLES[key]} bullet points</p>
                    <p className="text-sm text-slate-600">Each point appears as a separate bullet in the customer email and on the booking page.</p>
                    <ul className="mt-3 space-y-3">
                      {p.points.map((pt, k) => (
                        <li key={k} className="space-y-1">
                          <textarea
                            className={textarea}
                            value={pt}
                            aria-label={`${POLICY_TITLES[key]} point ${k + 1}`}
                            onChange={(e) => updatePolicy(key, { points: p.points.map((x, j) => (j === k ? e.target.value : x)) })}
                          />
                          <button type="button" className="text-sm text-slate-600 underline underline-offset-4 hover:text-obsidian-900" onClick={() => updatePolicy(key, { points: p.points.filter((_, j) => j !== k) })}>
                            Remove point
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button type="button" className={`${quietBtn} mt-3`} onClick={() => updatePolicy(key, { points: [...p.points, ""] })}>
                      <Plus className="h-4 w-4" aria-hidden="true" /> Add bullet point
                    </button>
                  </div>
                </div>
              </fieldset>
            );
          })}
        </div>
      </Panel>

      <div className="flex flex-col gap-4 rounded-none bg-white px-6 py-5 ring-1 ring-obsidian-900/[0.07] sm:flex-row sm:items-center sm:justify-between">
        <label className="flex items-center gap-3 text-sm text-obsidian-900">
          <input type="checkbox" className="h-4 w-4 accent-ocean-600" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
          Email the link to the customer now
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-sm text-slate-700">Total {cad(totals.total)} CAD</span>
          <button type="submit" className={primaryBtn} disabled={busy}>
            {busy ? "Creating…" : "Create private booking link"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}
    </form>
  );
}
