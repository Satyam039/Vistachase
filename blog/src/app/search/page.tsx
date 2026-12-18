import { Suspense } from "react";
import type { Metadata } from "next";
import { ArticleGridSkeleton } from "@/components/ArticleGridSkeleton";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { GuideFilterClient } from "@/components/GuideFilterClient";
import { toCardArticle, publicTaxonomy } from "@/lib/article-queries";
import { getPublishedArticles, getTaxonomy } from "@/lib/content-store";

export const metadata: Metadata = {
  title: "Search Guides & Destinations",
  description:
    "Search across all Banff, Lake Louise, Moraine Lake, Canmore, Jasper, Yoho, and Calgary 2027 travel guides.",
  alternates: { canonical: "/search" },
  robots: { index: false, follow: true },
};

export default async function SearchPage() {
  const articles = await getPublishedArticles();
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Search" }]} />

      <header className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
          Search
        </p>
        <h1 className="font-editorial mt-2 text-4xl leading-tight text-ink sm:text-5xl">
          Search Rockies Travel Guides
        </h1>
        <p className="mt-3 text-base leading-relaxed text-ink-muted">
          Filter by keyword, topic, destination, or season.
        </p>
      </header>

      <div className="mt-8">
        <Suspense fallback={<ArticleGridSkeleton count={6} />}>
          <GuideFilterClient articles={articles.map(toCardArticle)} taxonomy={publicTaxonomy(await getTaxonomy(), articles)} />
        </Suspense>
      </div>
    </div>
  );
}
