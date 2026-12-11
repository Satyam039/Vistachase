import type { MetadataRoute } from "next";
import { getPublishedArticles } from "@/lib/content-store";
import { DESTINATIONS } from "@/data/destinations";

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

  const destinationRoutes = DESTINATIONS.map((dest) => ({
    url: `${BASE}/destinations/${dest.slug}`,
    lastModified: new Date("2026-12-01"),
  }));

  const guideRoutes = ARTICLES.map((article) => ({
    url: `${BASE}/guides/${article.slug}`,
    lastModified: new Date(`${article.updatedAt}T12:00:00Z`),
  }));

  return [...staticRoutes, ...destinationRoutes, ...guideRoutes];
}
