import type { Article, CategorySlug, DestinationSlug, Season } from "@/lib/types";

export const ARTICLES: Article[] = [
  {
    slug: "moraine-lake-access-rules-and-shuttle-guide",
    title: "Moraine Lake Access Rules: Shuttles, Transit & Morning Logistics",
    kicker: "Park Logistics",
    excerpt:
      "Private vehicles remain banned on Moraine Lake Road year-round. Here is how Parks Canada shuttles, Roam Transit, cycling, and licensed tours actually work.",
    category: "guides",
    destination: "moraine-lake",
    season: "summer",
    tags: ["moraine-lake", "shuttles", "parking", "parks-canada"],
    coverImage: "/images/moraine-lake-reflection.webp",
    coverAlt: "Still morning reflection of the Ten Peaks on Moraine Lake",
    publishedAt: "2026-06-14",
    updatedAt: "2026-11-28",
    readTimeMinutes: 7,
    featured: true,
    leadStory: true,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Lake Louise & Moraine Lake Shuttles",
        url: "https://parks.canada.ca/pn-np/ab/banff/visit/parkbus/louise",
      },
      {
        label: "Roam Public Transit — Route 8X & Seasonal Express",
        url: "https://roamtransit.com/",
      },
    ],
    offerIds: ["vistachase-moraine-sunrise"],
    sections: [
      {
        id: "why-private-cars-are-restricted",
        heading: "Why private cars are barred from Moraine Lake Road",
        paragraphs: [
          "Parks Canada closed Moraine Lake Road to private vehicles year-round in 2023 after years of pre-dawn traffic gridlock along the 14-kilometre mountain spur. Only Parks Canada shuttles, Roam Public Transit, registered commercial operators, cyclists, and guests holding verified Moraine Lake Lodge reservations may drive past the junction.",
          "The seasonal window runs roughly from June 1 through mid-October, depending on snowpack and avalanche risk along the Temple slope. Outside that window, the road is gated and trackset for cross-country skiers.",
        ],
        tip: "Never drive up Lake Louise Drive expecting overflow parking for Moraine Lake. There is no public drop-off or waiting area at the Moraine Lake junction.",
      },
      {
        id: "comparing-your-four-access-options",
        heading: "Comparing the four legal ways in",
        paragraphs: [
          "Choosing between public transit and a commercial operator comes down to timing flexibility, where you are sleeping, and whether catching dawn light at the Rockpile matters to your itinerary.",
        ],
        bullets: [
          "Parks Canada Park & Ride Shuttle: Boards at the Lake Louise Ski Resort lot off Highway 1; advance reservations open in spring, with remaining seats released 48 hours before departure.",
          "Roam Transit (Banff to Lake Louise / Moraine): Convenient if you are staying car-free in Banff town and prefer leaving downtown without moving your car.",
          "E-bike or road bike: Legal once the road is clear of snow and before mid-October, though early mornings are near freezing even in July and wildlife awareness is mandatory.",
          "Licensed small-group or dawn commercial tours: Useful when Parks Canada dawn slots sell out or when you want direct hotel pickup in Banff or Canmore.",
        ],
        image: {
          src: "/images/moraine-lake-ten-peaks.webp",
          alt: "Turquoise glacial water below the Ten Peaks at Moraine Lake",
          caption: "Early-morning calm at the Rockpile overlook before afternoon valley winds arrive.",
        },
      },
      {
        id: "on-the-ground-timing",
        heading: "Timing your visit once you arrive",
        paragraphs: [
          "If your priority is the classic Valley of the Ten Peaks view, allow 30 to 45 minutes on the short Rockpile Trail plus extra time to walk the flat lakeshore path. Pair Moraine Lake with Lake Louise using the Parks Canada Lake Connector bus included with valid Park & Ride tickets.",
        ],
      },
    ],
  },
  {
    slug: "five-day-banff-yoho-and-jasper-itinerary",
    title: "5-Day Canadian Rockies Itinerary: Banff, Yoho & Jasper Without Backtracking",
    kicker: "Itinerary",
    excerpt:
      "A geographic five-day loop linking Banff town, Lake Louise, Yoho's Emerald Lake, and the Icefields Parkway corridor without wasted highway miles.",
    category: "guides",
    destination: "banff",
    season: "summer",
    tags: ["itinerary", "banff", "yoho", "jasper", "icefields-parkway"],
    coverImage: "/images/bow-lake-autumn.webp",
    coverAlt: "Calm Bow Lake reflecting peaks along the Icefields Parkway",
    publishedAt: "2026-09-17",
    updatedAt: "2026-11-22",
    readTimeMinutes: 9,
    featured: true,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Banff National Park",
        url: "https://parks.canada.ca/pn-np/ab/banff",
      },
      {
        label: "Parks Canada — Icefields Parkway",
        url: "https://parks.canada.ca/pn-np/ab/jasper/activ/itineraires-itineraries/promenade-parkway",
      },
    ],
    offerIds: ["banff-elite-private-charter"],
    sections: [
      {
        id: "how-the-corridor-flows",
        heading: "How the Bow Valley and Parkway corridor flows",
        paragraphs: [
          "Most first-time itineraries burn hours driving back and forth between Banff, Lake Louise, and Calgary. Grouping stops geographically—Bow Valley first, Lake Louise and Yoho second, then north along Highway 93N—keeps driving effortless and leaves mornings open for trailheads.",
        ],
      },
      {
        id: "day-1-and-2-banff-and-bow-valley",
        heading: "Days 1–2: Banff town, Sulphur Mountain & Johnston Canyon",
        paragraphs: [
          "Use Day 1 to orient yourself in the Town of Banff: sunrise at Vermilion Lakes, an early ride up Sulphur Mountain or hike up the switchbacks, and an afternoon walk along Bow Falls and Surprise Corner.",
          "On Day 2, take the scenic Bow Valley Parkway (Highway 1A) early to Johnston Canyon's Lower and Upper Falls before continuing west toward Castle Mountain.",
        ],
        image: {
          src: "/images/vermilion-lakes-rundle.webp",
          alt: "Mount Rundle rising behind Vermilion Lakes at first light",
          caption: "Vermilion Lakes sits ten minutes from downtown Banff and rewards calm sunrise visits.",
        },
      },
      {
        id: "day-3-lake-louise-and-yoho",
        heading: "Day 3: Lake Louise shoreline & Yoho National Park",
        paragraphs: [
          "Dedicate Day 3 to either the Plain of Six Glaciers or Lake Agnes hike at Lake Louise, then cross the Continental Divide into Yoho National Park for Emerald Lake, Natural Bridge, and—between mid-June and October—Takakkaw Falls.",
        ],
      },
      {
        id: "days-4-and-5-icefields-parkway",
        heading: "Days 4–5: Icefields Parkway north to Peyto Lake & Jasper",
        paragraphs: [
          "Drive Highway 93N slowly. Prioritise Bow Lake, the short paved climb to Peyto Lake's Bow Summit viewpoint, Mistaya Canyon, and the Columbia Icefield before overnighting in Jasper or looping south on your final afternoon.",
        ],
        tip: "Fill your fuel tank in Banff, Lake Louise, or Jasper. Service along the Parkway at Saskatchewan River Crossing is seasonal and limited.",
      },
    ],
  },
  {
    slug: "canmore-vs-banff-where-to-stay",
    title: "Canmore vs. Banff: Where Should You Base Your Rockies Trip?",
    kicker: "Where to Stay",
    excerpt:
      "Twenty minutes apart on the Trans-Canada Highway, Banff and Canmore feel strikingly different. Here is an honest look at walkability, space, parking, and access.",
    category: "stay",
    destination: "canmore",
    season: "all-season",
    tags: ["canmore", "banff", "hotels", "base-town"],
    coverImage: "/images/canmore-three-sisters.webp",
    coverAlt: "The Three Sisters peaks rising behind Canmore",
    publishedAt: "2026-08-24",
    updatedAt: "2026-11-30",
    readTimeMinutes: 6,
    featured: true,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Explore Canmore Kananaskis",
        url: "https://www.explorecanmore.ca/",
      },
      {
        label: "Town of Banff — Visitor Parking & Transit",
        url: "https://banff.ca/parking",
      },
    ],
    sections: [
      {
        id: "the-short-answer",
        heading: "The short answer: car-free convenience vs. breathing room",
        paragraphs: [
          "Stay in Banff town if you are travelling without a car, want immediate Roam Transit connections to Lake Louise and Sulphur Mountain, or want historic resort architecture inside the national park boundary.",
          "Stay in Canmore if you want full-kitchen condo suites, easier parking, independent cafés and craft breweries, and fast access to Kananaskis Country trails.",
        ],
      },
      {
        id: "commute-and-park-pass-differences",
        heading: "Commute time and park pass rules",
        paragraphs: [
          "Driving from Canmore to downtown Banff takes roughly 20 minutes along Highway 1, and Roam Route 3 links the two towns regularly. Keep in mind that Canmore sits outside Banff National Park—so you still need a Parks Canada pass whenever you enter Banff, and an Alberta Kananaskis Conservation Pass when stopping at Kananaskis trailheads.",
        ],
        bullets: [
          "Banff town strengths: Walkable nightlife, hot springs, railway history, car-free transit hub.",
          "Canmore strengths: Larger family suites, grocery-friendly kitchens, quieter evenings, Kananaskis proximity.",
          "Split-stay option: Pair two nights in Canmore or Banff with one or two nights closer to Lake Louise if you plan multiple early alpine hikes.",
        ],
      },
    ],
  },
  {
    slug: "fairmont-banff-springs-vs-chateau-lake-louise",
    title: "Fairmont Banff Springs vs. Chateau Lake Louise: Choosing Between the Two Icons",
    kicker: "Where to Stay",
    excerpt:
      "Both date back to Canada's railway era, yet one is a full resort two kilometres from Banff Avenue and the other sits right on a glacial shoreline.",
    category: "stay",
    destination: "lake-louise",
    season: "all-season",
    tags: ["hotels", "fairmont", "banff", "lake-louise"],
    coverImage: "/images/banff-springs-hotel.webp",
    coverAlt: "Fairmont Banff Springs stone facade framed by evergreens and mountain peaks",
    publishedAt: "2026-10-13",
    updatedAt: "2026-11-29",
    readTimeMinutes: 6,
    featured: true,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Lake Louise Area",
        url: "https://parks.canada.ca/pn-np/ab/banff/visit/lakelouise",
      },
    ],
    sections: [
      {
        id: "atmosphere-and-setting",
        heading: "Resort village vs. glacial shoreline",
        paragraphs: [
          "Fairmont Banff Springs feels like a chateau estate perched above the Bow River confluence, with extensive spa facilities, multiple dining rooms, and quick access to Banff Avenue shops and Roam buses.",
          "Fairmont Chateau Lake Louise is defined entirely by its front-row seat facing the Victoria Glacier. Stepping outside at 6:00 a.m. onto a quiet shoreline before day-use buses arrive is its defining advantage.",
        ],
        image: {
          src: "/images/lake-louise-chateau.webp",
          alt: "Lake Louise shoreline with Fairmont Chateau Lake Louise and mountain backdrop",
          caption: "Staying lakeside lets you walk the shoreline path at first light without shuttle logistics.",
        },
      },
      {
        id: "practical-decision-framework",
        heading: "Which property fits your trip",
        paragraphs: [
          "Choose Banff Springs if you want varied restaurants within a short taxi or walk, spa downtime, and a central base for Vermilion Lakes and Bow Valley drives.",
          "Choose Chateau Lake Louise if hiking Lake Agnes, Plain of Six Glaciers, or Big Beehive—and waking up at the lake—is the centerpiece of your visit.",
        ],
      },
    ],
  },
  {
    slug: "plain-of-six-glaciers-teahouse-hike",
    title: "Plain of Six Glaciers Teahouse Hike: Distance, Timing & What to Expect",
    kicker: "Trail Guide",
    excerpt:
      "Walk past the crowded Lake Louise shoreline onto ancient glacial moraine and up to a historic stone teahouse beneath hanging icefields.",
    category: "things-to-do",
    destination: "lake-louise",
    season: "summer",
    tags: ["hiking", "lake-louise", "teahouse", "trails"],
    coverImage: "/images/lake-louise-big-beehive.webp",
    coverAlt: "Glacial turquoise Lake Louise seen from high along the trail",
    publishedAt: "2026-07-18",
    updatedAt: "2026-11-15",
    readTimeMinutes: 6,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Lake Louise Trail Conditions",
        url: "https://parks.canada.ca/pn-np/ab/banff/activ/randonnee-hiking/lakelouise",
      },
    ],
    offerIds: ["viator-banff-experiences"],
    sections: [
      {
        id: "trail-overview",
        heading: "Beyond the Lake Louise shoreline crowds",
        paragraphs: [
          "Most visitors stop near the Chateau boat dock, photograph the Victoria Glacier, and turn back. Keep walking along the flat paved lakeshore path for two kilometres, and the crowd thins dramatically as the route climbs into a quiet glacial valley.",
          "Expect roughly 11 kilometres return to the teahouse (or 14.6 kilometres if you continue to the Abbot Pass viewpoint), with steady elevation gain and exposed sun on the moraine.",
        ],
      },
      {
        id: "teahouse-etiquette-and-prep",
        heading: "Teahouse logistics & trail safety",
        paragraphs: [
          "The seasonal stone teahouse operates without electricity or vehicle road access—supplies are flown in or packed up by staff—so bring Canadian cash for tea, soup, and baked goods during its June-to-October season.",
          "Carry bear spray in an accessible holster, pack a windproof shell for sudden valley gusts, and verify avalanche/trail status with Parks Canada in early June or late September.",
        ],
      },
    ],
  },
  {
    slug: "calgary-2027-rockies-conference-travel-guide",
    title: "Calgary 2027 Visitors: Planning Pre- and Post-Conference Trips to Banff",
    kicker: "Calgary 2027",
    excerpt:
      "Heading to Calgary for a 2027 conference, trade show, or festival? Here is how to pair city sessions with realistic Banff and Canmore extensions.",
    category: "events",
    destination: "banff",
    season: "all-season",
    tags: ["calgary-2027", "conferences", "airport-transfers", "events"],
    coverImage: "/images/bow-river-rockies.webp",
    coverAlt: "Canadian Rockies valley corridor linking Calgary foothills to Banff",
    publishedAt: "2026-11-18",
    updatedAt: "2026-12-01",
    readTimeMinutes: 6,
    featured: true,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Tourism Calgary — Meetings & Events",
        url: "https://www.visitcalgary.com/",
      },
      {
        label: "BMO Centre at Stampede Park",
        url: "https://venues.calgarystampede.com/venues/bmo-centre/",
      },
    ],
    offerIds: ["banff-elite-private-charter"],
    sections: [
      {
        id: "verify-official-2027-dates-first",
        heading: "Start with official organizer dates before booking mountain nights",
        paragraphs: [
          "Calgary's convention calendar centers on the expanded BMO Centre at Stampede Park, downtown hotels, and major summer cultural weeks. Because many 2027 association conferences and seasonal event schedules continue to publish finalized room blocks and registration windows directly through their organizers, confirm exact event dates on official association pages before locking non-refundable Banff lodging.",
        ],
        tip: "Tourism Banff publishes editorial trip-planning guides only—we never guess or invent unconfirmed 2027 event dates or ticket availability.",
      },
      {
        id: "calgary-to-banff-transfer-times",
        heading: "Transferring from Calgary or YYC Airport to Banff",
        paragraphs: [
          "Downtown Calgary to Banff is roughly 128 kilometres (90 minutes in clear summer weather, longer in winter snow or Friday rush hour). Banff Airporter and Brewster Express operate scheduled shuttles directly from YYC Calgary International Airport, while private transfers make sense for executive groups carrying luggage directly from BMO Centre sessions.",
        ],
        bullets: [
          "Half-day extension: Canmore Three Sisters walk + Banff Avenue dinner + Vermilion Lakes sunset.",
          "Two-day extension: Sulphur Mountain Gondola, Johnston Canyon, and a pre-booked Lake Louise shuttle.",
          "Shoulder-season note: October and November bring quieter trails and lower hotel demand, though Moraine Lake Road closes after mid-October.",
        ],
      },
    ],
  },
  {
    slug: "banff-mountain-film-and-book-festival-guide",
    title: "Banff Centre Mountain Film and Book Festival: What First-Timers Should Know",
    kicker: "Events",
    excerpt:
      "Every autumn, mountaineers, filmmakers, and readers fill Banff Centre theatres. How to navigate screenings, town talks, and late-autumn trail conditions.",
    category: "events",
    destination: "banff",
    season: "fall",
    tags: ["events", "film-festival", "banff-centre", "autumn"],
    coverImage: "/images/aurora-vermilion-lakes.webp",
    coverAlt: "Night sky and aurora over Vermilion Lakes in late autumn",
    publishedAt: "2026-10-04",
    updatedAt: "2026-11-20",
    readTimeMinutes: 5,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Banff Centre for Arts and Creativity — Mountain Festival",
        url: "https://www.banffcentre.ca/banffmountainfestival",
      },
    ],
    sections: [
      {
        id: "festival-rhythm",
        heading: "Why late autumn in Banff revolves around Tunnel Mountain",
        paragraphs: [
          "Held annually in late October and early November at the Banff Centre on Tunnel Mountain, the Mountain Film and Book Festival blends outdoor cinema, author readings, and photography exhibitions.",
          "Because the festival takes place just after peak larch season and before ski hills hit full mid-winter capacity, downtown Banff feels noticeably relaxed during the day and lively around evening screenings.",
        ],
      },
      {
        id: "practical-festival-planning",
        heading: "Tickets, lodging & shoulder-season weather",
        paragraphs: [
          "Check Banff Centre's official box office release schedule early for weekend evening passes. Pack warm layers and microspikes if you plan to hike between morning author talks—early snow is common above valley floor by late October.",
        ],
      },
    ],
  },
  {
    slug: "banff-morning-coffee-and-bakery-guide",
    title: "Early-Morning Coffee & Bakeries in Banff and Canmore Before the Trailhead",
    kicker: "Eat & Drink",
    excerpt:
      "Where to pick up dependable espresso, warm pastries, and packable sandwiches before catching a 7:00 a.m. shuttle or Bow Valley trailhead.",
    category: "eat-drink",
    destination: "banff",
    season: "all-season",
    tags: ["coffee", "bakeries", "breakfast", "banff", "canmore"],
    coverImage: "/images/bow-falls-banff.webp",
    coverAlt: "Bow River below Bow Falls near downtown Banff",
    publishedAt: "2026-09-02",
    updatedAt: "2026-11-25",
    readTimeMinutes: 5,
    featured: true,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Town of Banff — Downtown Visitor Info",
        url: "https://banff.ca/",
      },
    ],
    sections: [
      {
        id: "early-openers-matter",
        heading: "Why opening hours matter in mountain towns",
        paragraphs: [
          "Shuttles to Lake Louise and trailhead parking lots fill early, while many sit-down brunch rooms do not open until 8:00 or 9:00 a.m. Knowing which bakeries and espresso bars open at 6:30 or 7:00 a.m. saves an hour on high-season mornings.",
        ],
      },
      {
        id: "what-to-look-for",
        heading: "How to plan trail-friendly mornings",
        paragraphs: [
          "Look along Bear Street and Caribou Street in Banff for specialty espresso bars, sourdough loaves, and grab-and-go breakfast wraps, or stop along Canmore's 8th Street if you are driving west from Calgary.",
        ],
        bullets: [
          "Verify winter vs. summer hours directly on the café's website—many Bow Valley bakeries adjust opening times in November and April.",
          "Pick up lunch sandwiches the evening before if you have a pre-6:30 a.m. Lake Louise or Moraine Lake shuttle.",
        ],
      },
    ],
  },
  {
    slug: "bow-valley-apres-hike-dining-and-breweries",
    title: "After the Trail: Relaxed Breweries & Mountain Dining in Banff and Canmore",
    kicker: "Eat & Drink",
    excerpt:
      "From local taprooms in Canmore's industrial arts district to walkable Bow Valley patios in downtown Banff, how to skip long waits after a big hike.",
    category: "eat-drink",
    destination: "canmore",
    season: "all-season",
    tags: ["restaurants", "breweries", "dining", "canmore", "banff"],
    coverImage: "/images/bow-valley-hiker.webp",
    coverAlt: "Hiker overlooking the forested Bow Valley corridor",
    publishedAt: "2026-09-14",
    updatedAt: "2026-11-27",
    readTimeMinutes: 5,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Explore Canmore — Restaurants & Breweries",
        url: "https://www.explorecanmore.ca/things-to-do/dining-nightlife/",
      },
    ],
    sections: [
      {
        id: "timing-dinner-in-peak-season",
        heading: "Timing dinner between 4:30 p.m. and 8:30 p.m.",
        paragraphs: [
          "Between late June and September, popular Banff Avenue dining rooms routinely quote 45- to 90-minute walk-in waits around 6:30 p.m. Booking ahead—or eating slightly earlier straight off the trail—makes a major difference.",
        ],
      },
      {
        id: "canmore-and-banff-patterns",
        heading: "Banff Avenue vs. Canmore taprooms",
        paragraphs: [
          "Banff's Bear Street pedestrian corridor and side streets house lively bistros and alpine pubs suited to car-free evenings. Canmore spreads its craft breweries and bakeries between 8th Street and Railway Avenue, offering easier parking and relaxed mountain patios.",
        ],
      },
    ],
  },
  {
    slug: "icefields-parkway-essential-stops-guide",
    title: "Icefields Parkway Driving Guide: Essential Stops Between Lake Louise and Jasper",
    kicker: "Scenic Drive",
    excerpt:
      "Mile-by-mile highlights along Highway 93N—Bow Lake, Peyto Lake, Mistaya Canyon, Columbia Icefield, and Athabasca Falls—with realistic drive times.",
    category: "things-to-do",
    destination: "jasper",
    season: "summer",
    tags: ["icefields-parkway", "peyto-lake", "jasper", "scenic-drive"],
    coverImage: "/images/icefields-parkway.webp",
    coverAlt: "Glacier peaks towering above the Icefields Parkway highway",
    publishedAt: "2026-06-22",
    updatedAt: "2026-11-19",
    readTimeMinutes: 8,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Icefields Parkway Drive Guide",
        url: "https://parks.canada.ca/pn-np/ab/jasper/activ/itineraires-itineraries/promenade-parkway",
      },
      {
        label: "511 Alberta — Highway Conditions",
        url: "https://511.alberta.ca/",
      },
    ],
    offerIds: ["banff-elite-private-charter"],
    sections: [
      {
        id: "budget-a-full-day",
        heading: "Why 3 hours on a map takes 7 hours in real life",
        paragraphs: [
          "Highway 93N covers 232 kilometres between Lake Louise and Jasper townsite. While nonstop driving takes roughly three hours, glacial viewpoints, canyon pullouts, and wildlife slowdowns turn it into an all-day journey.",
          "Cell reception drops out across most of the corridor—download offline maps and check 511 Alberta road reports before leaving Lake Louise.",
        ],
        image: {
          src: "/images/peyto-lake-valley.webp",
          alt: "Bright turquoise Peyto Lake seen from Bow Summit",
          caption: "Peyto Lake from Bow Summit sits just 40 kilometres north of Lake Louise.",
        },
      },
      {
        id: "top-pullouts-south-to-north",
        heading: "Key pullouts from south to north",
        paragraphs: [
          "Start at Crowfoot Glacier and Bow Lake before climbing the short paved path at Bow Summit for Peyto Lake. Continue past Waterfowl Lakes to Mistaya Canyon, cross Sunwapta Pass to the Columbia Icefield, and finish with Sunwapta and Athabasca Falls near Jasper.",
        ],
      },
    ],
  },
  {
    slug: "johnston-canyon-and-bow-valley-parkway",
    title: "Johnston Canyon & the Bow Valley Parkway: Timing the Catwalks Without Crowds",
    kicker: "Trail Guide",
    excerpt:
      "How to walk Johnston Canyon's Lower Falls, Upper Falls, and the Ink Pots in summer or winter without circling the parking lot.",
    category: "things-to-do",
    destination: "banff",
    season: "all-season",
    tags: ["johnston-canyon", "hiking", "bow-valley-parkway", "waterfalls"],
    coverImage: "/images/johnston-canyon.webp",
    coverAlt: "Steel catwalk suspended beside rushing water in Johnston Canyon",
    publishedAt: "2026-05-12",
    updatedAt: "2026-11-10",
    readTimeMinutes: 6,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Johnston Canyon",
        url: "https://parks.canada.ca/pn-np/ab/banff/activ/randonnee-hiking/johnston",
      },
    ],
    offerIds: ["viator-banff-experiences"],
    sections: [
      {
        id: "arrival-timing-and-roam-route-9",
        heading: "Arrive before 8:30 a.m. or ride Roam Route 9",
        paragraphs: [
          "Johnston Canyon is one of the most accessible gorge trails in Banff National Park, which means its roadside parking lots fill fast between mid-morning and late afternoon. Arriving before 8:30 a.m., visiting after 5:00 p.m., or taking seasonal Roam Route 9 from Banff removes parking stress.",
        ],
      },
      {
        id: "lower-falls-upper-falls-and-winter-ice",
        heading: "Lower Falls, Upper Falls & winter ice cleats",
        paragraphs: [
          "The Lower Falls take roughly 25 minutes each way along suspended steel catwalks; continuing to the Upper Falls adds another 30 minutes of gentle climbing. In winter, frozen blue waterfalls draw ice walkers—pack slip-on microspikes or crampons, as packed snow turns slick quickly.",
        ],
      },
    ],
  },
  {
    slug: "emerald-lake-and-yoho-day-trip-guide",
    title: "Yoho Day Trip from Banff: Emerald Lake, Natural Bridge & Takakkaw Falls",
    kicker: "Destination Guide",
    excerpt:
      "Twenty minutes west of Lake Louise, Yoho National Park delivers dramatic waterfalls and quieter lakeside loops.",
    category: "destinations",
    destination: "yoho",
    season: "summer",
    tags: ["yoho", "emerald-lake", "takakkaw-falls", "day-trip"],
    coverImage: "/images/emerald-lake-yoho.webp",
    coverAlt: "Glacial emerald water and surrounding peaks at Emerald Lake",
    publishedAt: "2026-05-24",
    updatedAt: "2026-11-14",
    readTimeMinutes: 6,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Yoho National Park",
        url: "https://parks.canada.ca/pn-np/bc/yoho",
      },
    ],
    sections: [
      {
        id: "why-pair-yoho-with-lake-louise",
        heading: "Crossing the Continental Divide into Yoho",
        paragraphs: [
          "Because Emerald Lake and Natural Bridge lie just off Highway 1 past Field, BC, you can combine Yoho's signature viewpoints into a relaxed half-day trip from Banff or Lake Louise.",
        ],
        image: {
          src: "/images/emerald-lake-lodge.webp",
          alt: "Timber bridge leading toward Emerald Lake Lodge across turquoise water",
          caption: "The flat 5.2-kilometre Emerald Lake shoreline trail loops past avalanche chutes and quiet forest.",
        },
      },
      {
        id: "seasonal-road-notes",
        heading: "Takakkaw Falls switchbacks & parking etiquette",
        paragraphs: [
          "Yoho Valley Road up to Takakkaw Falls opens only from mid-June to mid-October and prohibits trailers and RVs over 7 metres due to tight switchbacks. At Emerald Lake, avoid parking along narrow road shoulders if the main lot is full—arrive early or mid-afternoon.",
        ],
      },
    ],
  },
  {
    slug: "banff-winter-itinerary-frozen-lakes-and-hot-springs",
    title: "Banff Winter Itinerary: Frozen Lakes, Johnston Canyon & Hot Springs",
    kicker: "Winter Guide",
    excerpt:
      "How to spend three crisp winter days in Banff without skiing—combining frozen waterfalls, Abraham Lake bubbles, sleigh trails, and evening hot springs.",
    category: "guides",
    destination: "banff",
    season: "winter",
    tags: ["winter", "itinerary", "abraham-lake", "snowshoeing"],
    coverImage: "/images/lake-louise-winter.webp",
    coverAlt: "Fresh snow dusting the frozen shoreline and peaks around Lake Louise",
    publishedAt: "2026-11-05",
    updatedAt: "2026-12-01",
    readTimeMinutes: 7,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Banff Winter Activities",
        url: "https://parks.canada.ca/pn-np/ab/banff/activ/hiver-winter",
      },
    ],
    offerIds: ["pursuit-banff-gondola"],
    sections: [
      {
        id: "winter-pace-and-daylight",
        heading: "Working with shorter mountain daylight",
        paragraphs: [
          "December and January bring roughly eight hours of daylight in the Bow Valley, with crisp alpine alpenglow lingering late into the morning and returning around 4:00 p.m. Plan outdoor hikes between 9:30 a.m. and 3:30 p.m., leaving late afternoon for Sulphur Mountain Gondola or Banff Upper Hot Springs.",
        ],
        image: {
          src: "/images/abraham-lake-bubbles.webp",
          alt: "White methane ice bubbles frozen beneath clear winter ice at Abraham Lake",
          caption: "Wind-scoured ice at Abraham Lake outside Banff reveals trapped winter bubbles from January through February.",
        },
      },
      {
        id: "winter-safety-and-tires",
        heading: "Winter tires, ice cleats & avalanche awareness",
        paragraphs: [
          "Winter tires marked M+S or with the mountain-snowflake symbol are legally required on Highway 93N (Icefields Parkway) from November 1 to March 31. Even on valley-floor trails like Johnston Canyon, carry strap-on microspikes.",
        ],
      },
    ],
  },
  {
    slug: "larch-valley-and-fall-colors-in-banff",
    title: "Golden Larches in Banff: Timing Larch Valley, Bow Valley & Autumn Drives",
    kicker: "Seasonal Guide",
    excerpt:
      "For roughly two weeks every September, subalpine larch needles turn bright gold above Moraine Lake and Lake Louise. How to catch peak color responsibly.",
    category: "things-to-do",
    destination: "moraine-lake",
    season: "fall",
    tags: ["fall", "larch-valley", "hiking", "moraine-lake"],
    coverImage: "/images/moraine-lake-larch-valley.webp",
    coverAlt: "Golden larch forest overlooking Moraine Lake and the Valley of the Ten Peaks",
    publishedAt: "2026-08-29",
    updatedAt: "2026-11-12",
    readTimeMinutes: 5,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Larch Season Travel Tips",
        url: "https://parks.canada.ca/pn-np/ab/banff/activ/randonnee-hiking/melezes-larch",
      },
    ],
    sections: [
      {
        id: "when-larches-peak",
        heading: "The short September window",
        paragraphs: [
          "Subalpine larches are deciduous conifers that turn bright yellow in mid-to-late September before dropping their needles ahead of October snows. Because peak golden color overlaps with crisp daytime hiking weather, September weekends see the highest shuttle demand of autumn.",
        ],
      },
      {
        id: "alternatives-to-larch-valley",
        heading: "Quieter larch trails if Moraine shuttles are full",
        paragraphs: [
          "Beyond Larch Valley and Sentinel Pass above Moraine Lake, consider Saddleback Pass from Lake Louise, Healy Pass off the Sunshine Road, or Chester Lake and Pocaterra Ridge in nearby Kananaskis Country.",
        ],
      },
    ],
  },
  {
    slug: "banff-parking-rules-and-intercept-lots",
    title: "Banff Parking Rules: Paid Zones, Free Intercept Lots & Roam Transit",
    kicker: "Logistics",
    excerpt:
      "Where visitor-pay parking applies in downtown Banff, how the free Train Station intercept lot works, and how to move around town without circling.",
    category: "guides",
    destination: "banff",
    season: "all-season",
    tags: ["parking", "roam-transit", "banff-town", "logistics"],
    coverImage: "/images/banff-gondola-sulphur.webp",
    coverAlt: "Sulphur Mountain boardwalk overlooking Banff town and Bow Valley",
    publishedAt: "2026-07-08",
    updatedAt: "2026-11-26",
    readTimeMinutes: 5,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Town of Banff — Parking Map & Zones",
        url: "https://banff.ca/parking",
      },
    ],
    sections: [
      {
        id: "downtown-zones-vs-intercept",
        heading: "Skip Bear Street and Banff Avenue garages on busy afternoons",
        paragraphs: [
          "The Town of Banff operates paid downtown visitor parking zones alongside free, all-day intercept parking at the Banff Train Station (a five- to ten-minute flat walk to Banff Avenue). Leaving your vehicle at the intercept lot and walking or catching Roam Transit cuts downtown congestion significantly.",
        ],
      },
      {
        id: "lakeside-parking-rules",
        heading: "Lake Louise & Moraine Lake reminders",
        paragraphs: [
          "Paid parking at Upper Lake Louise runs seasonally from May through October and fills early in the morning; Moraine Lake Road remains closed to private cars entirely.",
        ],
      },
    ],
  },
  {
    slug: "banff-packing-checklist-all-seasons",
    title: "What to Pack for Banff: Practical Layering Across Summer, Fall & Winter",
    kicker: "Prep Guide",
    excerpt:
      "Mountain weather changes by 15°C between downtown Banff and alpine passes. Here is what actually earns space in your daypack.",
    category: "guides",
    destination: "banff",
    season: "all-season",
    tags: ["packing", "weather", "gear", "layers"],
    coverImage: "/images/bow-valley-paddlers.webp",
    coverAlt: "Paddlers gliding across calm mountain water below forested peaks",
    publishedAt: "2026-10-13",
    updatedAt: "2026-11-18",
    readTimeMinutes: 6,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Mountain Weather & Safety",
        url: "https://parks.canada.ca/pn-np/ab/banff/securite-safety",
      },
    ],
    sections: [
      {
        id: "three-layer-system",
        heading: "The three-layer rule even in July",
        paragraphs: [
          "Warm afternoon sun in Banff town frequently hides near-freezing dawn temperatures at Moraine Lake or sudden afternoon rain squalls at Bow Summit. Pair a breathable merino or synthetic base layer with an insulated mid-layer and a waterproof shell year-round.",
        ],
      },
      {
        id: "foot-and-safety-essentials",
        heading: "Footwear, hydration & Parks Canada essentials",
        paragraphs: [
          "Pack broken-in hiking boots with grippy lugs, sun protection (high-elevation UV is stronger than at sea level), at least two litres of water per hike, and bear spray if hiking outside town.",
        ],
      },
    ],
  },
  {
    slug: "jasper-dark-sky-and-maligne-valley-guide",
    title: "Jasper National Park Guide: Maligne Lake, Dark Sky Stargazing & Highway 93N",
    kicker: "Destination Guide",
    excerpt:
      "Two and a half hours north of Lake Louise, Jasper rewards slower travel with glacial canyons, Maligne Valley wildlife, and certified dark skies.",
    category: "destinations",
    destination: "jasper",
    season: "summer",
    tags: ["jasper", "maligne-lake", "dark-sky", "stargazing"],
    coverImage: "/images/maligne-lake-jasper.webp",
    coverAlt: "Cruising past glacier-carved peaks on Maligne Lake in Jasper",
    publishedAt: "2026-07-29",
    updatedAt: "2026-11-24",
    readTimeMinutes: 7,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Jasper National Park",
        url: "https://parks.canada.ca/pn-np/ab/jasper",
      },
    ],
    sections: [
      {
        id: "maligne-valley-essentials",
        heading: "Maligne Lake, Spirit Island & Medicine Lake",
        paragraphs: [
          "Maligne Valley brings together disappearing Medicine Lake and turquoise Maligne Lake—best known for boat tours reaching Spirit Island, which is unreachable by road. Watch for wildlife along Maligne Lake Road at dusk, keeping the mandatory safe distance from elk, bears, and caribou.",
        ],
        image: {
          src: "/images/jasper-night-sky.webp",
          alt: "Milky Way stars bright above dark silhouettes of Jasper peaks",
          caption: "As one of the world's largest accessible Dark Sky Preserves, Jasper rewards clear autumn nights.",
        },
      },
      {
        id: "checking-park-updates",
        heading: "Always check active trail & facility notices",
        paragraphs: [
          "Review Parks Canada Jasper bulletins prior to arrival for current campground openings, trail closures, and recovery zone guidance.",
        ],
      },
    ],
  },
  {
    slug: "lake-louise-sunrise-vs-sunset-photography",
    title: "Lake Louise & Moraine Lake Photography: Sunrise Light vs. Late-Afternoon Calm",
    kicker: "Photography",
    excerpt:
      "When alpine alpenglow hits the Victoria Glacier, why afternoon sun saturates turquoise glacial flour, and how to avoid tripod congestion.",
    category: "things-to-do",
    destination: "lake-louise",
    season: "summer",
    tags: ["photography", "sunrise", "lake-louise", "moraine-lake"],
    coverImage: "/images/lake-louise-sunrise.webp",
    coverAlt: "Warm sunrise glow catching alpine ridges above Lake Louise",
    publishedAt: "2026-07-01",
    updatedAt: "2026-11-16",
    readTimeMinutes: 5,
    featured: false,
    byline: "Tourism Banff Editorial",
    sources: [
      {
        label: "Parks Canada — Visiting Lake Louise",
        url: "https://parks.canada.ca/pn-np/ab/banff/visit/lakelouise",
      },
    ],
    offerIds: ["vistachase-moraine-sunrise"],
    sections: [
      {
        id: "dawn-alpenglow-vs-midday-turquoise",
        heading: "Why morning light and midday color behave differently",
        paragraphs: [
          "Sunrise creates warm pink alpenglow across the Victoria Glacier at Lake Louise and the Ten Peaks at Moraine Lake, paired with mirror-still water before valley winds build.",
          "By late morning and early afternoon, direct overhead sunlight illuminates suspended rock flour in the water—creating the vivid turquoise color most travelers recognize, even if shore breezes ripple the reflections.",
        ],
      },
      {
        id: "courteous-shoreline-etiquette",
        heading: "Sharing narrow overlooks respectfully",
        paragraphs: [
          "Keep tripods tucked back from narrow Rockpile ledges at Moraine Lake, stay on designated paths to protect fragile alpine tundra, and never fly drones—recreational drones are prohibited across all Canadian national parks.",
        ],
      },
    ],
  },
];

