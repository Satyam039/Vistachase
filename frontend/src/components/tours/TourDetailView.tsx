"use client";

// Tour detail page (cinematic design). Content comes from the catalog imported from the live
// vistachase.com product pages: facts strip, the live tab structure (Overview / Inclusions or
// Selection / Itinerary or Process / Seasonal), FAQs and "Explore more" cross-sells. The booking
// panel follows tour.bookingMode: BOKUN tours book scheduled departures through /book; ENQUIRY
// tours (custom private tours, multi-day) collect a vehicle + party size for a tailored quote.

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import Link from "next/link";
import {
  Calendar,
  Check,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  ChevronRight,
  Coffee,
  CheckCircle2,
  Send,
  ArrowUpRight,
} from "lucide-react";
import { Dropdown } from "@/components/forms/Dropdown";
import { DepartureCalendar } from "@/components/booking/DepartureCalendar";
import { docPanelExtras, docQuickFacts } from "@/lib/tourContent";
import { ComboOffer, SeasonPrices } from "@/components/tours/SeasonPrices";
import { PriceTag } from "@/components/pricing/PriceTag";
import { ActivityAddOnToggle, CombinedAddOnControl } from "@/components/booking/ActivityAddOnFields";
import { activityGuestsFor, combinedAddOnFor, type ActivityGuests } from "@/lib/activityAddOns";
import { inSummerSeason } from "@/lib/itineraries";
import { PRIVATE_VEHICLE_MAX_GUESTS, PRIVATE_VAN_GROUP_TEXT, vehicleSeats } from "@/lib/tours";
import { groupEnquiryHref } from "@/lib/experiences";
import { cancellationShort, SEATS_MESSAGE } from "@/lib/policy";
import { Rail } from "@/components/motion/Rail";
import { BreadcrumbJsonLd, JsonLd } from "@/components/seo/JsonLd";
import { ProductGallery, type GallerySlide } from "@/components/tours/ProductGallery";
import { TourSectionNav, TourSections } from "@/components/tours/TourSections";
import {
  TOUR_CARD_RAIL_ITEM,
  TourCard,
  departureFits,
  durationLabel,
  fromPrice,
  groupLabel,
  isVehicleTour,
  priceUnitLabel,
  reviewsLabel,
} from "@/components/tours/TourCard";
import type { DepartureAvailability, TourSection, TourWithAvailability } from "@/lib/api/types";
import { TOUR_PROVIDER } from "@/lib/seo/business";
import { baseTourName } from "@/lib/tourNames";

const CATEGORY = {
  SHARED: { label: "Shared tours", href: "/shared-tours", sub: "Small-group tours" },
  PRIVATE: { label: "Private tours", href: "/private-tours", sub: "Private, up to 13 guests" },
  MULTIDAY: { label: "Multi-Day Journeys", href: "/search?category=MULTIDAY" },
  SHUTTLE: { label: "Lake shuttles", href: "/shuttles", sub: "Seasonal lake access · listed pickups" },
  TICKET: { label: "Activity tickets", href: "/banff-activity-tickets", sub: "Timed around your tour" },
} as const;

