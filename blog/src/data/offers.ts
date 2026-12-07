import type { OfferCardData } from "@/lib/types";

export const OFFERS: OfferCardData[] = [
  {
    id: "vistachase-moraine-sunrise",
    partner: "Vista Chase",
    relationship: "related-company",
    badgeLabel: "Related Company",
    disclosure:
      "Vista Chase is an affiliated tour operator. We link to relevant direct options alongside public Parks Canada transit.",
    title: "Small-Group & Private Moraine Lake + Lake Louise Access",
    description:
      "Commercial shuttle and small-group departure options for travelers who prefer guaranteed dawn or daytime access without navigating Parks Canada shuttle queues.",
    destination: "moraine-lake",
    category: "things-to-do",
    ctaLabel: "Check Vista Chase tours",
    href: "https://vistachase.com/shared-tours",
    image: "/images/moraine-lake-reflection.webp",
    imageAlt: "Moraine Lake reflecting the Valley of the Ten Peaks at dawn",
  },
  {
    id: "banff-elite-private-charter",
    partner: "Banff Elite",
    relationship: "related-company",
    badgeLabel: "Related Company",
    disclosure:
      "Banff Elite is a related private-charter brand. Editorial coverage of routes and viewpoints remains independent of commercial links.",
    title: "Private Rockies & Icefields Parkway Custom Charters",
    description:
      "Door-to-door private vehicle itineraries tailored for families, photographers, and post-conference groups travelling between Calgary, Banff, and Jasper.",
    destination: "banff",
    category: "guides",
    ctaLabel: "Explore Banff Elite charters",
    href: "https://vistachase.com/private-tours",
    image: "/images/icefields-parkway.webp",
    imageAlt: "Snow-dusted peaks above the Icefields Parkway corridor",
  },
  {
    id: "pursuit-banff-gondola",
    partner: "Pursuit",
    relationship: "affiliate",
    badgeLabel: "Affiliate",
    disclosure:
      "Affiliate link: Tourism Banff may earn a commission at no extra cost to you if you book through this partner.",
    title: "Banff Gondola — Sulphur Mountain Summit",
    description:
      "Eight-minute enclosed gondola ascent to the Sulphur Mountain boardwalk, interpretive center, and panoramic Bow Valley viewpoint.",
    destination: "banff",
    category: "things-to-do",
    ctaLabel: "View official Pursuit partner",
    href: "https://www.banffjaspercollection.com/attractions/banff-gondola/",
    image: "/images/banff-gondola-sulphur.webp",
    imageAlt: "View along the Sulphur Mountain boardwalk above Banff",
  },
  {
    id: "viator-banff-experiences",
    partner: "Viator",
    relationship: "affiliate",
    badgeLabel: "Affiliate",
    disclosure:
      "Affiliate link: We may earn a commission on eligible bookings. Availability and live rates are shown directly on the partner site.",
    title: "Guided Canyon Walks, Winter Ice Walks & Wildlife Tours",
    description:
      "Compare third-party guided day trips across Johnston Canyon, Yoho National Park, and the Bow Valley directly with vetted operators.",
    destination: "banff",
    category: "things-to-do",
    ctaLabel: "Browse Banff experiences",
    href: "https://www.viator.com/Banff/d611-ttd",
    image: "/images/johnston-canyon.webp",
    imageAlt: "Walkway and cascading water inside Johnston Canyon",
  },
];

export function getOffersByIds(ids?: string[]): OfferCardData[] {
  if (!ids || ids.length === 0) return [];
  const map = new Map(OFFERS.map((offer) => [offer.id, offer]));
  return ids.map((id) => map.get(id)).filter((item): item is OfferCardData => Boolean(item));
}
