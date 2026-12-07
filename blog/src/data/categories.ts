import type { CategorySlug } from "@/lib/types";

export interface CategoryMeta {
  slug: CategorySlug;
  label: string;
  href: string;
  headline: string;
  description: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    slug: "destinations",
    label: "Destinations",
    href: "/destinations",
    headline: "Towns, Lakes & Parks",
    description:
      "Regional orientation guides for Banff, Lake Louise, Moraine Lake, Canmore, Jasper, and Yoho National Park.",
  },
  {
    slug: "stay",
    label: "Stay",
    href: "/stay",
    headline: "Where to Stay in the Bow Valley",
    description:
      "Honest neighborhood comparisons, railway-era hotel guides, and base-town trade-offs between Banff, Lake Louise, and Canmore.",
  },
  {
    slug: "eat-drink",
    label: "Eat & Drink",
    href: "/eat-drink",
    headline: "Mountain Dining, Coffee & Breweries",
    description:
      "Where to grab early trailhead espresso, historic teahouse lunch, and relaxed Bow Valley dinner without tourist traps.",
  },
  {
    slug: "things-to-do",
    label: "Things to Do",
    href: "/things-to-do",
    headline: "Trails, Scenic Drives & Experiences",
    description:
      "Hikes, glacial lakes, winter ice walks, gondolas, and transparent comparisons of shuttles versus guided trips.",
  },
  {
    slug: "events",
    label: "Events",
    href: "/events",
    headline: "Events & Calgary 2027 Planning",
    description:
      "Seasonal Rockies festivals and pre/post-conference travel guides for Calgary 2027 visitors heading into the mountains.",
  },
  {
    slug: "guides",
    label: "Guides",
    href: "/guides",
    headline: "Trip-Planning Guides & Itineraries",
    description:
      "Park passes, Moraine Lake shuttle logistics, packing checklists, and multi-day Canadian Rockies routes.",
  },
];

export function getCategoryMeta(slug: CategorySlug): CategoryMeta {
  return CATEGORIES.find((c) => c.slug === slug) ?? CATEGORIES[5];
}
