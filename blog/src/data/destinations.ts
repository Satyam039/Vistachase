import type { DestinationHub, DestinationSlug } from "@/lib/types";

export const DESTINATIONS: DestinationHub[] = [
  {
    slug: "banff",
    name: "Banff",
    region: "Banff National Park, Alberta",
    tagline: "Mountain town hub, hot springs, and Bow Valley trailheads",
    overview:
      "Set inside Canada's oldest national park, the Town of Banff pairs walkable dining along Banff Avenue with immediate access to Sulphur Mountain, Vermilion Lakes, Bow Falls, and Roam Public Transit routes.",
    bestSeason: "June–September for alpine trails; December–March for ski & winter scenery",
    accessNote:
      "A Parks Canada Discovery Pass or daily park pass is required to stop or stay inside the park. Downtown parking is tight from June through October; park at the Banff Train Station intercept lot and walk or ride Roam.",
    coverImage: "/images/vermilion-lakes-rundle.webp",
    coverAlt: "Mount Rundle reflected across Vermilion Lakes near Banff town",
    seasonalAlert: {
      title: "Park Pass & Intercept Parking",
      summary:
        "Confirm seasonal Roam Transit routes, Bow Valley Parkway cycling closures, and current Parks Canada pass fees before arrival.",
      officialLabel: "Parks Canada — Banff",
      officialUrl: "https://parks.canada.ca/pn-np/ab/banff",
    },
    highlights: [
      "Vermilion Lakes sunrise boardwalks and Mount Rundle views",
      "Banff Upper Hot Springs and Sulphur Mountain boardwalk",
      "Cave and Basin National Historic Site",
      "Walkable dining, bakeries, and Whyte Museum of the Canadian Rockies",
    ],
  },
  {
    slug: "lake-louise",
    name: "Lake Louise",
    region: "Banff National Park, Alberta",
    tagline: "Turquoise glacial basin, historic teahouses, and alpine ridge hikes",
    overview:
      "Forty minutes west of Banff town along the Trans-Canada Highway, Lake Louise combines classic shoreline views of the Victoria Glacier with strenuous climbs to Lake Agnes, the Plain of Six Glaciers, and the Big Beehive.",
    bestSeason: "Late June–September for ice-free turquoise water; January–March for lake skating",
    accessNote:
      "Paid seasonal parking at the lakeshore fills early in summer. Parks Canada shuttles from the Lake Louise Ski Resort Park & Ride and Roam Route 8X from Banff remain the most reliable car-free options.",
    coverImage: "/images/lake-louise-big-beehive.webp",
    coverAlt: "Elevated turquoise panorama of Lake Louise from Big Beehive",
    seasonalAlert: {
      title: "Seasonal Shuttle Reservations",
      summary:
        "Parks Canada opens advance shuttle reservations in spring with a rolling 48-hour release window prior to departure.",
      officialLabel: "Parks Canada Shuttle Info",
      officialUrl: "https://parks.canada.ca/pn-np/ab/banff/visit/parkbus/louise",
    },
    highlights: [
      "Plain of Six Glaciers & Lake Agnes seasonal teahouse trails",
      "Big Beehive and Fairview Lookout ridge panoramas",
      "Lake Louise Summer Gondola wildlife viewing",
      "Winter ice skating and cross-country skiing on the frozen basin",
    ],
  },
  {
    slug: "moraine-lake",
    name: "Moraine Lake",
    region: "Valley of the Ten Peaks, Alberta",
    tagline: "Glacial-fed peaks, golden larches, and strict transit-only access",
    overview:
      "Tucked high in the Valley of the Ten Peaks, Moraine Lake is open only during the snow-free season (typically June to mid-October). Its cobalt-blue water and larch-lined ridge trails rank among the most sought-after stops in the Rockies.",
    bestSeason: "Late June–early October (road closed to all vehicles in winter)",
    accessNote:
      "Private vehicles are prohibited on Moraine Lake Road year-round. Access is limited to Parks Canada shuttles, Roam Transit (seasonal express), commercial tour operators, cyclists, and guests with verified Moraine Lake Lodge reservations.",
    coverImage: "/images/moraine-lake-ten-peaks.webp",
    coverAlt: "Moraine Lake framed by the jagged Valley of the Ten Peaks",
    seasonalAlert: {
      title: "No Private Vehicle Access",
      summary:
        "Private cars are turned back at the Moraine Lake Road junction. Book shuttle seats or licensed commercial transport well ahead of travel.",
      officialLabel: "Moraine Lake Access Rules",
      officialUrl: "https://parks.canada.ca/pn-np/ab/banff/visit/parkbus/louise",
    },
    highlights: [
      "Rockpile Trail classic Valley of the Ten Peaks overlook",
      "Consolation Lakes valley walk",
      "Larch Valley & Sentinel Pass autumn golden larch hike",
      "Shoreline canoe rentals in calm afternoon conditions",
    ],
  },
  {
    slug: "canmore",
    name: "Canmore",
    region: "Bow Valley & Kananaskis Gateway, Alberta",
    tagline: "Trail-town pace, local breweries, and Three Sisters vistas",
    overview:
      "Just outside Banff National Park's east gate, Canmore offers larger condo-style stays, independent coffee roasters, craft breweries, and direct trail access into Kananaskis Country and the Bow Valley.",
    bestSeason: "Year-round base; dry lower-elevation trails open earlier in spring",
    accessNote:
      "While you do not need a Parks Canada pass in Canmore town, stopping in Kananaskis Country requires a valid Alberta Kananaskis Conservation Pass.",
    coverImage: "/images/canmore-three-sisters.webp",
    coverAlt: "The Three Sisters peaks rising above Canmore in the Bow Valley",
    seasonalAlert: {
      title: "Kananaskis Conservation Pass",
      summary:
        "Check provincial pass requirements before parking at Grassi Lakes, Quarry Lake, or Peter Lougheed trailheads.",
      officialLabel: "Alberta Kananaskis Pass",
      officialUrl: "https://www.alberta.ca/kananaskis-conservation-pass",
    },
    highlights: [
      "Policeman's Creek boardwalk and Engine Bridge loop",
      "Grassi Lakes and Ha Ling Peak above the Bow Valley",
      "Canmore Nordic Centre trails (summer mountain biking & winter Nordic)",
      "Main Street (8th Street) independent dining and craft breweries",
    ],
  },
  {
    slug: "jasper",
    name: "Jasper",
    region: "Jasper National Park, Alberta",
    tagline: "Dark-sky preserve, Maligne Valley, and the Icefields Parkway terminus",
    overview:
      "Connected to Banff by the 232-kilometre Icefields Parkway, Jasper National Park trades resort polish for vast glacial valleys, wildlife corridors, dark-sky stargazing, and quieter alpine lakes.",
    bestSeason: "June–October for Parkway driving & Maligne Lake; October Dark Sky Festival",
    accessNote:
      "Check 511 Alberta and Parks Canada trail/facility status before travelling the Icefields Parkway, especially during winter storms or post-wildfire recovery updates.",
    coverImage: "/images/jasper-night-sky.webp",
    coverAlt: "Milky Way arching over mountain peaks in Jasper Dark Sky Preserve",
    seasonalAlert: {
      title: "Parkway Road & Recovery Updates",
      summary:
        "Review Parks Canada Jasper advisories for active trailheads, campgrounds, and 511 Alberta winter tire rules along Highway 93N.",
      officialLabel: "Parks Canada — Jasper",
      officialUrl: "https://parks.canada.ca/pn-np/ab/jasper",
    },
    highlights: [
      "Maligne Lake & Spirit Island boat tours",
      "Athabasca Falls and Sunwapta Falls canyon viewpoints",
      "Columbia Icefield & Athabasca Glacier along Highway 93N",
      "Designated Dark Sky Preserve stargazing spots",
    ],
  },
  {
    slug: "yoho",
    name: "Yoho",
    region: "Yoho National Park, British Columbia",
    tagline: "Emerald Lake, Takakkaw Falls, and Continental Divide passes",
    overview:
      "Immediately west of Lake Louise across the Alberta–British Columbia border, Yoho packs dramatic waterfalls, emerald glacial lakes, and Burgess Shale fossil ridges into a compact half-day or full-day excursion.",
    bestSeason: "Mid-June–early October (Yoho Valley Road to Takakkaw Falls closes seasonally)",
    accessNote:
      "Note the 1-hour time-zone shift when crossing between Alberta (Mountain Time) and Golden, BC if continuing west, though Yoho parks facilities largely operate on Mountain Time.",
    coverImage: "/images/emerald-lake-yoho.webp",
    coverAlt: "Emerald Lake and surrounding peaks in Yoho National Park",
    seasonalAlert: {
      title: "Yoho Valley Road Switchbacks",
      summary:
        "Yoho Valley Road to Takakkaw Falls closes in winter and restricts vehicles longer than 7 metres on tight switchbacks.",
      officialLabel: "Parks Canada — Yoho",
      officialUrl: "https://parks.canada.ca/pn-np/bc/yoho",
    },
    highlights: [
      "Emerald Lake shoreline loop and canoe dock",
      "Takakkaw Falls — one of Canada's highest waterfalls",
      "Natural Bridge over the Kicking Horse River",
      "Wapta Falls forest trail",
    ],
  },
];

export function getDestination(slug: string): DestinationHub | undefined {
  return DESTINATIONS.find((d) => d.slug === slug);
}
