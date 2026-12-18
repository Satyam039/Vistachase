import type {
  CategorySlug,
  TaxonomyChildNode,
  TaxonomyGroup,
  TaxonomyPillar,
} from "@/lib/types";

function slugifyNode(label: string): string {
  return label
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[()']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function child(label: string, slug?: string): TaxonomyChildNode {
  return { label, slug: slug ?? slugifyNode(label) };
}

export const TAXONOMY_TREE: TaxonomyPillar[] = [
  {
    slug: "destinations",
    label: "Destinations",
    href: "/destinations",
    headline: "Towns, Lakes, Parks & Regions",
    description:
      "Explore Canada by national parks, glacial lakes, mountain towns, major cities, and provinces & territories.",
    groups: [
      {
        slug: "national-parks",
        label: "National Parks",
        description:
          "Parks Canada protected mountain reserves, passes, trail bulletins, and alpine corridors.",
        children: [
          child("Banff National Park"),
          child("Jasper National Park"),
          child("Yoho National Park"),
          child("Kootenay National Park"),
          child("Waterton Lakes National Park"),
          child("Glacier National Park"),
          child("Mount Revelstoke National Park"),
          child("Pacific Rim National Park Reserve"),
          child("Gros Morne National Park"),
          child("Canadian Rockies Destinations"),
          child("Other National Parks by Province"),
        ],
      },
      {
        slug: "lakes-natural-attractions",
        label: "Lakes & Natural Attractions",
        description:
          "Turquoise glacial basins, seasonal road closures, viewpoints, and natural landmarks.",
        children: [
          child("Lake Louise"),
          child("Moraine Lake"),
          child("Peyto Lake"),
          child("Bow Lake"),
          child("Emerald Lake"),
          child("Lake Minnewanka"),
          child("Maligne Lake"),
          child("Abraham Lake"),
          child("Other Canadian Lakes"),
        ],
      },
      {
        slug: "cities-towns",
        label: "Cities & Towns",
        description:
          "Base-town guides, neighbourhood walkability, transit hubs, and urban-to-mountain gateways.",
        children: [
          child("Banff"),
          child("Lake Louise"),
          child("Jasper"),
          child("Canmore"),
          child("Calgary"),
          child("Vancouver"),
          child("Whistler"),
          child("Victoria"),
          child("Toronto"),
          child("Montreal"),
          child("Quebec City"),
          child("Ottawa"),
        ],
      },
      {
        slug: "provinces-territories",
        label: "Provinces & Territories",
        description:
          "Regional planning overviews across all 13 Canadian provinces and territories.",
        children: [
          child("Alberta"),
          child("British Columbia"),
          child("Ontario"),
          child("Quebec"),
          child("Manitoba"),
          child("Saskatchewan"),
          child("Nova Scotia"),
          child("New Brunswick"),
          child("Newfoundland and Labrador"),
          child("Prince Edward Island"),
          child("Yukon"),
          child("Northwest Territories"),
          child("Nunavut"),
        ],
      },
    ],
  },
  {
    slug: "stay",
    label: "Stay",
    href: "/stay",
    headline: "Hotels, Resorts & Where to Stay",
    description:
      "Compare railway-era landmarks, accommodation styles, and destination-by-destination base towns.",
    groups: [
      {
        slug: "famous-hotels-resorts",
        label: "Famous Hotels & Resorts",
        description:
          "Deep dives into iconic Canadian heritage hotels and flagship alpine and city properties.",
        children: [
          child("Fairmont Banff Springs (Banff)"),
          child("Fairmont Chateau Lake Louise (Lake Louise)"),
          child("Rimrock Banff (Banff)"),
          child("Fairmont Chateau Whistler (Whistler)"),
          child("Four Seasons Resort Whistler (Whistler)"),
          child("Fairmont Pacific Rim (Vancouver)"),
          child("Rosewood Hotel Georgia (Vancouver)"),
          child("Fairmont Hotel Vancouver (Vancouver)"),
          child("Fairmont Waterfront (Vancouver)"),
          child("The Dorian (Calgary)"),
          child("Four Seasons Hotel Toronto (Toronto)"),
          child("Fairmont Royal York (Toronto)"),
          child("Four Seasons Hotel Montreal (Montreal)"),
          child("Auberge Saint-Antoine (Quebec City)"),
        ],
      },
      {
        slug: "accommodation-categories",
        label: "Accommodation Categories",
        description:
          "Lodging guides organized by style—from backcountry cabins and boutique inns to family resorts.",
        children: [
          child("Luxury Hotels"),
          child("Boutique Hotels"),
          child("Mountain Resorts"),
          child("Budget Hotels"),
          child("Family-Friendly Hotels"),
          child("Romantic Hotels"),
          child("Spa & Wellness Hotels"),
          child("Cabins & Lodges"),
          child("Bed & Breakfasts"),
          child("Vacation Rentals"),
        ],
      },
      {
        slug: "destination-based-hotel-pages",
        label: "Destination-Based Hotel Pages",
        description:
          "Neighbourhood and hotel location comparisons tailored to each major Canadian destination.",
        children: [
          child("Best Hotels in Banff"),
          child("Best Hotels in Lake Louise"),
          child("Best Hotels in Jasper"),
          child("Best Hotels in Calgary"),
          child("Best Hotels in Vancouver"),
          child("Best Hotels in Whistler"),
          child("Best Hotels in Toronto"),
          child("Best Hotels in Montreal"),
        ],
      },
    ],
  },
  {
    slug: "eat-drink",
    label: "Eat & Drink",
    href: "/eat-drink",
    headline: "Restaurants, Dining & Bars",
    description:
      "City restaurant guides, culinary categories, early-morning trailhead bakeries, and craft taprooms.",
    groups: [
      {
        slug: "restaurants",
        label: "Restaurants",
        description:
          "Destination dining guides covering Banff, Lake Louise, Jasper, Calgary, and major hubs.",
        children: [
          child("Best Restaurants in Banff"),
          child("Best Restaurants in Jasper"),
          child("Best Restaurants in Calgary"),
          child("Best Restaurants in Vancouver"),
          child("Best Restaurants in Lake Louise"),
          child("Best Restaurants in Toronto"),
          child("Best Restaurants in Montreal"),
        ],
      },
      {
        slug: "dining-categories",
        label: "Dining Categories",
        description:
          "Browse eateries by cuisine, formality, and morning-to-evening trail rhythms.",
        children: [
          child("Fine Dining Restaurants"),
          child("Luxury Dining"),
          child("Casual Dining"),
          child("Family Restaurants"),
          child("Local Canadian Cuisine"),
          child("Indian Restaurants"),
          child("Asian Restaurants"),
          child("Italian Restaurants"),
          child("Seafood Restaurants"),
          child("Steakhouses"),
          child("Cafes & Coffee Shops"),
          child("Bakeries & Desserts"),
        ],
      },
      {
        slug: "bars-drinks",
        label: "Bars & Drinks",
        description:
          "Apres-hike breweries, cocktail lounges, distilleries, and scenic patios.",
        children: [
          child("Best Bars in Banff"),
          child("Cocktail Bars"),
          child("Breweries"),
          child("Wineries"),
          child("Distilleries"),
          child("Rooftop Bars"),
          child("Pubs & Lounges"),
        ],
      },
    ],
  },
  {
    slug: "things-to-do",
    label: "Things to Do",
    href: "/things-to-do",
    headline: "Activities, Attractions & Adventures",
    description:
      "Trails, sightseeing lifts, lake excursions, seasonal sports, and family experiences across Canada.",
    groups: [
      {
        slug: "things-to-do-by-destination",
        label: "Things to Do by Destination",
        description: "Curated activity guides for mountain towns and Canadian cities.",
        children: [
          child("Things to Do in Banff"),
          child("Things to Do in Jasper"),
          child("Things to Do in Calgary"),
          child("Things to Do in Vancouver"),
          child("Things to Do in Lake Louise"),
          child("Things to Do in Canmore"),
          child("Things to Do in Whistler"),
          child("Things to Do in Toronto"),
          child("Things to Do in Montreal"),
          child("Things to Do in Victoria"),
        ],
      },
      {
        slug: "things-to-do-by-attraction",
        label: "Things to Do by Attraction",
        description: "Activity breakdowns around flagship lakes, canyons, and scenic highways.",
        children: [
          child("Things to Do at Lake Louise"),
          child("Things to Do at Moraine Lake"),
          child("Things to Do at Johnston Canyon"),
          child("Things to Do at Emerald Lake"),
          child("Things to Do at Peyto Lake"),
          child("Things to Do at Lake Minnewanka"),
          child("Things to Do along Icefields Parkway"),
          child("Things to Do at Maligne Lake"),
        ],
      },
      {
        slug: "outdoor-adventures",
        label: "Outdoor Adventures",
        description: "Hiking, paddling, cycling, wildlife viewing, and photography field notes.",
        children: [
          child("Hiking"),
          child("Trekking"),
          child("Camping"),
          child("Canoeing & Kayaking"),
          child("Mountain Biking"),
          child("Wildlife Watching"),
          child("Photography"),
          child("Scenic Drives"),
          child("Fishing"),
          child("Rock Climbing"),
        ],
      },
      {
        slug: "sightseeing-experiences",
        label: "Sightseeing & Experiences",
        description: "Gondolas, hot springs, glaciers, rail journeys, boat cruises, and tours.",
        children: [
          child("Gondola Rides"),
          child("Hot Springs"),
          child("Glacier Experiences"),
          child("Scenic Train Journeys"),
          child("Helicopter Tours"),
          child("Guided Sightseeing Tours"),
          child("Boat Cruises"),
          child("Photography Tours"),
          child("Cultural Experiences"),
        ],
      },
      {
        slug: "seasonal-activities",
        label: "Seasonal Activities",
        description: "Four-season outdoor pursuits from alpine summer trails to winter ice skating.",
        children: [
          child("Summer Activities"),
          child("Winter Activities"),
          child("Autumn & Fall Colours"),
          child("Spring Activities"),
          child("Skiing & Snowboarding"),
          child("Ice Skating"),
          child("Snowshoeing"),
          child("Northern Lights Experiences"),
        ],
      },
      {
        slug: "family-special-experiences",
        label: "Family & Special Experiences",
        description: "Kid-friendly outings, free local stops, romantic getaways, and rainy-day ideas.",
        children: [
          child("Family-Friendly Activities"),
          child("Romantic Experiences"),
          child("Honeymoon Experiences"),
          child("Things to Do with Kids"),
          child("Free Things to Do"),
          child("Indoor Activities"),
          child("Adventure Experiences"),
        ],
      },
    ],
  },
  {
    slug: "events",
    label: "Events",
    href: "/events",
    headline: "Events, Festivals & Calgary 2027",
    description:
      "City festival coverage, annual mountain cultural gatherings, and Calgary 2027 visitor planning.",
    groups: [
      {
        slug: "events-by-destination",
        label: "Events by Destination",
        description: "Seasonal calendars and visitor extension guides by host city or mountain town.",
        children: [
          child("Banff Events"),
          child("Jasper Events"),
          child("Calgary Events"),
          child("Vancouver Events"),
          child("Toronto Events"),
          child("Montreal Events"),
          child("Whistler Events"),
        ],
      },
      {
        slug: "event-categories",
        label: "Event Categories",
        description: "Browse cultural, film, culinary, winter, holiday, and outdoor event formats.",
        children: [
          child("Music Festivals"),
          child("Cultural Festivals"),
          child("Food & Wine Festivals"),
          child("Winter Festivals"),
          child("Christmas & Holiday Events"),
          child("Summer Festivals"),
          child("Sporting Events"),
          child("Outdoor Events"),
          child("Art & Film Festivals"),
          child("Local Community Events"),
        ],
      },
      {
        slug: "annual-events",
        label: "Annual Events",
        description: "Flagship recurring cultural events and seasonal mountain celebrations.",
        children: [
          child("Calgary Stampede"),
          child("Banff Centre Mountain Film and Book Festival"),
          child("Ice Magic Festival"),
          child("Canadian Music and Cultural Festivals"),
          child("Major Seasonal Celebrations"),
        ],
      },
    ],
  },
  {
    slug: "guides",
    label: "Guides",
    href: "/guides",
    headline: "Planning, Seasonal & Comparison Guides",
    description:
      "In-depth trip blueprints, shuttle rules, packing checklists, and side-by-side destination comparisons.",
    groups: [
      {
        slug: "destination-guides",
        label: "Destination Guides",
        description: "Comprehensive single-destination handbooks for Rockies parks and gateway cities.",
        children: [
          child("Complete Banff Travel Guide"),
          child("Complete Jasper Travel Guide"),
          child("Vancouver Travel Guide"),
          child("Calgary Travel Guide"),
          child("Lake Louise Travel Guide"),
          child("Canadian Rockies Travel Guide"),
        ],
      },
      {
        slug: "travel-planning-guides",
        label: "Travel Planning Guides",
        description: "Timing, multi-day itineraries, budgeting, and first-timer logistics.",
        children: [
          child("Best Time to Visit Banff"),
          child("How to Plan a Canada Trip"),
          child("Canada Travel Itineraries"),
          child("How Many Days to Spend in Banff"),
          child("Canada Travel Budget Guide"),
          child("Transportation Around Canada"),
          child("First-Time Visitor Guides"),
        ],
      },
      {
        slug: "attraction-guides",
        label: "Attraction Guides",
        description: "Deep-dive logistics for individual lakes, canyons, and scenic corridors.",
        children: [
          child("Complete Moraine Lake Visitor Guide"),
          child("Johnston Canyon Hiking Guide"),
          child("Lake Louise Visitor Guide"),
          child("Icefields Parkway Driving Guide"),
          child("Emerald Lake Travel Guide"),
        ],
      },
      {
        slug: "seasonal-guides",
        label: "Seasonal Guides",
        description: "Month-by-month weather, road access, and seasonal itineraries.",
        children: [
          child("Banff in Summer"),
          child("Banff in Winter"),
          child("Canadian Rockies in Autumn"),
          child("Winter Travel in Canada"),
          child("Summer Travel in Canada"),
        ],
      },
      {
        slug: "practical-travel-guides",
        label: "Practical Travel Guides",
        description: "Packing lists, park passes, parking rules, transit vs. car, and visitor safety.",
        children: [
          child("What to Pack for Canada"),
          child("Canada Travel Tips for International Visitors"),
          child("Visiting Canada from the USA"),
          child("Visiting Canada from the UK"),
          child("Canada Transportation Guide"),
          child("Public Transit vs Rental Cars"),
          child("National Park Pass Guides"),
          child("Travel Safety and Visitor Guidelines"),
        ],
      },
      {
        slug: "comparison-guides",
        label: "Comparison Guides",
        description: "Side-by-side trade-offs to help pick bases, seasons, and parks.",
        children: [
          child("Banff vs Jasper"),
          child("Lake Louise vs Moraine Lake"),
          child("Banff vs Canmore"),
          child("Vancouver vs Toronto"),
          child("Summer vs Winter in Banff"),
          child("Best Canadian National Parks to Visit"),
        ],
      },
    ],
  },
];

/*
 * Helpers take the tree as their first argument: the live tree is the one the admin edits in
 * Admin -> Menu (src/lib/content-store.ts getTaxonomy()); TAXONOMY_TREE above is only its seed.
 */

export function getPillar(tree: TaxonomyPillar[], slug: string): TaxonomyPillar | undefined {
  return tree.find((p) => p.slug === slug);
}

export function getGroup(
  tree: TaxonomyPillar[],
  pillarSlug: string,
  groupSlug: string,
): { pillar: TaxonomyPillar; group: TaxonomyGroup } | undefined {
  const pillar = getPillar(tree, pillarSlug);
  if (!pillar) return undefined;
  const group = pillar.groups.find((g) => g.slug === groupSlug);
  if (!group) return undefined;
  return { pillar, group };
}

export function getChildNode(
  tree: TaxonomyPillar[],
  pillarSlug: string,
  groupSlug: string,
  childSlug: string,
): { pillar: TaxonomyPillar; group: TaxonomyGroup; child: TaxonomyChildNode } | undefined {
  const found = getGroup(tree, pillarSlug, groupSlug);
  if (!found) return undefined;
  const node = found.group.children.find((c) => c.slug === childSlug);
  if (!node) return undefined;
  return { ...found, child: node };
}

export function isValidTaxonomyPlacement(
  tree: TaxonomyPillar[],
  pillarSlug: CategorySlug | string,
  groupSlug: string,
  childSlug: string,
): boolean {
  return Boolean(getChildNode(tree, pillarSlug, groupSlug, childSlug));
}

export function getAllGroupParams(tree: TaxonomyPillar[]): { pillar: CategorySlug; group: string }[] {
  return tree.flatMap((pillar) =>
    pillar.groups.map((group) => ({ pillar: pillar.slug, group: group.slug })),
  );
}
