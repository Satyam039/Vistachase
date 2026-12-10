// The website's tour itineraries: the single source for the tour pages AND the booking
// confirmation email / PDF itinerary (owner, 2026-11-14: "Fix outdated itineraries in booking
// confirmation emails and PDFs ... any itinerary changes made in the current tour data are
// reflected in future booking PDFs automatically").
//
// Used by lib/tourContent.ts (the four day tours' pages) and the Three- and Four-Day journey pages,
// and imported by the backend (backend/src/modules/bookings/tour-itinerary.ts, through the
// `@site/*` path alias) when it builds a booking's itinerary. Change an itinerary here and both the
// website and every booking PDF sent afterwards follow it.
//
// This file must stay plain data and small pure functions with NO imports, so the backend can
// compile it as it is.

export const GUIDE_CALL = "Your guide contacts you the evening before, between 6 and 9 PM, to confirm your exact pickup time.";
/** Booking terms the Columbia Icefield Adventure page lists (owner, 2026-11-23); page only, not in booking PDFs. */
export const ICEFIELD_PAGE_TERMS = [
  "Two seasonal itineraries: From May 15 to October 10 the tour includes the Ice Explorer and Skywalk at the Columbia Icefield. From October 11 to May 14 it visits Abraham Lake instead; the glacier activities are not part of the winter tour.",
  "Group size: A maximum of 12 guests per departure.",
  "What to wear in winter: Suitable winter footwear and warm clothing; ice cleats are provided wherever required.",
  "Minimum numbers: Each departure needs at least four passengers. If your departure doesn't reach four, we let you know at least one week before and offer alternatives or a full refund.",
  "Date changes: Changes requested at least 24 hours before departure are free, subject to availability.",
];

export const PRIVATE_PICKUP = "Doorstep pickup at your accommodation in Banff, Canmore or Lake Louise, at a time agreed with you before the tour.";
export const PRIVATE_BANFF_CANMORE_PICKUP = "Doorstep pickup at your accommodation in Banff or Canmore. Your guide contacts you the evening before your tour, normally between 6 and 9 PM, to confirm the exact pickup time and arrangements.";

export interface ItineraryStep {
  time: string;
  text: string;
}

export interface ItineraryStop {
  name: string;
  text: string;
  /** Visited only from June 1 to October 10 (Moraine Lake, the Ice Explorer and Skywalk). */
  summerOnly?: boolean;
}

export interface TourItinerary {
  /** The tour's website name, type first ("SHARED - BANFF & YOHO DISCOVERY"); same as lib/tourNames.ts DAY_TOUR_NAMES (a test checks). */
  title: string;
  /** How long the day lasts, as the tour page says it. */
  duration: string;
  /** The day in order: pickup, morning, midday, afternoon, return (tour page "Pickup times"). */
  steps: ItineraryStep[];
  /** Stop by stop, with time at each (tour page "Stop by Stop"). */
  stops: ItineraryStop[];
  /** Pickup & Meeting Points paragraphs, when the page has them. */
  pickup?: string[];
  /** Important information (tour page "Important Information"). */
  seasonal: string[];
  /**
   * From October 11 to May 31 the published itinerary doesn't apply and the team confirms the
   * route for the date (the page says so). Booking PDFs for those dates then say the route is to be
   * confirmed and staff are flagged, instead of listing stops that won't be visited.
   */
  winterRouteToBeConfirmed?: boolean;
  /**
   * The tour's own October 11 – May 31 itinerary, when it has one (the Columbia Icefield
   * Adventure's Abraham Lake route). Booking PDFs for winter dates use it instead of the summer one.
   */
  winter?: { stops: ItineraryStop[]; steps: ItineraryStep[]; notes: string[] };
}

/** First summer day (MM-DD) of the website's two seasons; the summer runs to October 10. */
export const SUMMER_START = "06-01";
export const SUMMER_END = "10-10";

/**
 * Tours whose summer starts earlier than June 1 (owner, 2026-12-10: the shared Columbia Icefield
 * Adventure's summer option, with the Ice Explorer and Skywalk and the summer price, runs from
 * May 15). Mirror of this rule everywhere a date is put in a season for that tour: seed prices,
 * Bókun rate, booking PDF / email itinerary, concierge.
 */
export const SUMMER_START_BY_SLUG: Record<string, string> = {
  "shared-tours-icefields-jasper": "05-15",
};

