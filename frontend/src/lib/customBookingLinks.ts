// Admin → Custom booking links (owner, 2026-12-12, modelled on Banff Elite's screen): the packages
// staff can import into separate days, and the Vista Chase policy text each new link starts with.
// The backend (modules/custom-links) validates the shapes and computes the price.

import { PACKAGE_ITINERARIES, TOUR_ITINERARIES } from "@/lib/itineraries";
import { DAY_TOUR_NAMES, PACKAGE_NAMES } from "@/lib/tourNames";

export const CUSTOM_TRIP_TYPES = ["Custom itinerary", "Private tour", "Multi-day journey", "Group trip", "Surprise or celebration", "Airport transfer"] as const;

export interface CustomCharge {
  label: string;
  amountCents: number;
}

export interface CustomDayDraft {
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  /** Typed text, so a half-typed price stays as typed; turned into cents when sent. */
  basePrice: string;
  pickup: string;
  dropoff: string;
  description: string;
  charges: { label: string; amount: string }[];
}

export const emptyDay = (date = ""): CustomDayDraft => ({ date, startTime: "", endTime: "", title: "", basePrice: "", pickup: "", dropoff: "", description: "", charges: [] });

/** Typed CAD ("1,250.5") → cents; blank or nonsense → 0. */
export const toCents = (typed: string) => {
  const n = Number(String(typed).replace(/[,$\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};

export const cad = (cents: number) => `$${(cents / 100).toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const daySubtotal = (d: CustomDayDraft) => toCents(d.basePrice) + d.charges.reduce((sum, c) => sum + toCents(c.amount), 0);

/** Same maths as the server (modules/custom-links/custom-link.schema.ts linkTotals). */
export function previewTotals(days: CustomDayDraft[], discounted: string, taxPercent: string) {
  const regular = days.reduce((sum, d) => sum + daySubtotal(d), 0);
  const typed = discounted.trim() === "" ? null : toCents(discounted);
  const disc = typed == null ? regular : Math.min(typed, regular);
  const bp = Math.round((Number(taxPercent) || 0) * 100);
  const tax = Math.round((disc * bp) / 10_000);
  return { regular, discounted: disc, discount: regular - disc, taxPercent: bp / 100, tax, total: disc + tax };
}

/** YYYY-MM-DD plus n days (calendar only). */
export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const stepLines = (slug: string) => (TOUR_ITINERARIES[slug]?.steps ?? []).map((s) => `${s.time} – ${s.text}`).join("\n");
const dayTour = (slug: string): Omit<CustomDayDraft, "date"> => ({ ...emptyDay(), title: DAY_TOUR_NAMES[slug] ?? slug, description: stepLines(slug) });
const packageDays = (slug: keyof typeof PACKAGE_ITINERARIES) =>
  PACKAGE_ITINERARIES[slug].map((d) => ({
    ...emptyDay(),
    title: d.title,
    description: [...d.stops.map((s) => `• ${s.name}: ${s.desc}`), d.closing].join("\n"),
  }));

/** What "Import package stops into separate days" adds for each package, one entry per day. */
export const CUSTOM_PACKAGES: { slug: string; label: string; days: () => Omit<CustomDayDraft, "date">[] }[] = [
  { slug: "banff-highlights-tour", label: DAY_TOUR_NAMES["banff-highlights-tour"], days: () => [dayTour("banff-highlights-tour")] },
  { slug: "shared-tours-icefields-jasper", label: DAY_TOUR_NAMES["shared-tours-icefields-jasper"], days: () => [dayTour("shared-tours-icefields-jasper")] },
  { slug: "two-day-rockies-explorer", label: PACKAGE_NAMES["two-day-rockies-explorer"], days: () => [dayTour("banff-highlights-tour"), dayTour("shared-tours-icefields-jasper")] },
  { slug: "banff-private-tour", label: DAY_TOUR_NAMES["banff-private-tour"], days: () => [dayTour("banff-private-tour")] },
  { slug: "icefields-jasper-private-tour", label: DAY_TOUR_NAMES["icefields-jasper-private-tour"], days: () => [dayTour("icefields-jasper-private-tour")] },
  { slug: "two-day-rockies-explorer-private", label: PACKAGE_NAMES["two-day-rockies-explorer-private"], days: () => [dayTour("banff-private-tour"), dayTour("icefields-jasper-private-tour")] },
  { slug: "three-day-rockies-discovery", label: PACKAGE_NAMES["three-day-rockies-discovery"], days: () => packageDays("three-day-rockies-discovery") },
  { slug: "four-day-rockies-and-jasper", label: PACKAGE_NAMES["four-day-rockies-and-jasper"], days: () => packageDays("four-day-rockies-and-jasper") },
];

export interface PolicyDraft {
  includeInEmail: boolean;
  showLink: boolean;
  url: string;
  points: string[];
}
export type PolicyKey = "privacy" | "terms" | "cancellation";

export const POLICY_TITLES: Record<PolicyKey, string> = {
  privacy: "Privacy policy",
  terms: "Terms and conditions",
  cancellation: "Cancellation policy",
};

/** Vista Chase's own policy wording (lib/policy.ts rules; full texts on the site), edited per trip. */
export const defaultPolicies = (): Record<PolicyKey, PolicyDraft> => ({
  privacy: {
    includeInEmail: true,
    showLink: false,
    url: "https://www.vistachase.com/privacy-policy",
    points: [
      "We use your name, contact details, guest count, travel dates and pickup/drop-off information to prepare and run your trip, arrange services and send you booking updates.",
      "Relevant details are shared only with your guide, driver and service providers where needed to deliver your booking. Card payments are processed securely by our payment provider; never send card details by email.",
      "Contact Vista Chase at support@vistachase.com about your booking information or privacy requests. Please share other travellers' details only with their permission.",
    ],
  },
  terms: {
    includeInEmail: true,
    showLink: false,
    url: "https://www.vistachase.com/terms-and-conditions",
    points: [
      "This booking covers the itinerary, guest count, pickup/drop-off arrangements and included services shown on this booking link. Prices are in CAD, and the final total includes the tax shown.",
      "Pay the full amount, or the part payment when one is offered. If you pay a part payment, the remaining balance and its due date are shown on this booking link.",
      "Please give accurate guest and pickup details and be ready at the agreed pickup time. Changes, extra stops and additional services depend on availability and a written agreement on any extra charge. Weather, road closures and safety conditions may require itinerary changes.",
    ],
  },
  cancellation: {
    includeInEmail: true,
    showLink: false,
    url: "https://www.vistachase.com/privacy-policy-vista-chase",
    points: [
      "Single-day private trips: cancel at least 72 hours before departure for a full refund. Trips of two or more days: cancel at least 72 hours before the first day for an 80% refund; 20% of the total price is non-refundable. No refund after that, or for a no-show.",
      "To cancel or change your date, email support@vistachase.com with your booking reference and travel date. A request doesn't cancel the booking until our team confirms it.",
      "Third-party tickets (gondola, cruises, Ice Explorer, Skywalk) follow the operator's rules. Refunds are checked against these terms and the payments received.",
    ],
  },
});
