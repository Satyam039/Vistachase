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
  TaxonomyPillar,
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

export function parseArticle(input: unknown, taxonomy: TaxonomyPillar[]): Article {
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
  const pillar = getPillar(taxonomy, category);
  let groupSlug: string | undefined;
  let childSlug: string | undefined;
  let secondaryChildNodes: string[] = [];

  if (pillar) {
    const rawGroup = typeof raw.group === "string" ? raw.group.trim() : "";
    const groupEntry = rawGroup ? getGroup(taxonomy, category, rawGroup) : undefined;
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

/**
 * Checks the menu tree sent from Admin -> Menu. The six pillars stay fixed (each has its own
 * page); their groups and children can be renamed, added, removed, reordered or hidden.
 * Slugs never change on rename, so existing posts stay linked. A group or child that still
 * has posts (drafts included) can't be removed.
 */
export function parseTaxonomy(
  input: unknown,
  current: TaxonomyPillar[],
  articles: Article[],
): TaxonomyPillar[] {
  if (!Array.isArray(input)) throw new ValidationError("Nothing was sent.");
  const uniqueSlug = (wanted: string, label: string, used: Set<string>) => {
    let base = SLUG_RE.test(wanted) ? wanted : slugify(label);
    if (!base) base = "item";
    let slug = base;
    for (let n = 2; used.has(slug); n += 1) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  };

  const tree = current.map((pillar) => {
    const raw = (input.find((p) => p && (p as { slug?: unknown }).slug === pillar.slug) ?? {}) as Record<
      string,
      unknown
    >;
    const rawGroups = Array.isArray(raw.groups) ? raw.groups : [];
    if (rawGroups.length === 0) {
      throw new ValidationError(`${pillar.label} needs at least one group.`);
    }
    if (rawGroups.length > 60) throw new ValidationError(`${pillar.label} has too many groups (max 60).`);
    const groupSlugs = new Set<string>();
    const groups = rawGroups.map((value) => {
      const g = (value ?? {}) as Record<string, unknown>;
      const label = text(g.label, `A group name in ${pillar.label}`, { max: 80 });
      const slug = uniqueSlug(typeof g.slug === "string" ? g.slug : "", label, groupSlugs);
      const rawChildren = Array.isArray(g.children) ? g.children : [];
      if (rawChildren.length === 0) {
        throw new ValidationError(`"${label}" needs at least one item under it.`);
      }
      if (rawChildren.length > 80) throw new ValidationError(`"${label}" has too many items (max 80).`);
      const childSlugs = new Set<string>();
      const children = rawChildren.map((cv) => {
        const c = (cv ?? {}) as Record<string, unknown>;
        const childLabel = text(c.label, `An item name under "${label}"`, { max: 80 });
        return {
          slug: uniqueSlug(typeof c.slug === "string" ? c.slug : "", childLabel, childSlugs),
          label: childLabel,
          ...(c.hidden === true ? { hidden: true } : {}),
        };
      });
      return {
        slug,
        label,
        description: text(g.description, `Description of "${label}"`, { max: 300, required: false }),
        children,
        ...(g.hidden === true ? { hidden: true } : {}),
      };
    });
    return {
      ...pillar,
      label: text(raw.label, `Name of ${pillar.label}`, { max: 40, required: false }) || pillar.label,
      groups,
    };
  });

  for (const article of articles) {
    if (!article.group) continue;
    const pillar = tree.find((p) => p.slug === article.category);
    const oldGroup = current
      .find((p) => p.slug === article.category)
      ?.groups.find((g) => g.slug === article.group);
    const group = pillar?.groups.find((g) => g.slug === article.group);
    if (!group) {
      throw new ValidationError(
        `"${oldGroup?.label ?? article.group}" still has posts (for example "${article.title}"). Move those posts to another group first.`,
      );
    }
    for (const childSlug of [article.childNode, ...(article.secondaryChildNodes ?? [])]) {
      if (!childSlug || group.children.some((c) => c.slug === childSlug)) continue;
      const oldChild = oldGroup?.children.find((c) => c.slug === childSlug);
      throw new ValidationError(
        `"${oldChild?.label ?? childSlug}" still has posts (for example "${article.title}"). Move those posts first.`,
      );
    }
  }
  return tree;
}