const money = (amount: number) =>
  `CAD $${amount.toLocaleString("en-CA", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

function formatDeparture(departure: DepartureAvailability) {
  const parsed = new Date(`${departure.date}T00:00:00`);
  const day = Number.isNaN(parsed.getTime())
    ? departure.date
    : parsed.toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });
  return `${day} · ${departure.departureTime}`;
}

const FACT_ICONS = [Clock, Users, MapPin, Coffee];

/** Tour pages that show only the offer price in the price box (owner, 2026-11-21; Columbia Icefield
 *  Adventure 2026-11-23: the struck "$264 / Save 17%" is not an approved promotion). */
const NO_STRIKETHROUGH_SLUGS = new Set([
  "banff-highlights-tour",
  "banff-yoho-discovery",
  "shared-tours-icefields-jasper",
  "columbia-icefield-adventure",
  "banff-private-tour",
  // Private Columbia Icefield Adventure (owner, 2026-11-24): no approved promotion either.
  "icefields-jasper-private-tour",
]);

/** Headline cancellation link text per tour (owner, 2026-12-19: shared Columbia Icefield Adventure
 *  reads "Free 24 hour Cancellation"); other tours keep "Free cancellation". */
const CANCELLATION_LINK_LABEL: Record<string, string> = {
  "shared-tours-icefields-jasper": "Free 24 hour Cancellation",
  "columbia-icefield-adventure": "Free 24 hour Cancellation",
};

/** Banff Elite (sister company) plans fully tailored multi-day itineraries; the button shows once its URL is set. */
const BANFF_ELITE_URL = process.env.NEXT_PUBLIC_BANFF_ELITE_URL || "https://banffelite.com";

/** Enquiry-only products: choose a vehicle and party size, then request a tailored quote. */
function EnquiryPanel({ tour }: { tour: TourWithAvailability }) {
  const [vehicleId, setVehicleId] = useState(tour.vehicleOptions[0]?.id ?? "");
  const vehicle = tour.vehicleOptions.find((v) => v.id === vehicleId);
  const maxGuests = vehicle?.seats ?? tour.maxGroupSize;
  const [guests, setGuests] = useState(2);
  const partySize = Math.min(guests, maxGuests);
  const params = new URLSearchParams({ tour: tour.slug, guests: String(partySize) });
  if (vehicle) params.set("vehicle", vehicle.id);

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-ocean-500/10 border border-ocean-500/30 text-obsidian-900 text-xs space-y-1.5">
        <div className="flex items-center gap-2 font-bold">
          <Calendar className="w-4 h-4 text-ocean-600" />
          <span>Built Around Your Dates</span>
        </div>
        <p className="text-slate-700">
          Tell us your dates and must-see stops. We reply with a tailored plan and price, usually within a day.
        </p>
      </div>

      {tour.vehicleOptions.length > 0 && (
        <div className="space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700 block">Vehicle</span>
          <div role="radiogroup" aria-label="Vehicle" className="grid grid-cols-2 gap-2">
            {tour.vehicleOptions.map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={v.id === vehicleId}
                onClick={() => setVehicleId(v.id)}
                className={`p-3 rounded-xl border text-left text-sm transition-colors ${
                  v.id === vehicleId
                    ? "border-ocean-500 bg-ocean-500/10 text-obsidian-900"
                    : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <span className="font-semibold block">{v.label}</span>
                <span className="text-xs text-slate-600">Up to {v.seats} guests</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <PartySizeStepper value={partySize} max={maxGuests} onChange={setGuests} hint={`Up to ${maxGuests} guests`} />

      <div className="space-y-3 pt-2">
        <Link
          href={`/contact-us?${params.toString()}`}
          className="w-full py-4 rounded-xl font-bold text-xs uppercase tracking-widest text-obsidian-900 golden-summit-btn flex items-center justify-center gap-2 shadow-lg transition-all"
        >
          <Send className="w-4 h-4" />
          <span>Request This Tour</span>
        </Link>
        <Link
          href="/concierge"
          className="w-full py-3 rounded-xl font-medium text-xs text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 flex items-center justify-center gap-2 transition-colors"
        >
          <Sparkles className="w-4 h-4 text-ocean-600" />
          <span>Plan with the AI Concierge</span>
        </Link>
        {tour.category === "MULTIDAY" && BANFF_ELITE_URL && (
          <a
            href={BANFF_ELITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3 rounded-xl font-medium text-xs text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 flex items-center justify-center gap-2 transition-colors"
          >
            <span>Plan Your Journey with Banff Elite</span>
            <ArrowUpRight className="w-4 h-4 text-ocean-600" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        )}
      </div>
    </div>
  );
}

function PartySizeStepper({
  value,
  max,
  onChange,
  hint,
  label = "Guests",
  unit = ["Guest", "Guests"],
  min = 1,
  compact = false,
}: {
  value: number;
  max: number;
  onChange: (n: number) => void;
  hint: string;
  label?: string;
  unit?: [string, string];
  min?: number;
  /** One row (label and hint beside the control), so three of them fit a small laptop's panel. */
  compact?: boolean;
}) {
  if (compact) {
    const btn =
      "w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40";
    return (
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="block text-xs font-bold uppercase tracking-wider text-slate-700">{label}</span>
          <span className="block text-xs text-slate-500">{hint}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 p-1">
          <button type="button" aria-label={`Fewer ${unit[1].toLowerCase()}`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} className={btn}>
            -
          </button>
          <span className="w-6 text-center text-base font-bold tabular-nums text-slate-900" aria-live="polite">
            {value}
            <span className="sr-only"> {value === 1 ? unit[0] : unit[1]}</span>
          </span>
          <button type="button" aria-label={`More ${unit[1].toLowerCase()}`} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} className={btn}>
            +
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-700">
        <span>{label}</span>
        <span className="text-slate-500 font-normal normal-case tracking-normal">{hint}</span>
      </div>
      <div className="flex items-center justify-between p-1.5 rounded-xl border border-slate-300 bg-slate-50">
        <button
          type="button"
          aria-label={`Fewer ${unit[1].toLowerCase()}`}
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          -
        </button>
        <span className="font-bold text-base text-slate-900" aria-live="polite">
          {value} {value === 1 ? unit[0] : unit[1]}
        </span>
        <button
          type="button"
          aria-label={`More ${unit[1].toLowerCase()}`}
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
        >
          +
        </button>
      </div>
    </div>
  );
}

