import type { MetadataRoute } from "next";
import { getPublishedArticles, getTaxonomy } from "@/lib/content-store";
import { DESTINATIONS } from "@/data/destinations";
import { getAllGroupParams } from "@/data/taxonomy";

const BASE = "https://tourismbanff.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const ARTICLES = await getPublishedArticles();
  const staticRoutes = [
    "",
    "/destinations",
    "/stay",
    "/eat-drink",
    "/things-to-do",
    "/events",
    "/events/calgary/2027",
    "/guides",
    "/editorial-policy",
  ].map((path) => ({
    url: `${BASE}${path}`,
    lastModified: new Date("2026-12-01"),
  }));

  const published = await getPublishedArticles();
  const groupRoutes = getAllGroupParams(await getTaxonomy())
    .filter(({ pillar, group }) => published.some((a) => a.category === pillar && a.group === group))
    .map(({ pillar, group }) => ({
    url: `${BASE}/topics/${pillar}/${group}`,
    lastModified: new Date("2026-12-01"),
  }));

  const destinationRoutes = DESTINATIONS.map((dest) => ({
    url: `${BASE}/destinations/${dest.slug}`,
    lastModified: new Date("2026-12-01"),
  }));

  const guideRoutes = ARTICLES.map((article) => ({
    url: `${BASE}/guides/${article.slug}`,
    lastModified: new Date(`${article.updatedAt}T12:00:00Z`),
  }));

  return [...staticRoutes, ...groupRoutes, ...destinationRoutes, ...guideRoutes];
}