export function getArticleBySlug(slug: string): Article | undefined {
  return ARTICLES.find((article) => article.slug === slug);
}

export function getArticlesByCategory(category: CategorySlug): Article[] {
  return ARTICLES.filter((article) => article.category === category).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

export function getArticlesByDestination(destination: DestinationSlug): Article[] {
  return ARTICLES.filter((article) => article.destination === destination).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

export function filterArticles(params: {
  q?: string;
  category?: CategorySlug | "all";
  destination?: DestinationSlug | "all";
  season?: Season | "all";
}): Article[] {
  const query = (params.q ?? "").trim().toLowerCase();
  return ARTICLES.filter((article) => {
    if (params.category && params.category !== "all" && article.category !== params.category) {
      return false;
    }
    if (params.destination && params.destination !== "all" && article.destination !== params.destination) {
      return false;
    }
    if (params.season && params.season !== "all" && article.season !== params.season) {
      return false;
    }
    if (query) {
      const haystack = [
        article.title,
        article.excerpt,
        article.kicker,
        article.destination,
        article.category,
        ...article.tags,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getRelatedArticles(article: Article, limit = 3): Article[] {
  const scored = ARTICLES.filter((candidate) => candidate.slug !== article.slug).map((candidate) => {
    let score = 0;
    if (candidate.destination === article.destination) score += 3;
    if (candidate.category === article.category) score += 2;
    if (candidate.season === article.season) score += 1;
    const sharedTags = candidate.tags.filter((t) => article.tags.includes(t)).length;
    score += sharedTags;
    return { candidate, score };
  });
  return scored
    .sort((a, b) => b.score - a.score || b.candidate.updatedAt.localeCompare(a.candidate.updatedAt))
    .slice(0, limit)
    .map((x) => x.candidate);
}