/** MM-DD the tour's summer starts (June 1 unless SUMMER_START_BY_SLUG says otherwise). */
export function summerStartFor(slug?: string | null): string {
  return (slug && SUMMER_START_BY_SLUG[slug]) || SUMMER_START;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const mdLabel = (md: string, short = false) => `${(short ? SHORT_MONTHS : MONTHS)[Number(md.slice(0, 2)) - 1]} ${Number(md.slice(3, 5))}`;

/** The tour's seasons in words: { summer: "May 15 to October 10", winter: "October 11 to May 14" }. */
export function seasonLabels(slug?: string | null, opts: { short?: boolean; sep?: string } = {}) {
  const sep = opts.sep ?? " to ";
  const start = summerStartFor(slug);
  const [m, d] = start.split("-").map(Number);
  const dayBefore = new Date(Date.UTC(2027, m - 1, d - 1));
  const winterEnd = `${String(dayBefore.getUTCMonth() + 1).padStart(2, "0")}-${String(dayBefore.getUTCDate()).padStart(2, "0")}`;
  return {
    summer: `${mdLabel(start, opts.short)}${sep}${mdLabel(SUMMER_END, opts.short)}`,
    winter: `${mdLabel("10-11", opts.short)}${sep}${mdLabel(winterEnd, opts.short)}`,
  };
}

/**
 * Summer for a YYYY-MM-DD date: June 1 to October 10 (Moraine Lake and the Icefield activities),
 * or from the tour's own earlier start when `slug` has one (SUMMER_START_BY_SLUG).
 */
export function inSummerSeason(date: string, slug?: string | null): boolean {
  const md = date.slice(5, 10);
  return md >= summerStartFor(slug) && md <= SUMMER_END;
}

// ---------------------------------------------------------------------------------------------
// Day tours (owner's doc, 2026-11-04; private days follow the shared ones, doc 2026-10-28).

const BANFF_YOHO_MIDDAY = "Lunch stop in Lake Louise Village (lunch not included), then Emerald Lake and the Natural Bridge in Yoho, the Lower Spiral Tunnels and Morant's Curve.";
const BANFF_YOHO_AFTERNOON = "Johnston Canyon, Lake Minnewanka and Two Jack Lake.";
const ICEFIELD_MORNING = "Bow Lake, Crowfoot Glacier, Peyto Lake and Waterfowl Lakes along the Icefields Parkway.";

const BANFF_YOHO_STOPS: ItineraryStop[] = [
  { name: "Lake Louise", text: "About 1 hour beside the famous lake below Victoria Glacier." },
  { name: "Moraine Lake", text: "About 1 hour in the Valley of the Ten Peaks. Transportation is arranged for you from June 1 to October 10.", summerOnly: true },
  { name: "Johnston Canyon", text: "About 1 hour on the canyon walkways toward the falls." },
  { name: "Emerald Lake", text: "About 30 minutes on the shore of Yoho's best-known lake." },
  { name: "Natural Bridge", text: "About 15 minutes where the Kicking Horse River cuts through the rock." },
  { name: "Lake Minnewanka", text: "About 20 minutes beside Banff's largest lake." },
  { name: "Two Jack Lake", text: "About 15 minutes for reflections of Mount Rundle." },
  { name: "Lower Spiral Tunnels Viewpoint", text: "About 15 minutes at the railway's famous loop tunnels." },
  { name: "Morant's Curve", text: "About 15 minutes at the classic Bow River railway view, with a drive along the Bow Valley Parkway." },
];

const ICEFIELD_STOPS: ItineraryStop[] = [
  { name: "Bow Lake", text: "A scenic lakeside stop surrounded by towering peaks and glacier-fed waters. Approximately 30 minutes." },
  { name: "Crowfoot Glacier", text: "A brief roadside viewpoint overlooking the historic glacier. Approximately 15 minutes." },
  { name: "Peyto Lake", text: "Enjoy the famous turquoise lake from its panoramic viewpoint. Approximately 30 minutes, including a short uphill walk." },
  { name: "Waterfowl Lakes", text: "A peaceful photography stop framed by the rugged peaks of the Icefields Parkway. Approximately 15 minutes." },
  { name: "Columbia Icefield Ice Explorer", text: "Ride a specially designed vehicle onto the Athabasca Glacier. Seasonal activity.", summerOnly: true },
  { name: "Columbia Icefield Skywalk", text: "Experience dramatic views over the Sunwapta Valley from a glass-floored walkway. Seasonal activity.", summerOnly: true },
];

/** Vista Chase calls the day before (owner, 2026-11-23, Columbia Icefield Adventure page). */
const VC_DAY_BEFORE_CALL = "Vista Chase contacts you the day before your tour to confirm your pickup time and location and to share your driver-guide's name and contact details.";

// Columbia Icefield Adventure (shared), owner's page changes of 2026-11-23: a summer and a winter
// itinerary (the page also explains the waterfall replacement route and Pursuit ticket refunds).
const ICEFIELD_SUMMER_STOPS: ItineraryStop[] = [
  ...ICEFIELD_STOPS.slice(0, 4),
  { name: "Columbia Icefield Ice Explorer", text: "Ride a specially designed vehicle onto the Athabasca Glacier. Included from May 15 to October 10; our team arranges your tickets and activity times.", summerOnly: true },
  { name: "Columbia Icefield Skywalk", text: "Dramatic views over the Sunwapta Valley from a glass-floored walkway. Included from May 15 to October 10. Allow about 2½ hours for both activities combined.", summerOnly: true },
  { name: "Lunch at the Columbia Icefield Centre", text: "A one-hour lunch break, separate from the activities. Buy lunch at the Centre or bring a packed lunch (lunch not included).", summerOnly: true },
];

const ICEFIELD_WINTER_STOPS: ItineraryStop[] = [
  ICEFIELD_STOPS[0],
  { ...ICEFIELD_STOPS[1], name: "Crowfoot Glacier Lookout" },
  { ...ICEFIELD_STOPS[2], text: "Enjoy the famous lake from its panoramic viewpoint. Approximately 30 minutes, including a short uphill walk that may be snowy or icy." },
  ICEFIELD_STOPS[3],
  {
    name: "Abraham Lake",
    text: "Normally about 30–45 minutes, or up to 90 minutes when lunch is taken here. When the lake is frozen and your guide judges conditions suitable, you may walk onto the ice to look for frozen bubbles; otherwise enjoy a shoreline walk and photographs. Bubbles and ice access are not guaranteed. Ice cleats are provided wherever required.",
  },
];

const PRIVATE_BANFF_YOHO_STOPS: ItineraryStop[] = [
  { name: "Lake Louise", text: "About 1 hour beside the famous lake below Victoria Glacier." },
  { name: "Moraine Lake", text: "About 1 hour in the Valley of the Ten Peaks. Moraine Lake transportation is included from June 1 to October 10.", summerOnly: true },
  { name: "Lunch in Lake Louise Village", text: "A planned break to purchase lunch or enjoy your own packed lunch. Food is not included." },
  { name: "Emerald Lake", text: "About 30 minutes on the shore of Yoho's best-known lake." },
  { name: "Natural Bridge", text: "About 15 minutes where the Kicking Horse River cuts through the rock." },
  { name: "Lower Spiral Tunnels Viewpoint", text: "About 15 minutes at the railway's famous loop tunnels.", summerOnly: true },
  { name: "Morant's Curve", text: "About 15 minutes at the classic Bow River railway view, with a drive along the Bow Valley Parkway." },
  { name: "Johnston Canyon", text: "About 1 hour on the canyon walkways toward the falls." },
  { name: "Lake Minnewanka", text: "About 20 minutes beside Banff's largest lake." },
  { name: "Two Jack Lake", text: "About 15 minutes for reflections of Mount Rundle." },
];

const PRIVATE_BANFF_YOHO_WINTER_STOPS: ItineraryStop[] = [
  { name: "Lake Louise", text: "About 1 hour beside the famous lake below Victoria Glacier." },
  { name: "Bow Lake", text: "A scenic lakeside stop surrounded by towering peaks and glacier-fed waters. Approximately 30 minutes." },
  { name: "Peyto Lake", text: "Enjoy the famous turquoise lake from its panoramic viewpoint. Approximately 30 minutes, including a short uphill walk." },
  { name: "Lunch in Lake Louise Village", text: "A planned break to purchase lunch or enjoy your own packed lunch. Food is not included." },
  { name: "Emerald Lake", text: "About 30 minutes on the shore of Yoho's best-known lake." },
  { name: "Natural Bridge", text: "About 15 minutes where the Kicking Horse River cuts through the rock." },
  { name: "Morant's Curve", text: "About 15 minutes at the classic Bow River railway view, with a drive along the Bow Valley Parkway." },
  { name: "Johnston Canyon", text: "About 1 hour on the canyon walkways toward the falls." },
  { name: "Lake Minnewanka", text: "About 20 minutes beside Banff's largest lake." },
  { name: "Two Jack Lake", text: "About 15 minutes for reflections of Mount Rundle." },
];

export const TOUR_ITINERARIES: Record<string, TourItinerary> = {
  "banff-highlights-tour": {
    title: "SHARED - BANFF & YOHO DISCOVERY",
    duration: "10–11 hours",
    // Owner (2026-11-21): show the 60-minute lunch stop in Lake Louise Village after the two lakes.
    stops: [
      ...BANFF_YOHO_STOPS.slice(0, 2),
      { name: "Lunch in Lake Louise Village", text: "A 60-minute lunch stop in Lake Louise Village (lunch not included)." },
      ...BANFF_YOHO_STOPS.slice(2),
    ],
    steps: [
      { time: "7:30 – 8:00 AM", text: `Pickup in Canmore from about 7:30 AM and in Banff from about 8:00 AM. ${GUIDE_CALL}` },
      { time: "Morning", text: "Lake Louise and Moraine Lake (Moraine Lake from June 1 to October 10)." },
      // Owner (2026-11-21): the shared tour's lunch stop in Lake Louise is 60 minutes.
      { time: "Midday", text: BANFF_YOHO_MIDDAY.replace("Lunch stop in Lake Louise Village", "60-minute lunch stop in Lake Louise Village") },
      { time: "Afternoon", text: BANFF_YOHO_AFTERNOON },
      { time: "5:30 – 6:00 PM", text: "Back in Banff around 5:30 PM and Canmore around 6:00 PM." },
    ],
    // "Important Information" from the owner's doc (2026-11-04, section E).
    seasonal: [
      "Seasonal itinerary: The route and accessible attractions vary by season. Moraine Lake is generally accessible during its operating season, subject to conditions.",
      "Mountain weather: Conditions can change quickly. Comfortable footwear and layered clothing are recommended.",
      "Itinerary adjustments: Stops may change because of road closures, weather, operational restrictions or other circumstances.",
      "Wildlife sightings are possible but can't be guaranteed.",
    ],
  },
  "shared-tours-icefields-jasper": {
    title: "SHARED - COLUMBIA ICEFIELD ADVENTURE",
    duration: "9–11 hours (up to 12 hours on the waterfall replacement itinerary)",
    stops: ICEFIELD_SUMMER_STOPS,
    steps: [
      { time: "7:30 – 8:00 AM", text: `Pickup in Canmore from about 7:30 AM and in Banff from about 8:00 AM. ${VC_DAY_BEFORE_CALL}` },
      { time: "Morning", text: ICEFIELD_MORNING },
      { time: "Midday", text: "Columbia Icefield: the Ice Explorer onto the Athabasca Glacier and the Skywalk (May 15 to October 10; about 2½ hours for both, at times our team arranges), plus a one-hour lunch break at the Columbia Icefield Centre (lunch not included)." },
      { time: "Afternoon", text: "Scenic drive back along the Icefields Parkway." },
      { time: "Evening", text: "Back in Banff and Canmore. Traffic, weather and road conditions can affect return times." },
    ],
    pickup: [
      "Complimentary pickup and drop-off are available at designated locations in Canmore and Banff.",
      `Pickup generally begins around 7:30 AM in Canmore and 8:00 AM in Banff. ${VC_DAY_BEFORE_CALL}`,
      "Please be ready at your confirmed pickup location a few minutes before the scheduled time.",
    ],
    // "Important Information" from the owner's doc (2026-11-04), with the 2026-11-23 page changes.
    seasonal: [
      "Activity disruption: If the Icefield activities can't operate, the tour visits Athabasca Falls and Sunwapta Falls instead (up to 12 hours; the tour does not visit Jasper town). Ice Explorer and Skywalk ticket refunds follow Pursuit's decision: any refund Pursuit gives Vista Chase is passed to you, and an attraction cancellation doesn't automatically qualify for a full-tour refund.",
      "Weather and road conditions: Stops, routes and their order may change due to weather, road closures or operational requirements.",
      "What to bring: Dress in layers and bring a warm jacket, comfortable walking shoes and water. Temperatures along the Icefields Parkway can be significantly colder than in Banff.",
      "Wildlife: Wildlife sightings are possible but cannot be guaranteed.",
    ],
    winter: {
      stops: ICEFIELD_WINTER_STOPS,
      steps: [
        { time: "7:30 – 8:00 AM", text: `Pickup in Canmore from about 7:30 AM and in Banff from about 8:00 AM. ${VC_DAY_BEFORE_CALL}` },
        { time: "Morning", text: "Bow Lake, Crowfoot Glacier Lookout, Peyto Lake and Waterfowl Lakes. On request, a quick morning stop in Lake Louise Village to buy food." },
        { time: "Midday", text: "Abraham Lake, normally about 30–45 minutes (up to 90 minutes when lunch is taken there). Bring a packed lunch; there is no scheduled restaurant stop." },
        { time: "Afternoon", text: "Scenic drive back to Banff and Canmore." },
        { time: "Evening", text: "Back in Banff and Canmore. Traffic, weather and road conditions can affect return times." },
      ],
      notes: [
        "Winter itinerary (October 11 to May 14): Abraham Lake replaces the Columbia Icefield Centre experience. The Ice Explorer and Skywalk are not part of the winter tour.",
        "Ice cleats are provided wherever required. Your guide decides whether conditions are suitable for walking onto the ice.",
      ],
    },
  },
  "banff-private-tour": {
    title: "PRIVATE - BANFF & YOHO DISCOVERY",
    duration: "Approximately 10–12 hours",
    stops: PRIVATE_BANFF_YOHO_STOPS,
    steps: [
      { time: "Morning", text: PRIVATE_BANFF_CANMORE_PICKUP },
      { time: "Morning", text: "Lake Louise and Moraine Lake (Moraine Lake during its operating season, June 1–October 10)." },
      { time: "Midday", text: "Lunch stop in Lake Louise Village (food not included), then Emerald Lake, Natural Bridge and Morant's Curve." },
      { time: "Afternoon", text: "Johnston Canyon, Lake Minnewanka and Two Jack Lake." },
      { time: "Evening", text: "Drop-off at your accommodation in Banff or Canmore. Allow approximately 10–12 hours for the tour." },
    ],
    pickup: [
      "Doorstep pickup and drop-off are available in Banff and Canmore only.",
      "Select a listed pickup location when booking, or enter your requested accommodation or address in the custom field. Custom requests must be within Banff or Canmore and are subject to confirmation.",
      "Your guide contacts you the evening before your tour, normally between 6 and 9 PM, to confirm the exact pickup time and arrangements.",
    ],
    seasonal: [
      "Summer price: CAD $1,750 per van, June 1–October 10.",
      "Winter price: CAD $1,240 per van, October 11–May 31.",
      "Prices cover your private group of up to 14 guests and include taxes and mandatory fees.",
      "We recommend 12–13 guests for extra comfort.",
      "Allow approximately 10–12 hours for the tour.",
      "Moraine Lake transportation is included during its operating season. Depending on arrangements, your group may remain in the same van or transfer to another van; transportation remains private.",
      "No separate Moraine Lake shuttle reservation is required.",
      "The guide manages on-the-day itinerary adjustments within the planned route and scheduled return time.",
      "Seasonal access, weather and road conditions may affect stops.",
      "Wildlife sightings cannot be guaranteed.",
    ],
    winter: {
      stops: PRIVATE_BANFF_YOHO_WINTER_STOPS,
      steps: [
        { time: "Morning", text: PRIVATE_BANFF_CANMORE_PICKUP },
        { time: "Morning", text: "Lake Louise, Bow Lake and Peyto Lake." },
        { time: "Midday", text: "Lunch break in Lake Louise Village (food not included), then Emerald Lake, Natural Bridge and Morant's Curve." },
        { time: "Afternoon", text: "Johnston Canyon, Lake Minnewanka and Two Jack Lake." },
        { time: "Evening", text: "Drop-off at your accommodation in Banff or Canmore. Allow approximately 10–12 hours for the tour." },
      ],
      notes: [
        "Winter itinerary (October 11–May 31): Bow Lake and Peyto Lake replace Moraine Lake and Lower Spiral Tunnels Viewpoint.",
        "All stops remain subject to weather, road access and operating conditions.",
      ],
    },
  },
  // Private Columbia Icefield Adventure, owner's page changes of 2026-11-24: Ice Explorer + Skywalk as
  // one combined optional experience (about 2½ hours, invoiced separately), a separate Icefield
  // Centre lunch break, and a winter itinerary with Abraham Lake. Page copy: lib/tourContent.ts.
  "icefields-jasper-private-tour": {
    title: "PRIVATE - COLUMBIA ICEFIELD ADVENTURE",
    duration: "Approximately 10–12 hours, pickup to drop-off",
    stops: [
      ...ICEFIELD_STOPS.slice(0, 4),
      {
        name: "Ice Explorer + Skywalk — optional combined experience",
        text: "Ride the Ice Explorer onto the Athabasca Glacier and walk the glass-floored Columbia Icefield Skywalk. Offered together only, June 1 to October 10, at extra cost: our team arranges tickets and sends a separate invoice. Allow approximately 2½ hours combined; the day's sightseeing is planned around your reserved activity times.",
        summerOnly: true,
      },
      {
        name: "Lunch at the Columbia Icefield Centre",
        text: "A lunch break at the Centre, additional to the approximately 2½-hour attraction time. Buy lunch there or bring your own (lunch not included).",
        summerOnly: true,
      },
    ],
    steps: [
      { time: "Morning", text: `${PRIVATE_PICKUP} ${GUIDE_CALL}` },
      { time: "Morning", text: ICEFIELD_MORNING },
      { time: "Midday", text: "Columbia Icefield: the optional Ice Explorer + Skywalk combined experience (about 2½ hours, if booked) and a lunch break at the Columbia Icefield Centre (lunch not included)." },
      { time: "Afternoon", text: "Scenic drive back along the Icefields Parkway." },
      { time: "Evening", text: "Drop-off at your accommodation in Banff, Canmore or Lake Louise. Traffic, weather and road conditions can affect return times." },
    ],
    seasonal: [
      "Price per private van, up to 14 guests (12–13 recommended for comfort): CAD $1,750 from June 1 to October 10; CAD $1,240 from October 11 to May 31, including taxes and mandatory fees.",
      "Two seasonal itineraries: From June 1 to October 10 the tour travels to the Columbia Icefield. From October 11 to May 31 it visits Abraham Lake instead of the Columbia Icefield experience, and Ice Explorer and Skywalk are unavailable.",
      "Ice Explorer + Skywalk: An optional combined experience (June 1 to October 10), approximately 2½ hours. Request it when booking with the number of participating guests; our team arranges tickets and sends a separate invoice. Tickets are not included in the private tour payment.",
      "Flexible sightseeing: Discuss stops and pacing with your guide. Reserved Ice Explorer and Skywalk times must be respected, so longer visits or an optional walk may mean other stops are shortened or skipped.",
      "If the glacier experience is cancelled: If the tour still runs, the replacement itinerary visits Athabasca Falls and Sunwapta Falls. Attraction refunds follow the operator's policy. If Vista Chase cancels the entire tour, you receive a full refund.",
      "Wildlife sightings are possible but can't be guaranteed.",
    ],
    winter: {
      stops: [
        ...ICEFIELD_WINTER_STOPS.slice(0, 4),
        {
          name: "Abraham Lake",
          text: "Lunch is planned here: bring a packed lunch, or ask for a morning stop in Lake Louise Village to buy food. When the lake is frozen and your guide judges conditions suitable, you may walk onto the ice to look for frozen bubbles; otherwise enjoy a shoreline walk and photographs. Lake access and bubble visibility depend on conditions.",
        },
      ],
      steps: [
        { time: "Morning", text: `${PRIVATE_PICKUP} ${GUIDE_CALL}` },
        { time: "Morning", text: "Optional food stop in Lake Louise Village (on request), then Bow Lake, Crowfoot Glacier Lookout, Peyto Lake and Waterfowl Lakes along the Icefields Parkway." },
        { time: "Midday", text: "Abraham Lake, with lunch (packed or bought in Lake Louise Village)." },
        { time: "Evening", text: "Drop-off at your accommodation in Banff, Canmore or Lake Louise. Traffic, weather and road conditions can affect return times." },
      ],
      notes: [
        "Winter itinerary (October 11 to May 31): Abraham Lake replaces the Columbia Icefield experience; Ice Explorer and Skywalk are unavailable.",
        "Lunch: Bring a packed lunch or request a morning stop in Lake Louise Village to buy food. Lunch is planned at Abraham Lake.",
        "Lake access and frozen-bubble visibility depend on ice, snow and weather conditions and your guide's assessment.",
      ],
    },
  },
};

// ---------------------------------------------------------------------------------------------
// Private multi-day journeys: each day has its own itinerary (owner's specification, pages 36–40
// and 41–45). Booked as one private day tour per day (backend package-booking.ts PACKAGES), so the
// booking PDF takes the day's itinerary from here, not from the day tour's.

export interface PackageStop {
  name: string;
  desc: string;
  isOptional?: boolean;
}

export interface PackageDay {
  dayNumber: number;
  title: string;
  /** Tab text instead of "Day N" (Four-Day, owner 2026-11-24: tour names, not a fixed day order). */
  tabLabel?: string;
  /** Line above the title instead of "Day N of M". */
  eyebrow?: string;
  stops: PackageStop[];
  closing: string;
}

export const PACKAGE_ITINERARIES: Record<"three-day-rockies-discovery" | "four-day-rockies-and-jasper", PackageDay[]> = {
  "three-day-rockies-discovery": [
    // Owner, 2026-11-24: three private tours named by tour, not Day 1–3, on three different dates in
    // any order. dayNumber is the tour's place in the booking (package-booking.ts), not a date order.
    {
      dayNumber: 1,
      title: "Banff Lakes & Viewpoints",
      tabLabel: "Banff",
      eyebrow: "Private tour · Banff · about 10 hours",
      stops: [
        { name: "Bow Falls", desc: "See the Bow River tumble over a broad cascade, framed by forest and mountain scenery." },
        { name: "Surprise Corner", desc: "Enjoy a classic viewpoint overlooking the Fairmont Banff Springs hotel above the Bow River." },
        { name: "Hoodoos Trail Viewpoint", desc: "Discover distinctive rock formations and views across the Bow Valley. Enjoy a short walk suited to your group’s interests and ability." },
        { name: "Lake Minnewanka", desc: "Take in the wide waters and mountain backdrop of one of Banff’s best-known lakes." },
        { name: "Lake Minnewanka Cruise — Optional Add-On", desc: "Join a sightseeing cruise on Banff’s largest lake. Tickets cost extra, depend on operation and availability, and are arranged by our team and invoiced separately.", isOptional: true },
        { name: "Two Jack Lake", desc: "Pause beside a peaceful lake with beautiful reflections and views toward Mount Rundle." },
        { name: "Cascade Ponds", desc: "Enjoy a gentle scenic stop among ponds, footbridges and surrounding peaks." },
        { name: "Johnston Canyon", desc: "Follow the canyon’s paths and elevated walkways toward the Lower Falls, conditions permitting. Walking can be adjusted to your group’s comfort." },
        { name: "Banff Gondola — Optional Add-On", desc: "Choose a gondola ride up Sulphur Mountain for panoramic views over Banff and its surrounding ranges. Tickets cost extra and are invoiced separately.", isOptional: true },
        { name: "Lunch in Banff Town", desc: "Enjoy a lunch break with a choice of cafés and restaurants. Meals are purchased separately." },
      ],
      closing: "Return to your accommodation in Banff or Canmore. Usually around 10 hours; allow up to 12 hours for traffic, conditions and delays.",
    },
    {
      dayNumber: 2,
      title: "Lake Louise, Moraine Lake & Yoho",
      tabLabel: "Lake Louise & Yoho",
      eyebrow: "Private tour · Lake Louise & Yoho · about 10 hours",
      stops: [
        { name: "Moraine Lake — Seasonal Access", desc: "Discover the vivid waters and dramatic peaks of the Valley of the Ten Peaks. Transportation is arranged by Vista Chase and stays private to your group: you may remain in your tour van or transfer to another van, and no separate shuttle booking is required." },
        { name: "Lake Louise", desc: "Spend time beside the famous lake, framed by mountain slopes and the distant Victoria Glacier." },
        { name: "Emerald Lake", desc: "Explore the shoreline of this beautiful Yoho lake, surrounded by forest and towering mountains." },
        { name: "Natural Bridge", desc: "See the Kicking Horse River rush through a striking rock formation shaped by moving water." },
        { name: "Takakkaw Falls — Seasonal Access", desc: "Travel into Yoho Valley to admire a dramatic waterfall descending from high above the valley floor." },
        { name: "Spiral Tunnels Viewpoint — When Accessible", desc: "Learn how railway engineers tackled the steep mountain terrain. A passing train may offer a chance to see the tunnels in action, although train sightings are not guaranteed." },
        { name: "Morant’s Curve", desc: "Stop at the famous viewpoint above the Bow River, where the railway curves beneath the peaks. Train sightings depend on railway movements." },
        { name: "Bow Valley Parkway — Scenic Drive", desc: "Enjoy forest, mountain and valley scenery along this quieter route, where road access permits." },
        { name: "Lunch in Lake Louise Village", desc: "Stop in the village to purchase lunch before continuing your sightseeing." },
      ],
      closing: "Return to your accommodation in Banff or Canmore. Usually around 10 hours; allow up to 12 hours for traffic, conditions and delays.",
    },
    {
      dayNumber: 3,
      title: "Icefields Parkway & Columbia Icefield",
      tabLabel: "Icefields Parkway",
      eyebrow: "Private tour · Icefields Parkway · about 10 hours",
      stops: [
        { name: "Bow Lake", desc: "Pause beside a glacier-fed lake surrounded by dramatic peaks and alpine scenery." },
        { name: "Peyto Lake", desc: "Take a short uphill walk to the viewpoint overlooking Peyto Lake and its distinctive outline." },
        { name: "Crowfoot Glacier Lookout", desc: "View the glacier from a roadside lookout and hear how the landscape has changed over time." },
        { name: "Waterfowl Lakes", desc: "Enjoy a scenic photo stop overlooking mountain-framed waters along the parkway." },
        { name: "Big Bend — Scenery Along the Drive", desc: "Watch for the parkway’s sweeping curve and the valley views below as you drive. This is scenery along the route, not a scheduled stop." },
        { name: "Athabasca Glacier & Columbia Icefield Area", desc: "Discover the scale of the glacier landscape and learn about the icefield that shapes this region. Travelling onto the glacier requires the optional Ice Explorer + Skywalk experience." },
        { name: "Ice Explorer + Skywalk — Optional Combined Experience", desc: "Board a specialised glacier vehicle onto the Athabasca Glacier, then walk the glass-floored Skywalk above the Sunwapta Valley. One combined experience: the two can’t be chosen separately. Tickets cost extra and are invoiced separately. If the glacier experience can’t operate, the replacement itinerary visits Athabasca Falls and Sunwapta Falls, conditions permitting.", isOptional: true },
        { name: "Lunch at the Columbia Icefield Centre", desc: "Purchase lunch at the centre during your visit." },
      ],
      closing: "Return to your accommodation in Banff or Canmore. This tour does not visit Jasper town. Usually around 10 hours; allow up to 12 hours for traffic, conditions and delays.",
    },
  ],
  "four-day-rockies-and-jasper": [
    // Owner, 2026-11-24: four private tours named by tour, not Day 1–4. Banff and Lake Louise/Yoho on
    // any free dates; Icefields Parkway to Jasper and Jasper Highlights & Return on consecutive dates.
    // dayNumber is the tour's place in the booking (package-booking.ts), not a date order.
    {
      dayNumber: 1,
      title: "Banff Lakes & Viewpoints",
      tabLabel: "Banff",
      eyebrow: "Private tour · Banff",
      stops: [
        { name: "Bow Falls", desc: "Enjoy views of the Bow River cascading through a scenic setting close to Banff town." },
        { name: "Surprise Corner", desc: "Photograph the Fairmont Banff Springs hotel from a viewpoint above the river." },
        { name: "Hoodoos Trail Viewpoint", desc: "Discover unusual rock formations and broad views across the Bow Valley." },
        { name: "Lake Minnewanka", desc: "Spend time beside an expansive lake surrounded by rugged mountain scenery." },
        { name: "Lake Minnewanka Cruise — Optional Add-On", desc: "Join a sightseeing cruise on Banff’s largest lake. Tickets cost extra, depend on operation and availability, and are arranged by our team and invoiced separately.", isOptional: true },
        { name: "Two Jack Lake", desc: "Enjoy a peaceful lakeside stop and opportunities to photograph the surrounding peaks." },
        { name: "Cascade Ponds", desc: "Pause among calm ponds and footbridges beneath Cascade Mountain." },
        { name: "Johnston Canyon", desc: "Explore canyon paths and walkways toward the Lower Falls, with the walk adapted to conditions and your group’s ability." },
        { name: "Banff Gondola — Optional Add-On", desc: "Ride to Sulphur Mountain’s summit area for sweeping views across Banff and the surrounding ranges. Tickets cost extra and are invoiced separately.", isOptional: true },
        { name: "Lunch in Banff Town", desc: "Choose from local cafés and restaurants. Lunch is purchased separately." },
      ],
      closing: "Return to your accommodation in Banff or Canmore.",
    },
    {
      dayNumber: 2,
      title: "Lake Louise, Moraine Lake & Yoho",
      tabLabel: "Lake Louise & Yoho",
      eyebrow: "Private tour · Lake Louise & Yoho",
      stops: [
        { name: "Moraine Lake — Seasonal Access", desc: "Visit the lake beneath the Valley of the Ten Peaks, with access transportation arranged by Vista Chase." },
        { name: "Lake Louise", desc: "Enjoy the lakeshore and its memorable mountain-and-glacier backdrop." },
        { name: "Emerald Lake", desc: "Discover one of Yoho’s signature landscapes, with time for lakeside views and photographs." },
        { name: "Natural Bridge", desc: "Watch the Kicking Horse River surge through sculpted rock channels." },
        { name: "Takakkaw Falls — Seasonal Access", desc: "Admire a towering waterfall in Yoho Valley, subject to road access and conditions." },
        { name: "Spiral Tunnels Viewpoint — When Accessible", desc: "Hear the story of this mountain railway engineering achievement. Train sightings depend on railway movements." },
        { name: "Morant’s Curve", desc: "Stop at the famous viewpoint above the Bow River, where the railway curves beneath the peaks. Train sightings depend on railway movements." },
        { name: "Bow Valley Parkway — Scenic Drive", desc: "Travel through forested mountain scenery where the route is open and practical for the day." },
        { name: "Lunch in Lake Louise Village", desc: "Stop to purchase lunch during the day’s exploration." },
      ],
      closing: "Return to your accommodation in Banff or Canmore.",
    },
    {
      dayNumber: 3,
      title: "Icefields Parkway to Jasper",
      tabLabel: "Icefields to Jasper",
      eyebrow: "Private tour · about 10 hours",
      stops: [
        { name: "Bow Lake", desc: "Begin your parkway sightseeing beside a glacier-fed lake framed by mountain peaks." },
        { name: "Peyto Lake", desc: "Walk to the viewpoint for a striking view of the lake and surrounding valley." },
        { name: "Crowfoot Glacier Lookout", desc: "Stop for glacier views and an introduction to the changing mountain landscape." },
        { name: "Waterfowl Lakes", desc: "Enjoy a scenic pause beside the parkway’s mountain-framed lakes." },
        { name: "Big Bend — Scenery Along the Drive", desc: "Watch for the parkway’s sweeping curve and the valley views below as you drive. This is scenery along the route, not a scheduled stop." },
        { name: "Athabasca Glacier & Columbia Icefield Area", desc: "Discover one of the journey’s most impressive glacier landscapes. Glacier travel is available through the optional Ice Explorer + Skywalk experience." },
        { name: "Ice Explorer + Skywalk — Optional Combined Experience", desc: "Board a specialised glacier vehicle onto the Athabasca Glacier, then walk the glass-floored Skywalk above the Sunwapta Valley. One combined experience: the two can’t be chosen separately. Tickets cost extra and are invoiced separately.", isOptional: true },
        { name: "Lunch at the Columbia Icefield Centre", desc: "Purchase lunch before continuing north." },
        { name: "Continue to Jasper", desc: "Travel onward through Jasper National Park and finish at your booked accommodation in Jasper town." },
      ],
      closing: "Allow about 10 hours. Overnight in Jasper after your Icefields-to-Jasper tour: guests book and pay for this night themselves. Jasper Highlights & Return runs the next day.",
    },
    {
      dayNumber: 4,
      title: "Jasper Highlights & Return",
      tabLabel: "Jasper & Return",
      eyebrow: "Private tour · about 10–12 hours",
      stops: [
        { name: "Pickup in Jasper", desc: "Your driver-guide collects you from your Jasper accommodation, the morning after your Icefields-to-Jasper tour." },
        { name: "Medicine Lake", desc: "Pause beside a lake known for its changing water levels and mountain setting." },
        { name: "Maligne Lake", desc: "Discover the lakeshore and surrounding peaks, with time to appreciate one of Jasper’s signature landscapes." },
        {
          name: "Maligne Lake Cruise to Spirit Island — Optional Add-On",
          desc: "Choose a scenic cruise with views of Spirit Island and the surrounding mountains. Tickets cost extra, are invoiced separately and depend on seasonal operation and availability. Spirit Island is part of the cruise, not the standard lakeshore stop.",
          isOptional: true,
        },
        { name: "Maligne Canyon — Only If Reopened", desc: "If officially reopened and suitable for your departure, explore the canyon’s dramatic limestone scenery. While closed, it is excluded and your guide will adjust the day’s sightseeing." },
        { name: "Lunch in Jasper Town", desc: "Enjoy a break to purchase lunch before travelling south." },
        { name: "Athabasca Falls", desc: "See the powerful Athabasca River rush through a narrow rocky gorge, with viewing paths and photo opportunities." },
        { name: "Sunwapta Falls", desc: "Pause at a striking waterfall surrounded by forest and mountain scenery." },
        { name: "Return Along the Icefields Parkway", desc: "Continue south to your final destination: Banff, Canmore or Lake Louise, included." },
      ],
      closing:
        "Allow about 10–12 hours for Jasper sightseeing and the return to Banff or Canmore. Traffic, conditions and reserved activities may affect timing. This timing does not include Calgary: a Calgary or Calgary Airport drop-off costs extra and must be arranged separately in advance.",
    },
  ],
};
