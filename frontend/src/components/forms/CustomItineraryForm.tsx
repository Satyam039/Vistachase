"use client";

// "Customize your itinerary" form (owner, 2026-12-10, mirroring Banff Elite's custom itinerary page):
// the guest picks places, activities, days and pace, then their dates, group and contact details.
// Sent as an enquiry (POST /api/enquiries with `customItinerary`), so it gets the contact form's spam
// checks, lands in Admin → Messages and is emailed to the team, who reply with a plan and a price.

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, CheckCircle2, Send } from "lucide-react";
import { Dropdown } from "@/components/forms/Dropdown";
import { PhoneField } from "@/components/forms/PhoneField";
import { dialCode, phoneCountries } from "@/lib/countries";
import { openDatePicker } from "@/lib/utils/datePicker";
import { STAYING_IN_OPTIONS } from "@/lib/stayingIn";
import { TURNSTILE_SITE_KEY, useFormToken, useTurnstile } from "@/lib/spamGuard";
import {
  CUSTOM_ACTIVITIES,
  CUSTOM_MAX_DAYS,
  CUSTOM_OCCASIONS,
  CUSTOM_PACES,
  CUSTOM_PLACES,
} from "@/lib/customItinerary";

const MAX_GUESTS = 28;
const FIELD =
  "h-12 w-full rounded-xl border border-obsidian-900/10 bg-white px-4 text-base text-obsidian-900 placeholder:text-slate-500 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-600/30 aria-[invalid=true]:border-red-600";
const CHIP =
  "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ocean-600";

type Fields = "places" | "days" | "pace" | "date" | "guests" | "stayingIn" | "name" | "email" | "phone" | "message";

const DAY_OPTIONS = Array.from({ length: CUSTOM_MAX_DAYS }, (_, i) => ({
  value: String(i + 1),
  label: i === 0 ? "1 day" : `${i + 1} days`,
}));
const OCCASION_OPTIONS = [{ value: "", label: "No special occasion" }, ...CUSTOM_OCCASIONS.map((o) => ({ value: o, label: o }))];
const STAYING_IN_DROPDOWN = STAYING_IN_OPTIONS.map((o) => ({ value: o, label: o }));

/** YYYY-MM-DD plus `n` days, on the calendar (no time zone involved). */
function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function ChipGroup({
  legend,
  hint,
  options,
  selected,
  onToggle,
  error,
  errorId,
}: {
  legend: string;
  hint?: string;
  options: readonly string[];
  selected: string[];
  onToggle: (value: string) => void;
  error?: string;
  errorId?: string;
}) {
  return (
    <fieldset className="sm:col-span-2" aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 block text-sm font-medium text-slate-700">{legend}</legend>
      {hint && <p className="mb-3 text-sm text-slate-600">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = selected.includes(option);
          return (
            <button
              key={option}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(option)}
              className={`${CHIP} ${
                on ? "border-obsidian-900 bg-obsidian-900 text-white" : "border-obsidian-900/15 bg-white text-obsidian-900 hover:border-obsidian-900/40"
              }`}
            >
              {on && <Check className="h-4 w-4" aria-hidden="true" />}
              {option}
            </button>
          );
        })}
      </div>
      {error && (
        <span id={errorId} role="alert" className="mt-1.5 block text-sm text-red-700">
          {error}
        </span>
      )}
    </fieldset>
  );
}

