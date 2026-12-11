import { Suspense } from "react";
import type { Metadata } from "next";
import { ArticleGridSkeleton } from "@/components/ArticleGridSkeleton";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { GuideFilterClient } from "@/components/GuideFilterClient";
import { toCardArticle } from "@/lib/article-queries";
import { getPublishedArticles } from "@/lib/content-store";

export const metadata: Metadata = {
  title: "Guides & Travel Blog",
  description:
    "Browse all Banff, Lake Louise, Moraine Lake, Canmore, Jasper, and Yoho editorial guides by destination, season, and topic.",
  alternates: { canonical: "/guides" },
};

export default async function GuidesIndexPage() {
  const articles = await getPublishedArticles();
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Guides" }]} />

      <header className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
          Editorial Archive
        </p>
        <h1 className="font-editorial mt-2 text-4xl leading-tight text-ink sm:text-5xl">
          Banff &amp; Canadian Rockies Guides
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-muted sm:text-lg">
          Filter field-checked itineraries, shuttle logistics, hotel comparisons, dining notes, and
          seasonal guides across the Rockies.
        </p>
      </header>

      <div className="mt-8">
        <Suspense fallback={<ArticleGridSkeleton count={6} />}>
          <GuideFilterClient articles={articles.map(toCardArticle)} />
        </Suspense>
      </div>
    </div>
  );
}
