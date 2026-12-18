import { CATEGORIES } from "@/data/categories";
import { DESTINATIONS } from "@/data/destinations";
import { OFFERS } from "@/data/offers";
import { getGroup, getPillar } from "@/data/taxonomy";
import type {
  Article,
  ArticleSection,
  CategorySlug,
  DestinationSlug,
  Season,
  SiteSettings,
} from "@/lib/types";

/** Turns what the admin form sent into a clean post, or throws with a message for the admin. */

export class ValidationError extends Error {}

export const SEASONS: { value: Season; label: string }[] = [
  { value: "all-season", label: "Year-round" },
  { value: "summer", label: "Summer" },
  { value: "fall", label: "Fall / Larch" },
  { value: "winter", label: "Winter" },
];

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Pictures must be on this server: the site's own images or admin uploads. */
const IMAGE_RE = /^\/(images|uploads)\/[A-Za-z0-9._-]+\.(webp|jpe?g|png|avif|gif)$/;

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90)
    .replace(/-+$/g, "");
}

function text(value: unknown, label: string, { max = 300, required = true } = {}): string {
  const s = typeof value === "string" ? value.replace(/\r\n/g, "\n").trim() : "";
  if (required && !s) throw new ValidationError(`${label} is required.`);
  if (s.length > max) throw new ValidationError(`${label} is too long (max ${max} characters).`);
  return s;
}

function textList(value: unknown, label: string, max = 4000): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v, i) => text(v, `${label} ${i + 1}`, { max, required: false }))
    .filter(Boolean);
}

export function imagePath(value: unknown, label: string, required = true): string {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s && !required) return "";
  if (!IMAGE_RE.test(s)) throw new ValidationError(`${label}: choose a picture from the library.`);
  return s;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  throw new ValidationError(`${label}: choose one of the options.`);
}

function httpUrl(value: unknown, label: string): string {
  const s = text(value, label, { max: 500 });
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    throw new ValidationError(`${label}: "${s}" is not a web address.`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ValidationError(`${label}: the address must start with https://`);
  }
  return url.toString();
}