export function CustomItineraryForm() {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Fields, string>>>({});
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const formToken = useFormToken();
  const turnstileBox = useRef<HTMLDivElement>(null);
  const turnstile = useTurnstile(turnstileBox);

  const [places, setPlaces] = useState<string[]>([]);
  const [activities, setActivities] = useState<string[]>([]);
  const [days, setDays] = useState("1");
  const [pace, setPace] = useState<string>("balanced");
  const [occasion, setOccasion] = useState("");
  const [date, setDate] = useState("");
  const [guests, setGuests] = useState("");
  const [stayingIn, setStayingIn] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneCountry, setPhoneCountry] = useState("CA");
  const [phoneLocal, setPhoneLocal] = useState("");
  const [nationality, setNationality] = useState("");
  const [message, setMessage] = useState("");

  // Country names come from Intl, which differs between Node and browsers: list them once mounted.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const nationalityOptions = useMemo(() => {
    if (!mounted) return [];
    const { top, rest } = phoneCountries();
    return [...top, ...rest].map((c) => ({ value: c.name, label: `${c.flag} ${c.name}` }));
  }, [mounted]);

  const toggle = (setter: (fn: (prev: string[]) => string[]) => void) => (value: string) =>
    setter((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));

  const lastDay = date && Number(days) > 1 ? addDays(date, Number(days) - 1) : "";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const errs: Partial<Record<Fields, string>> = {};
    if (places.length === 0) errs.places = "Pick at least one place you'd like to see.";
    if (!date) errs.date = "Choose the day your trip starts.";
    else if (date < today) errs.date = "Choose today or a later date.";
    if (!guests || !Number.isInteger(Number(guests)) || Number(guests) < 1) errs.guests = "Enter the number of guests.";
    else if (Number(guests) > MAX_GUESTS) errs.guests = `Enter 1 to ${MAX_GUESTS} guests. For a bigger group, email support@vistachase.com.`;
    if (!stayingIn) errs.stayingIn = "Tell us where you're staying, or choose Arriving at Calgary Airport.";
    if (name.trim().length < 2) errs.name = "Enter your full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) errs.email = "Enter a valid email address.";
    if (phoneLocal.replace(/\D/g, "").length < 6) errs.phone = "Enter a valid phone number with country code.";

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setError("Please fill in the highlighted fields.");
      return;
    }
    if (!formToken.token) {
      formToken.reload();
      setError("We couldn't send that just now. Please wait a moment and try again.");
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstile.token) {
      setError("Please complete the security check below.");
      return;
    }

    setState("sending");
    const payload = {
      name: name.trim(),
      email: email.trim(),
      phone: `+${dialCode(phoneCountry)} ${phoneLocal.trim()}`,
      tourSlug: "private",
      date,
      toDate: lastDay,
      guests: Number(guests),
      stayingIn,
      message: message.trim().length >= 5 ? message.trim() : "Please plan a custom itinerary for us.",
      customItinerary: { places, activities, days: Number(days), pace, occasion, nationality },
      website: (e.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "",
      formToken: formToken.token,
      turnstileToken: turnstile.token || undefined,
    };

    try {
      const res = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        const f = (json.fields ?? {}) as Record<string, string[]>;
        const mapped: Partial<Record<Fields, string>> = {};
        for (const k of Object.keys(f)) {
          if (k === "date" || k === "toDate") mapped.date = f[k]?.[0] ?? "Choose today or a later date.";
          else if (k === "customItinerary") mapped.places = "Please check your places and trip details.";
          else if (k === "guests") mapped.guests = `Enter 1 to ${MAX_GUESTS} guests.`;
          else if (k === "email") mapped.email = "Enter a valid email address.";
          else if (k === "name") mapped.name = "Enter your name.";
          else if (k === "stayingIn") mapped.stayingIn = "Choose where you're staying.";
          else if (k === "message") mapped.message = "Please write a short note.";
        }
        setFieldErrors(mapped);
        setError(json.error ?? "Something went wrong. Please try again.");
        setState("idle");
        turnstile.reset();
        return;
      }
      setState("sent");
    } catch {
      setError("We couldn't send that just now. Please try again, or email support@vistachase.com.");
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <div role="status" className="flex flex-col items-start gap-4 py-6">
        <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </span>
        <h3 className="text-2xl font-light text-obsidian-900">Thanks, your itinerary request is with us</h3>
        <p className="text-base text-slate-600">
          Our team will email you a suggested plan and a price, usually within a day. For anything urgent, call +1 (825) 734-9456.
        </p>
      </div>
    );
  }

  const err = (k: Fields) =>
    fieldErrors[k] ? (
      <span id={`custom-${k}-error`} role="alert" className="mt-1.5 block text-sm text-red-700">
        {fieldErrors[k]}
      </span>
    ) : null;
  const aria = (k: Fields) => ({
    "aria-invalid": fieldErrors[k] ? true : undefined,
    "aria-describedby": fieldErrors[k] ? `custom-${k}-error` : undefined,
  });

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 sm:grid-cols-2">
      <h3 className="text-lg font-light text-obsidian-900 sm:col-span-2">1. Build your trip</h3>
      <ChipGroup
        legend="Places you'd like to see"
        hint="Pick as many as you like. We'll put them in a sensible order."
        options={CUSTOM_PLACES}
        selected={places}
        onToggle={toggle(setPlaces)}
        error={fieldErrors.places}
        errorId="custom-places-error"
      />
      <ChipGroup
        legend="Activities (optional)"
        hint="Tickets for activities are priced in your quote."
        options={CUSTOM_ACTIVITIES}
        selected={activities}
        onToggle={toggle(setActivities)}
      />

      <div className="block">
        <Dropdown name="days" label="Tour days" value={days} onChange={setDays} options={DAY_OPTIONS} />
      </div>
      <div className="block">
        <Dropdown name="occasion" label="Special occasion (optional)" value={occasion} onChange={setOccasion} options={OCCASION_OPTIONS} />
      </div>

      <fieldset className="sm:col-span-2">
        <legend className="mb-3 block text-sm font-medium text-slate-700">Your pace</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {CUSTOM_PACES.map((p) => (
            <label
              key={p.value}
              className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-4 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ocean-600 ${
                pace === p.value ? "border-obsidian-900 bg-obsidian-50" : "border-obsidian-900/15 bg-white hover:border-obsidian-900/40"
              }`}
            >
              <span className="flex items-center gap-2 text-base text-obsidian-900">
                <input
                  type="radio"
                  name="pace"
                  value={p.value}
                  checked={pace === p.value}
                  onChange={() => setPace(p.value)}
                  className="h-4 w-4 accent-obsidian-900"
                />
                {p.label}
              </span>
              <span className="text-sm text-slate-600">{p.note}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <h3 className="mt-2 text-lg font-light text-obsidian-900 sm:col-span-2">2. Dates and group</h3>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Start date</span>
        <input
          name="date"
          type="date"
          required
          min={today}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          onClick={openDatePicker}
          onFocus={openDatePicker}
          className={FIELD}
          {...aria("date")}
        />
        {lastDay && !fieldErrors.date && <span className="mt-1.5 block text-sm text-slate-600">Last tour day: {lastDay}</span>}
        {err("date")}
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Guests</span>
        <input
          name="guests"
          type="number"
          required
          min={1}
          max={MAX_GUESTS}
          inputMode="numeric"
          value={guests}
          onChange={(e) => setGuests(e.target.value)}
          placeholder="2"
          className={FIELD}
          {...aria("guests")}
        />
        {err("guests")}
      </label>

      <div className="block sm:col-span-2">
        <Dropdown
          name="stayingIn"
          label="We are staying in"
          placeholder="Choose a town or the airport"
          value={stayingIn}
          onChange={setStayingIn}
          options={STAYING_IN_DROPDOWN}
          invalid={!!fieldErrors.stayingIn}
          describedBy={fieldErrors.stayingIn ? "custom-stayingIn-error" : undefined}
        />
        {err("stayingIn")}
      </div>

      <h3 className="mt-2 text-lg font-light text-obsidian-900 sm:col-span-2">3. Your details</h3>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Full name</span>
        <input name="name" autoComplete="name" placeholder="Sarah Jenkins" value={name} onChange={(e) => setName(e.target.value)} className={FIELD} {...aria("name")} />
        {err("name")}
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Email</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={FIELD}
          {...aria("email")}
        />
        {err("email")}
      </label>

      <div className="block">
        <PhoneField
          label="Phone number"
          country={phoneCountry}
          onCountryChange={setPhoneCountry}
          value={phoneLocal}
          onChange={setPhoneLocal}
          heightClass="h-12"
          roundedClass="rounded-xl"
          error={fieldErrors.phone}
        />
      </div>

      <div className="block">
        <Dropdown
          name="nationality"
          label="Nationality (optional)"
          placeholder="Choose a country"
          searchable
          searchPlaceholder="Search countries"
          value={nationality}
          onChange={setNationality}
          options={nationalityOptions}
        />
      </div>

      <label className="block sm:col-span-2">
        <span className="mb-1.5 block text-sm font-medium text-slate-700">Anything else? (optional)</span>
        <textarea
          name="message"
          rows={4}
          maxLength={4000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Must-see stops, mobility needs, children's ages, how you'd like the days to feel."
          className={`${FIELD} h-auto py-3 leading-relaxed`}
          {...aria("message")}
        />
        {err("message")}
      </label>

      {/* Honeypot for bots: hidden from people and assistive technology. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {TURNSTILE_SITE_KEY && <div ref={turnstileBox} className="sm:col-span-2" />}

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 sm:col-span-2">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
        <button
          type="submit"
          disabled={state === "sending"}
          className="golden-summit-btn inline-flex h-12 items-center gap-2 rounded-full px-7 text-base disabled:opacity-70"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {state === "sending" ? "Sending…" : "Send my itinerary request"}
        </button>
        <p className="text-sm text-slate-600">No payment now. We reply with a plan and a price, usually within a day.</p>
      </div>
    </form>
  );
}
