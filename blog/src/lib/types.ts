export type CategorySlug =
  | "destinations"
  | "stay"
  | "eat-drink"
  | "things-to-do"
  | "events"
  | "guides";

export type DestinationSlug =
  | "banff"
  | "lake-louise"
  | "moraine-lake"
  | "canmore"
  | "jasper"
  | "yoho";

export type Season = "all-season" | "summer" | "winter" | "fall";

export interface TaxonomyChildNode {
  slug: string;
  label: string;
  /** Set in Admin -> Menu: keeps it out of the site menu even when it has posts. */
  hidden?: boolean;
}

export interface TaxonomyGroup {
  slug: string;
  label: string;
  description: string;
  children: TaxonomyChildNode[];
  /** Set in Admin -> Menu: keeps it out of the site menu even when it has posts. */
  hidden?: boolean;
}

export interface TaxonomyPillar {
  slug: CategorySlug;
  label: string;
  href: string;
  headline: string;
  description: string;
  groups: TaxonomyGroup[];
}

export interface ArticleSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  tip?: string;
  image?: {
    src: string;
    alt: string;
    caption?: string;
  };
}

export interface ArticleSource {
  label: string;
  url: string;
}

export interface Article {
  slug: string;
  title: string;
  kicker: string;
  excerpt: string;
  category: CategorySlug;
  /** Level 1 Parent Group within the Pillar */
  group?: string;
  /** Level 2 Primary Child Node within the Parent Group */
  childNode?: string;
  /** Optional sibling Level 2 Child Nodes within the same Parent Group */
  secondaryChildNodes?: string[];
  destination: DestinationSlug;
  season: Season;
  tags: string[];
  coverImage: string;
  coverAlt: string;
  publishedAt: string;
  updatedAt: string;
  readTimeMinutes: number;
  featured: boolean;
  leadStory?: boolean;
  byline: string;
  sources: ArticleSource[];
  sections: ArticleSection[];
  offerIds?: string[];
  /** Set by the admin panel. Built-in posts have no status and count as published. */
  status?: ArticleStatus;
}

export type ArticleStatus = "published" | "draft";

/** Site-wide text the admin can change in Admin → Settings. */
export interface SiteSettings {
  siteName: string;
  tagline: string;
  metaDescription: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImage: string;
  heroImageAlt: string;
  footerAbout: string;
}

export interface DestinationHub {
  slug: DestinationSlug;
  name: string;
  region: string;
  tagline: string;
  overview: string;
  bestSeason: string;
  accessNote: string;
  coverImage: string;
  coverAlt: string;
  seasonalAlert: {
    title: string;
    summary: string;
    officialLabel: string;
    officialUrl: string;
  };
  highlights: string[];
}

export type CommercialRelationship = "related-company" | "affiliate";

export interface OfferCardData {
  id: string;
  partner: string;
  relationship: CommercialRelationship;
  badgeLabel: string;
  disclosure: string;
  title: string;
  description: string;
  destination: DestinationSlug | "calgary";
  category: CategorySlug;
  ctaLabel: string;
  href: string;
  image: string;
  imageAlt: string;
}

/** The site menu as visitors see it: only entries that have published posts. */
export interface MenuChild {
  slug: string;
  label: string;
  href: string;
  count: number;
}

export interface MenuGroup extends MenuChild {
  children: MenuChild[];
}

export interface MenuPillar extends MenuChild {
  groups: MenuGroup[];
}