function countWords(article: Article): number {
  const parts = [
    article.excerpt,
    ...article.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? []), s.tip ?? ""]),
  ];
  return parts.join(" ").split(/\s+/).filter(Boolean).length;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function parseArticle(input: unknown): Article {
  if (!input || typeof input !== "object") throw new ValidationError("Nothing was sent.");
  const raw = input as Record<string, unknown>;

  const title = text(raw.title, "Title", { max: 160 });
  const slug = text(raw.slug, "Web address", { max: 100 }) || slugify(title);
  if (!SLUG_RE.test(slug)) {
    throw new ValidationError(
      "Web address may only use small letters, numbers and single dashes (for example: lake-louise-guide).",
    );
  }

  const publishedAt = text(raw.publishedAt, "Publish date", { max: 10 });
  if (!DATE_RE.test(publishedAt) || Number.isNaN(Date.parse(publishedAt))) {
    throw new ValidationError("Publish date is not a valid date.");
  }

  const rawSections = Array.isArray(raw.sections) ? raw.sections : [];
  if (rawSections.length === 0) throw new ValidationError("Add at least one section with text.");
  if (rawSections.length > 40) throw new ValidationError("A post can have at most 40 sections.");
  const usedIds = new Set<string>();
  const sections: ArticleSection[] = rawSections.map((value, index) => {
    const s = (value ?? {}) as Record<string, unknown>;
    const n = index + 1;
    const heading = text(s.heading, `Section ${n} heading`, { max: 200 });
    const paragraphs = textList(s.paragraphs, `Section ${n} paragraph`);
    if (paragraphs.length === 0) throw new ValidationError(`Section ${n} needs some text.`);
    let id = slugify(heading) || `section-${n}`;
    while (usedIds.has(id)) id = `${id}-${n}`;
    usedIds.add(id);
    const section: ArticleSection = { id, heading, paragraphs };
    const bullets = textList(s.bullets, `Section ${n} bullet`, 1000);
    if (bullets.length) section.bullets = bullets;
    const tip = text(s.tip, `Section ${n} tip`, { max: 1000, required: false });
    if (tip) section.tip = tip;
    const img = (s.image ?? {}) as Record<string, unknown>;
    const src = imagePath(img.src, `Section ${n} picture`, false);
    if (src) {
      section.image = {
        src,
        alt: text(img.alt, `Section ${n} picture description`, { max: 200 }),
      };
      const caption = text(img.caption, `Section ${n} caption`, { max: 300, required: false });
      if (caption) section.image.caption = caption;
    }
    return section;
  });

  const rawSources = Array.isArray(raw.sources) ? raw.sources : [];
  const sources = rawSources
    .map((value, i) => {
      const s = (value ?? {}) as Record<string, unknown>;
      const label = text(s.label, `Source ${i + 1} name`, { max: 200, required: false });
      const url = typeof s.url === "string" ? s.url.trim() : "";
      if (!label && !url) return null;
      return { label: label || url, url: httpUrl(url, `Source ${i + 1} address`) };
    })
    .filter((s): s is { label: string; url: string } => s !== null);

  const tags = (Array.isArray(raw.tags) ? raw.tags : [])
    .map((t) => (typeof t === "string" ? slugify(t) : ""))
    .filter(Boolean)
    .slice(0, 20);

  const offerIds = (Array.isArray(raw.offerIds) ? raw.offerIds : []).filter(
    (id): id is string => typeof id === "string" && OFFERS.some((o) => o.id === id),
  );

  const category = oneOf<CategorySlug>(raw.category, CATEGORIES.map((c) => c.slug), "Section");
  const pillar = getPillar(category);
  let groupSlug: string | undefined;
  let childSlug: string | undefined;
  let secondaryChildNodes: string[] = [];

  if (pillar) {
    const rawGroup = typeof raw.group === "string" ? raw.group.trim() : "";
    const groupEntry = rawGroup ? getGroup(category, rawGroup) : undefined;
    if (rawGroup && !groupEntry) {
      throw new ValidationError("Parent Group does not belong to the chosen Section.");
    }
    const resolvedGroup = groupEntry?.group ?? pillar.groups[0];
    groupSlug = resolvedGroup.slug;

    const rawChild = typeof raw.childNode === "string" ? raw.childNode.trim() : "";
    const validChildren = new Set(resolvedGroup.children.map((c) => c.slug));
    if (rawChild && !validChildren.has(rawChild)) {
      throw new ValidationError("Child Node does not belong to the chosen Parent Group.");
    }
    childSlug = rawChild || resolvedGroup.children[0].slug;
    secondaryChildNodes = (Array.isArray(raw.secondaryChildNodes) ? raw.secondaryChildNodes : [])
      .filter((c): c is string => typeof c === "string" && c !== childSlug && validChildren.has(c));
  }

  const article: Article = {
    slug,
    title,
    kicker: text(raw.kicker, "Label above the title", { max: 60 }),
    excerpt: text(raw.excerpt, "Short summary", { max: 400 }),
    category,
    ...(groupSlug ? { group: groupSlug } : {}),
    ...(childSlug ? { childNode: childSlug } : {}),
    ...(secondaryChildNodes.length > 0 ? { secondaryChildNodes } : {}),
    destination: oneOf<DestinationSlug>(
      raw.destination,
      DESTINATIONS.map((d) => d.slug),
      "Destination",
    ),
    season: oneOf<Season>(raw.season, SEASONS.map((s) => s.value), "Season"),
    tags,
    coverImage: imagePath(raw.coverImage, "Cover picture"),
    coverAlt: text(raw.coverAlt, "Cover picture description", { max: 200 }),
    publishedAt,
    updatedAt: today(),
    readTimeMinutes: 1,
    featured: raw.featured === true,
    leadStory: raw.leadStory === true,
    byline: text(raw.byline, "Byline", { max: 80 }),
    sources,
    sections,
    status: raw.status === "published" ? "published" : "draft",
  };
  if (offerIds.length) article.offerIds = offerIds;
  if (article.updatedAt < article.publishedAt) article.updatedAt = article.publishedAt;
  article.readTimeMinutes = Math.max(1, Math.round(countWords(article) / 220));
  return article;
}

export function parseSettings(input: Record<string, unknown>): SiteSettings {
  return {
    siteName: text(input.siteName, "Site name", { max: 60 }),
    tagline: text(input.tagline, "Tagline", { max: 80, required: false }),
    metaDescription: text(input.metaDescription, "Search engine description", { max: 300 }),
    heroEyebrow: text(input.heroEyebrow, "Small line above the headline", { max: 80, required: false }),
    heroTitle: text(input.heroTitle, "Home headline", { max: 120 }),
    heroSubtitle: text(input.heroSubtitle, "Home sub-headline", { max: 300, required: false }),
    heroImage: imagePath(input.heroImage, "Home picture"),
    heroImageAlt: text(input.heroImageAlt, "Home picture description", { max: 200 }),
    footerAbout: text(input.footerAbout, "Footer text", { max: 500 }),
  };
}