/**
 * Fixed bottom bar on phones. It publishes its height as --vc-bottom-bar-h so floating buttons
 * (the AI voice assistant) sit above it instead of covering the booking button.
 */
function MobileBookingBar({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // While the booking panel itself is on screen the bar (and the concierge button, globals.css
  // html[data-booking-in-view]) step aside, so neither covers the calendar or "Book now" on a phone.
  const [panelInView, setPanelInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    // globals.css adds it to the page's bottom scroll padding (focused elements stay clear of it).
    const update = () => root.style.setProperty("--vc-bottom-bar-h", panelInView ? "0px" : `${Math.ceil(el.getBoundingClientRect().height)}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--vc-bottom-bar-h");
    };
  }, [panelInView]);
  useEffect(() => {
    const panel = document.getElementById("booking");
    if (!panel || typeof IntersectionObserver === "undefined") return;
    const root = document.documentElement;
    const io = new IntersectionObserver(([entry]) => setPanelInView(entry.isIntersecting), { rootMargin: "0px 0px -15% 0px" });
    io.observe(panel);
    return () => {
      io.disconnect();
      root.removeAttribute("data-booking-in-view");
    };
  }, []);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-booking-in-view", panelInView);
  }, [panelInView]);
  return (
    <div
      ref={ref}
      className={`fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-md transition-transform duration-300 lg:hidden ${
        panelInView ? "pointer-events-none translate-y-full" : ""
      }`}
    >
      {children}
    </div>
  );
}

export function TourDetailView({
  tour,
  related = [],
  siteOrigin,
}: {
  tour: TourWithAvailability;
  /** Cross-sell tours ("Explore more"), in the order the live page lists them. */
  related?: TourWithAvailability[];
  /** Public site address; when given, the visible breadcrumb is also published as JSON-LD. */
  siteOrigin?: string;
}) {
  const categoryKey = tour.category as keyof typeof CATEGORY;
  const categoryInfo = CATEGORY[categoryKey] ?? CATEGORY.SHARED;
  const isPrivate = tour.category === "PRIVATE" || tour.category === "MULTIDAY";
  const isEnquiry = tour.bookingMode === "ENQUIRY";
  const price = fromPrice(tour);
  const unitLabel = priceUnitLabel(tour);
  // Owner (2026-11-21): Banff & Yoho Discovery shows only its offer price (CAD $220 per guest), with
  // no struck-through "was" price or "Save %" badge, like its tour cards (TourCard).
  const noStrikethrough = NO_STRIKETHROUGH_SLUGS.has(tour.slug);
  const panelExtras = docPanelExtras(tour.slug);

  const images = Array.from(new Set([tour.featuredImage, ...tour.galleryImages].filter(Boolean)));
  // Gallery slides (GetYourGuide / Viator): the product's own lead photo first, then the clips of
  // places it visits (matched by place, so not always the product itself), then the other photos.
  const [lead, ...rest] = images;
  const slides: GallerySlide[] = [
    ...(lead ? [{ kind: "image" as const, src: lead }] : []),
    ...tour.videos.map((video) => ({ kind: "video" as const, video })),
    ...rest.map((src) => ({ kind: "image" as const, src })),
  ];

  // Booking state
  const isVehicle = isVehicleTour(tour);
  const bookableDepartures = tour.departures.filter((d) => departureFits(tour, d, 1));
  const [selectedDepartureId, setSelectedDepartureId] = useState(bookableDepartures[0]?.id ?? "");
  const currentDeparture = tour.departures.find((d) => d.id === selectedDepartureId);
  // A private van may take more guests than the departure's listed seats (Private Columbia Icefield & Banff Private: 14).
  const maxAvailableSeats = isVehicle
    ? currentDeparture
      ? vehicleSeats(tour.slug, currentDeparture.capacityTotal)
      : undefined
    : currentDeparture?.seatsAvailable;
  const maxPartySize =
    tour.slug === "banff-private-tour"
      ? 14
      : Math.max(1, Math.min(maxAvailableSeats ?? tour.maxGroupSize, tour.maxGroupSize));
  const [guests, setPartySize] = useState(2);
  const partySize = Math.min(guests, maxPartySize);
  // Per-guest departures take adults (16–99), youth (6–15) and infants (0–5) separately: youth pay
  // the departure's youth price when it has one; infants pay the infant price and take a seat when
  // it has one, and ride free otherwise. The server re-prices at checkout. Together they fit the seats left.
  const [adultsWanted, setAdults] = useState(2);
  const [childrenWanted, setChildren] = useState(0);
  const [infantsWanted, setInfants] = useState(0);
  const infantsPay = currentDeparture?.infantPrice != null;
  const adults = Math.max(1, Math.min(adultsWanted, maxPartySize));
  const children = Math.max(0, Math.min(childrenWanted, maxPartySize - adults));
  const infants = Math.max(0, Math.min(infantsWanted, infantsPay ? maxPartySize - adults - children : 4));
  const seatedInfants = infantsPay ? infants : 0;
  const childFare = currentDeparture?.childPrice ?? currentDeparture?.price ?? price;
  const infantFare = currentDeparture?.infantPrice ?? 0;
  // No airport transfer on a single private day: the owner's approved rules (2026-11-10) offer it
  // only with private bookings of two or more tour days (the package checkouts).
  // Private tours: "Add-on activities" (owner, 2026-11-09); arranged by the team and paid separately.
  const offersActivities = tour.category === "PRIVATE";
  const [activities, setActivities] = useState(false);
  // Who joins the activities, with ages (owner, 2026-11-11); null until the guest changes it.
  const [activityGuests, setActivityGuests] = useState<ActivityGuests | null>(null);
  // Private Columbia Icefield (owner, 2026-11-24): Ice Explorer + Skywalk as one combined experience,
  // for a number of participants, summer dates only; a ticket request invoiced separately.
  const combined = offersActivities ? combinedAddOnFor(tour.slug) : null;
  const combinedAvailable = Boolean(currentDeparture && inSummerSeason(currentDeparture.date, tour.slug));
  const [participantsWanted, setParticipants] = useState<number | null>(null);
  const participants = Math.max(1, Math.min(participantsWanted ?? partySize, partySize));
  const combinedRequested = Boolean(combined && activities && combinedAvailable);
  const vanGroupText = PRIVATE_VEHICLE_MAX_GUESTS[tour.slug] ? PRIVATE_VAN_GROUP_TEXT : null;

  // FAQ accordion state

  // Schema.org structured data for SEO: the trip, plus its FAQ page
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "TouristTrip",
      name: baseTourName(tour.title),
      description: tour.metaDescription ?? tour.summary,
      touristType: isPrivate ? "Private Group" : "Small Group",
      // Absolute addresses: crawlers read JSON-LD without resolving it against the page.
      image: images.map((src) => (src.startsWith("/") ? `${siteOrigin ?? "https://www.vistachase.com"}${src}` : src)),
      offers: {
        "@type": "Offer",
        price,
        priceCurrency: tour.currency,
        availability: "https://schema.org/InStock",
        ...(tour.priceUnit === "GROUP" && {
          priceSpecification: { "@type": "UnitPriceSpecification", price, priceCurrency: tour.currency, unitText: "group" },
        }),
      },
      provider: TOUR_PROVIDER,
      // No aggregateRating: every tour carried the company's 1,700 reviews, and Google's review
      // snippet rules need reviews of this tour itself (fix recheck, 9 Nov 2026: N4 / doc D10).
    },
    ...(tour.faqs.length > 0
      ? [
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: tour.faqs.map((faq) => ({
              "@type": "Question",
              name: faq.question,
              acceptedAnswer: { "@type": "Answer", text: faq.answer },
            })),
          },
        ]
      : []),
  ];

  // The booking panel stays put beside the page on desktop, pinned 16px under the header, so
  // the calendar never moves with the page. It is shown whole when it fits the window; a taller
  // panel (short laptop screens) keeps the calendar in view and scrolls inside itself instead.
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelScrolls, setPanelScrolls] = useState(false);
  const updatePanelFit = useCallback(() => {
    const el = panelRef.current;
    if (!el) return;
    const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--vc-header-h")) || 96;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    setPanelScrolls(el.scrollHeight > window.innerHeight - header - 2 * rem);
  }, []);
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    updatePanelFit();
    const ro = new ResizeObserver(updatePanelFit);
    ro.observe(el);
    Array.from(el.children).forEach((child) => ro.observe(child)); // content growth while the panel is capped
    window.addEventListener("resize", updatePanelFit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updatePanelFit);
    };
  }, [updatePanelFit]);

  const calculatedTotal = currentDeparture
    ? isVehicle
      ? currentDeparture.price
      : currentDeparture.price * adults + childFare * children + infantFare * seatedInfants
    : price * partySize;

  // Quick highlights (owner's doc, 2026-11-04): Duration · Pickup · Group size · Instant
  // confirmation. Tickets keep the live page's facts.
  const instant = tour.bookingMode === "BOKUN" && tour.departures.length > 0;
  const docFacts = docQuickFacts(tour.slug);
  const quickHighlights: { label: string; value: string; icon: ComponentType<{ className?: string }> }[] = docFacts
    ? docFacts.map((f, i) => {
        const lower = f.label.toLowerCase();
        let icon: ComponentType<{ className?: string }> = CheckCircle2;
        if (/duration/i.test(lower)) icon = Clock;
        else if (/pickup/i.test(lower)) icon = MapPin;
        else if (/group/i.test(lower)) icon = Users;
        else if (/pricing/i.test(lower)) icon = Calendar;
        else if (/cancellation/i.test(lower)) icon = CheckCircle2;
        else icon = [Clock, Users, CheckCircle2, Calendar, MapPin, CheckCircle2][i % 6];
        return { ...f, icon };
      })
    : [
    { label: "Duration", value: durationLabel(tour), icon: Clock },
    {
      label: "Pickup",
      value: isPrivate
        ? "Doorstep pickup in Banff, Canmore or Lake Louise"
        : tour.category === "SHUTTLE"
          ? "Pickup in Banff, Canmore & Lake Louise"
          : "Hotel pickup in Banff & Canmore",
      icon: MapPin,
    },
    { label: "Group size", value: groupLabel(tour), icon: Users },
    instant
      ? { label: "Confirmation", value: "Instant confirmation", icon: CheckCircle2 }
      : { label: "Confirmation", value: isEnquiry ? "Tailored quote, usually within a day" : "Confirmed by our team, usually within a day", icon: CheckCircle2 },
  ];
  // Tickets: the live page's four facts, or generic ones when it has none.
  const facts: { label: string; value: string; icon: ComponentType<{ className?: string }> }[] =
    tour.category !== "TICKET"
      ? quickHighlights
      : tour.facts.length > 0
      ? tour.facts.slice(0, 4).map((f, i) => ({ label: f.label, value: f.value, icon: FACT_ICONS[i % FACT_ICONS.length] }))
      : [
          { label: "Duration", value: durationLabel(tour), icon: Clock },
          { label: "Party Capacity", value: groupLabel(tour), icon: Users },
          { label: "Hotel Pickup", value: "Banff & Canmore Included", icon: MapPin },
          { label: "Amenities", value: "Hot Drinks & Park Access", icon: Coffee },
        ];

  return (
    <div className="min-h-screen bg-obsidian-50 text-obsidian-900">
      {/* Tour text is editable in the admin, so "<" is escaped (JsonLd) and can't close the script. */}
      <JsonLd data={jsonLd} />
      {siteOrigin && (
        <BreadcrumbJsonLd
          origin={siteOrigin}
          items={[
            { name: "Home", path: "/" },
            // Search results aren't indexed, so a category that lands on /search gets no URL.
            { name: categoryInfo.label, path: categoryInfo.href.includes("?") ? undefined : categoryInfo.href },
            { name: tour.title, path: `/${tour.slug}` },
          ]}
        />
      )}

      {/* 01. HEADER: breadcrumb, title, rating and badges, then the mosaic gallery
          (GetYourGuide / Viator product page order). */}
      <section className="mx-auto max-w-7xl px-page pb-8 pt-8 sm:pt-10">
        <nav aria-label="Breadcrumb" className="mb-5">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
            <li>
              <Link href="/" className="hover:text-obsidian-900 hover:underline">
                Home
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="h-3.5 w-3.5" />
            </li>
            <li>
              <Link href={categoryInfo.href} className="hover:text-obsidian-900 hover:underline">
                {categoryInfo.label}
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="h-3.5 w-3.5" />
            </li>
            <li aria-current="page" className="max-w-[16rem] truncate text-obsidian-900 sm:max-w-none">
              {tour.title}
            </li>
          </ol>
        </nav>

        <div className="mb-6 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-4xl">
            <h1 className="text-balance text-3xl font-light leading-[1.1] tracking-tight text-obsidian-900 sm:text-4xl lg:text-5xl motion-safe:animate-[fadeUp_800ms_ease-out]">
              {tour.title}
            </h1>
            {/* Trust signals (owner's doc, 2026-11-04): rating · reviews · group size · free cancellation */}
            <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-slate-600">
              {tour.reviewCount > 0 ? (
                <>
                  <a href="#reviews" className="inline-flex items-center gap-1.5 text-obsidian-900 hover:underline">
                    <Star className="h-4 w-4 fill-summit-500 text-summit-500" aria-hidden="true" />
                    {tour.rating.toFixed(1)} rating
                  </a>
                  <span aria-hidden="true">·</span>
                  <a href="#reviews" className="hover:underline">{reviewsLabel(tour)}</a>
                </>
              ) : (
                <span>New on Vista Chase</span>
              )}
              {tour.category !== "TICKET" && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{groupLabel(tour)}</span>
                  <span aria-hidden="true">·</span>
                  <a href="#cancellation" title={cancellationShort(tour.category)} className="inline-flex items-center gap-1 text-emerald-800 hover:underline">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    {CANCELLATION_LINK_LABEL[tour.slug] ?? "Free cancellation"}
                  </a>
                </>
              )}
            </p>
          </div>
        </div>

        <ProductGallery slides={slides} title={tour.title} />
      </section>

      {/* 02. MAIN CONTENT + STICKY BOOKING PANEL */}
      <section className="mx-auto max-w-7xl px-page pb-16 pt-4">
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
          <div className="space-y-12 lg:col-span-7">
            {/* The "On this page" bar spans this column only, so it never slides over the booking panel. */}
            <TourSectionNav />
            {/* Key facts as icon rows (Civitatis / Expedia "Features") */}
            <ul aria-label="Key facts" className="grid grid-cols-1 gap-x-8 gap-y-5 rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07] sm:grid-cols-2 sm:p-8" data-stagger>
              {facts.map((fact) => (
                <li key={fact.label} className="flex items-start gap-3.5">
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ocean-50 text-ocean-700">
                    <fact.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-sm text-slate-600">
                      {fact.label}
                      <span className="sr-only">:</span>
                    </span>
                    <span className="block text-base text-obsidian-900">{fact.value}</span>
                  </span>
                </li>
              ))}
              {(tour.category === "TICKET" ? ["Mobile voucher"] : [])
                .filter((x): x is string => Boolean(x))
                .map((chip) => (
                  <li key={chip} className="flex items-start gap-3.5">
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                      <Check className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="pt-2.5 text-base text-obsidian-900">{chip}</span>
                  </li>
                ))}
            </ul>

            {/* Viator-style sections with a sticky "On this page" bar */}
            <TourSections tour={tour} />
          </div>

          {/* RIGHT 5 COLUMNS: STICKY BOOKING PANEL */}
          <div
            id="booking"
            className="relative scroll-mt-40 lg:sticky lg:top-[calc(var(--vc-header-h,96px)+1rem)] lg:col-span-5"
          >
            <div
              ref={panelRef}
              className={`${panelScrolls ? "lg:max-h-[calc(100vh-var(--vc-header-h,96px)-2rem)] lg:overflow-y-auto lg:overscroll-contain" : ""} rounded-none bg-white ring-1 ring-obsidian-900/[0.07] shadow-[0_30px_60px_-35px_rgba(12,31,33,0.4)] p-6 space-y-3.5`}
            >
              <div className="border-b border-slate-100 pb-3">
                <PriceTag
                  price={price}
                  currency={tour.currency}
                  unit={tour.category === "TICKET" ? "per ticket" : tour.slug === "banff-private-tour" ? "per private van" : unitLabel}
                  lead={isEnquiry ? "Tailored quote from" : tour.slug === "banff-private-tour" ? "Private van flat rate" : "From"}
                  showOriginal={!noStrikethrough}
                />
                {panelExtras.priceSeasons && (
                  <SeasonPrices
                    departures={tour.departures}
                    slug={tour.slug}
                    currency={tour.currency}
                    isVehicle={isVehicle}
                    unitLabel={tour.slug === "banff-private-tour" ? "per van" : "per vehicle"}
                  />
                )}
                {vanGroupText && <p className="mt-2 text-sm text-slate-700">{vanGroupText}. One price per private van.</p>}
                {/* No sales tax is added at checkout (backend booking-pricing.ts), so prices are tax-inclusive. */}
                {price > 0 && (
                  <p className="mt-1.5 text-sm text-slate-600">
                    {`Taxes included. ${isEnquiry ? "We confirm your total with your quote." : "Your total is shown before you pay."}`}
                  </p>
                )}
                {panelExtras.comboOffer && (
                  <div className="mt-2">
                    <ComboOffer />
                  </div>
                )}
              </div>

              {/* Enquiry products / departure selector */}
              {isEnquiry ? (
                <EnquiryPanel tour={tour} />
              ) : tour.departures.length === 0 ? (
                // No scheduled dates yet: still a clear primary action (request a date).
                <div className="space-y-4">
                  <PartySizeStepper
                    value={partySize}
                    max={tour.maxGroupSize}
                    onChange={setPartySize}
                    hint={isVehicle ? `Vehicle seats up to ${tour.maxGroupSize}` : `Up to ${tour.maxGroupSize} guests`}
                  />
                  <Link
                    href={`/contact-us?${new URLSearchParams({ tour: tour.slug, guests: String(partySize) }).toString()}`}
                    className="golden-summit-btn flex h-14 w-full items-center justify-center gap-2 rounded-full text-base text-obsidian-900"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    Request your date
                  </Link>
                  <Link
                    href="/concierge"
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-slate-300 bg-white text-base text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    <Sparkles className="h-4 w-4 text-ocean-600" aria-hidden="true" />
                    Ask the AI concierge
                  </Link>
                  <p className="flex items-start gap-2.5 rounded-2xl bg-ocean-50 p-4 text-sm leading-relaxed text-obsidian-800">
                    <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-ocean-700" aria-hidden="true" />
                    <span>
                      <span className="block text-base text-obsidian-900">Dates on request</span>
                      This season&rsquo;s dates are being scheduled. Tell us your day and party size and we&rsquo;ll
                      confirm availability, usually within a day.
                    </span>
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <DepartureCalendar
                    departures={tour.departures}
                    isBookable={(d) => departureFits(tour, d, 1)}
                    value={selectedDepartureId}
                    onChange={setSelectedDepartureId}
                    describe={(d) => (isVehicle ? `${money(d.price)} per vehicle` : `${SEATS_MESSAGE} · ${money(d.price)} per guest`)}
                    collapseOnSelect
                    showTimes={tour.category === "SHUTTLE"}
                  />

                  {/* Party: one guest count for a private vehicle, adults + children otherwise */}
                  {isVehicle ? (
                    <>
                      <PartySizeStepper
                        value={partySize}
                        max={maxPartySize}
                        onChange={setPartySize}
                        label={tour.slug === "banff-private-tour" ? "Guests — maximum 14" : undefined}
                        hint={
                          tour.slug === "banff-private-tour"
                            ? "12–13 guests recommended for extra comfort. Your group has the van exclusively."
                            : vanGroupText
                              ? `Up to ${maxPartySize} guests; 12–13 recommended`
                              : `Vehicle seats up to ${maxPartySize}`
                        }
                      />
                      {combined ? (
                        <CombinedAddOnControl
                          checked={activities}
                          onChange={setActivities}
                          participants={participants}
                          onParticipantsChange={setParticipants}
                          maxGuests={partySize}
                          available={combinedAvailable}
                        />
                      ) : offersActivities && (
                        <ActivityAddOnToggle
                          checked={activities}
                          onChange={setActivities}
                          guests={activityGuests ?? activityGuestsFor(partySize)}
                          onGuestsChange={setActivityGuests}
                          maxGuests={partySize}
                          label={tour.slug === "banff-private-tour" ? "Add a Lake Minnewanka cruise — optional" : undefined}
                          note={
                            tour.slug === "banff-private-tour"
                              ? "Cruise admission costs extra and is subject to seasonal operation and ticket availability. Select this option when booking, or contact us well in advance so our team can arrange tickets. Cruise timing may require changes to other sightseeing stops. We'll arrange tickets on your behalf and collect payment separately once confirmed."
                              : undefined
                          }
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <PartySizeStepper
                        compact
                        label="Adults"
                        unit={["Adult", "Adults"]}
                        value={adults}
                        max={maxPartySize - children - seatedInfants}
                        onChange={setAdults}
                        hint="Age 16–99"
                      />
                      <PartySizeStepper
                        compact
                        label="Youth"
                        unit={["Youth", "Youth"]}
                        min={0}
                        value={children}
                        max={maxPartySize - adults - seatedInfants}
                        onChange={setChildren}
                        hint={`Age 6–15 · ${currentDeparture?.childPrice != null ? `${money(currentDeparture.childPrice)} each` : "same fare as adults"}`}
                      />
                      <PartySizeStepper
                        compact
                        label="Infants"
                        unit={["Infant", "Infants"]}
                        min={0}
                        value={infants}
                        max={infantsPay ? maxPartySize - adults - children : 4}
                        onChange={setInfants}
                        hint={`Age 0–5 · ${infantsPay ? `${money(infantFare)} each, own seat` : "free, on a lap"}`}
                      />
                      {/* More than 12: the team plans it (owner's doc, 2026-11-05). */}
                      <p className="text-xs text-slate-600">
                        Travelling with a larger group?{" "}
                        <Link href={groupEnquiryHref(currentDeparture?.date)} className="text-ocean-700 underline underline-offset-2 hover:text-ocean-800">
                          Plan a group trip with our team
                        </Link>
                      </p>
                    </>
                  )}

                  {/* Price Calculation Breakdown */}
                  <div className="px-4 py-3 rounded-2xl bg-slate-50 border border-slate-100 space-y-1.5 text-xs">
                    {isVehicle ? (
                      <>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>{tour.slug === "banff-private-tour" ? "Private van flat rate" : "Private vehicle flat rate"}</span>
                          <span>{money(calculatedTotal)}</span>
                        </div>
                        {combined
                          ? combinedRequested && (
                              <div className="flex items-center justify-between gap-3 text-slate-600">
                                <span>{`Ice Explorer + Skywalk request (${participants} ${participants === 1 ? "guest" : "guests"})`}</span>
                                <span className="text-right">Invoiced separately</span>
                              </div>
                            )
                          : offersActivities &&
                            activities && (
                              <div className="flex items-center justify-between gap-3 text-slate-600">
                                <span>Add-on activities</span>
                                <span className="text-right">Paid separately once confirmed</span>
                              </div>
                            )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>{`${adults} × ${money(currentDeparture?.price ?? price)} (${adults === 1 ? "adult" : "adults"})`}</span>
                          <span>{money((currentDeparture?.price ?? price) * adults)}</span>
                        </div>
                        {children > 0 && (
                          <div className="flex items-center justify-between text-slate-600">
                            <span>{`${children} × ${money(childFare)} (youth)`}</span>
                            <span>{money(childFare * children)}</span>
                          </div>
                        )}
                        {seatedInfants > 0 && (
                          <div className="flex items-center justify-between text-slate-600">
                            <span>{`${infants} × ${money(infantFare)} (${infants === 1 ? "infant" : "infants"})`}</span>
                            <span>{money(infantFare * infants)}</span>
                          </div>
                        )}
                      </>
                    )}
                    <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between font-bold text-slate-900 text-sm">
                      <span>Estimated total</span>
                      <span className="text-base text-obsidian-900 font-serif">{money(calculatedTotal)}</span>
                    </div>
                  </div>

                  {/* CTA Buttons */}
                  <div className="space-y-3 pt-2">
                    <Link
                      href={`/book?${new URLSearchParams({
                        departureId: selectedDepartureId || tour.departures[0]?.id || "",
                        ...(isVehicle
                          ? {
                              guests: String(partySize),
                              ...(combined
                                ? combinedRequested
                                  ? { activities: "1", actParticipants: String(participants) }
                                  : {}
                                : offersActivities && activities
                                ? (() => {
                                    const g = activityGuests ?? activityGuestsFor(partySize);
                                    return { activities: "1", actAdults: String(g.adults), actChildren: String(g.children), actInfants: String(g.infants) };
                                  })()
                                : {}),
                            }
                          : { guests: String(adults + children), adults: String(adults), children: String(children), ...(infants > 0 ? { infants: String(infants) } : {}) }),
                      }).toString()}`}
                      className="w-full h-13 py-4 rounded-full text-base font-medium text-obsidian-900 golden-summit-btn flex items-center justify-center gap-2 shadow-lg transition-all hover:scale-[1.01]"
                    >
                      <span>Book now</span>
                      <ChevronRight className="w-4 h-4" />
                    </Link>

                    <Link
                      href="/concierge"
                      className="w-full min-h-10 py-2.5 rounded-xl font-medium text-xs text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 flex items-center justify-center gap-2 transition-colors"
                    >
                      <Sparkles className="w-4 h-4 text-ocean-600" />
                      <span>Custom Inquiries &amp; Concierge</span>
                    </Link>
                  </div>
                </div>
              )}

              {/* Trust & Guarantee points */}
              <div className="pt-3 border-t border-slate-100 space-y-1 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>
                    {tour.slug === "banff-private-tour"
                      ? "Full refund when cancelled at least 72 hours before departure."
                      : cancellationShort(tour.category)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-ocean-600 shrink-0" aria-hidden="true" />
                  <span>Secure checkout · mobile voucher by email</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 03. YOU MIGHT ALSO LIKE (cross-sells from the live page) */}
      {related.length > 0 && (
        <section aria-labelledby="related-heading" className="overflow-hidden bg-white py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-page">
            <h2 id="related-heading" className="mb-8 text-3xl font-light tracking-tight text-obsidian-900 sm:text-4xl" data-reveal>
              You might also like
            </h2>
            <Rail label="You might also like" itemClassName={TOUR_CARD_RAIL_ITEM}>
              {related.map((t) => (
                <TourCard key={t.id} tour={t} />
              ))}
            </Rail>
          </div>
        </section>
      )}
      {/* Phones: price and booking always one tap away (GetYourGuide / Viator pattern) */}
      <MobileBookingBar>
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <PriceTag
            price={price}
            currency={tour.currency}
            unit={tour.category === "TICKET" ? "per ticket" : tour.slug === "banff-private-tour" ? "per private van" : unitLabel}
            lead={isEnquiry ? "Tailored quote from" : tour.slug === "banff-private-tour" ? "Private van flat rate" : "From"}
            layout="inline"
            showOriginal={!noStrikethrough}
          />
          <a href="#booking" className="golden-summit-btn inline-flex h-12 shrink-0 items-center rounded-full px-6 text-base">
            {isEnquiry || tour.departures.length === 0 ? "Request a date" : "Check availability"}
          </a>
        </div>
      </MobileBookingBar>
    </div>
  );
}
