import { promises as fs } from "node:fs";
import path from "node:path";
import { SEED_ARTICLES } from "@/data/articles";
import { TAXONOMY_TREE } from "@/data/taxonomy";
import type { Article, SiteSettings, TaxonomyPillar } from "@/lib/types";

/**
 * Server-only content store for the admin panel.
 *
 * Posts and site settings live in one JSON file, `content.json`, inside BLOG_DATA_DIR
 * (default: `<app folder>/storage`, which git ignores, so deploys never touch it).
 * Uploaded images go to `<BLOG_DATA_DIR>/uploads`. Until the admin saves something for the
 * first time, the built-in posts in src/data/articles.ts are served unchanged.
 */

export const DEFAULT_SETTINGS: SiteSettings = {
  siteName: "Tourism Banff",
  tagline: "Independent Rockies Travel Guide",
  metaDescription:
    "Independent editorial guides, itineraries, park logistics, and Calgary 2027 travel planning for Banff, Lake Louise, Moraine Lake, Canmore, Jasper, and Yoho.",
  heroEyebrow: "Travel guides • Local insights",
  heroTitle: "Explore beyond the ordinary.",
  heroSubtitle:
    "Independent field guides, shuttle logistics, and seasonal itineraries across Banff, Lake Louise, Canmore, Jasper, and Yoho.",
  heroImage: "/images/moraine-lake-ten-peaks.webp",
  heroImageAlt: "Moraine Lake and the Valley of the Ten Peaks in Banff National Park",
  footerAbout:
    "An independent Canadian Rockies editorial publication covering Banff, Lake Louise, Moraine Lake, Canmore, Jasper, Yoho, and Calgary 2027 trip planning.",
};

interface ContentFile {
  version: 1;
  articles: Article[];
  settings: SiteSettings;
  /** The menu tree edited in Admin -> Menu. Missing until the first menu save. */
  taxonomy?: TaxonomyPillar[];
}

export function dataDir(): string {
  return path.resolve(process.env.BLOG_DATA_DIR || path.join(process.cwd(), "storage"));
}

export function uploadsDir(): string {
  return path.join(dataDir(), "uploads");
}

function contentPath(): string {
  return path.join(dataDir(), "content.json");
}

let cache: { mtimeMs: number; content: ContentFile } | null = null;

function seedContent(): ContentFile {
  return {
    version: 1,
    articles: SEED_ARTICLES.map((a) => ({ ...a, status: "published" as const })),
    settings: { ...DEFAULT_SETTINGS },
  };
}

async function readContent(): Promise<ContentFile> {
  const file = contentPath();
  let stat;
  try {
    stat = await fs.stat(file);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return seedContent();
    throw err;
  }
  if (cache && cache.mtimeMs === stat.mtimeMs) return cache.content;
  const raw = await fs.readFile(file, "utf8");
  // A broken file must fail loudly rather than be replaced by the seed on the next save.
  const parsed = JSON.parse(raw) as ContentFile;
  if (!Array.isArray(parsed.articles)) throw new Error(`${file}: "articles" is missing`);
  const content: ContentFile = {
    version: 1,
    articles: parsed.articles,
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    ...(Array.isArray(parsed.taxonomy) ? { taxonomy: parsed.taxonomy } : {}),
  };
  cache = { mtimeMs: stat.mtimeMs, content };
  return content;
}

let writeQueue: Promise<unknown> = Promise.resolve();

/** Applies `change` to the latest content and saves it atomically, one write at a time. */
async function updateContent<T>(change: (content: ContentFile) => T): Promise<T> {
  const run = writeQueue.then(async () => {
    const content = structuredClone(await readContent());
    const result = change(content);
    await fs.mkdir(dataDir(), { recursive: true });
    const file = contentPath();
    try {
      await fs.copyFile(file, `${file}.bak`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(content, null, 2), "utf8");
    await fs.rename(tmp, file);
    cache = null;
    return result;
  });
  writeQueue = run.catch(() => undefined);
  return run;
}

export function isPublished(article: Article): boolean {
  return article.status !== "draft";
}

/* ---------- reads ---------- */

export async function getAllArticles(): Promise<Article[]> {
  const { articles } = await readContent();
  return [...articles].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getPublishedArticles(): Promise<Article[]> {
  return (await getAllArticles()).filter(isPublished);
}

export async function getArticle(slug: string): Promise<Article | undefined> {
  const { articles } = await readContent();
  return articles.find((a) => a.slug === slug);
}

export async function getPublishedArticle(slug: string): Promise<Article | undefined> {
  const article = await getArticle(slug);
  return article && isPublished(article) ? article : undefined;
}

export async function getSettings(): Promise<SiteSettings> {
  return (await readContent()).settings;
}

/**
 * The live menu tree (pillar -> group -> child). The six pillars are fixed because each has
 * its own page; groups and children are whatever the admin last saved in Admin -> Menu.
 */
export async function getTaxonomy(): Promise<TaxonomyPillar[]> {
  const stored = (await readContent()).taxonomy;
  if (!stored) return TAXONOMY_TREE;
  return TAXONOMY_TREE.map((seed) => {
    const saved = stored.find((p) => p.slug === seed.slug);
    return saved ? { ...seed, label: saved.label || seed.label, groups: saved.groups ?? [] } : seed;
  });
}

/* ---------- writes (admin only; callers must check the session) ---------- */

export class ContentError extends Error {}

/** Creates a post, or replaces the post at `originalSlug` (which may rename it). */
export async function saveArticle(article: Article, originalSlug?: string): Promise<void> {
  await updateContent((content) => {
    const clash = content.articles.find(
      (a) => a.slug === article.slug && a.slug !== originalSlug,
    );
    if (clash) throw new ContentError(`Another post already uses the address "${article.slug}".`);
    if (article.leadStory) {
      for (const a of content.articles) a.leadStory = false;
    }
    const index = originalSlug ? content.articles.findIndex((a) => a.slug === originalSlug) : -1;
    if (originalSlug && index === -1) throw new ContentError("That post no longer exists.");
    if (index >= 0) content.articles[index] = article;
    else content.articles.unshift(article);
  });
}

export async function deleteArticle(slug: string): Promise<void> {
  await updateContent((content) => {
    content.articles = content.articles.filter((a) => a.slug !== slug);
  });
}

export async function setArticleStatus(slug: string, status: Article["status"]): Promise<void> {
  await updateContent((content) => {
    const article = content.articles.find((a) => a.slug === slug);
    if (!article) throw new ContentError("That post no longer exists.");
    article.status = status;
  });
}

export async function saveTaxonomy(tree: TaxonomyPillar[]): Promise<void> {
  await updateContent((content) => {
    content.taxonomy = tree;
  });
}

export async function saveSettings(settings: SiteSettings): Promise<void> {
  await updateContent((content) => {
    content.settings = settings;
  });
}
