import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArticleGridSkeleton } from "@/components/ArticleGridSkeleton";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { GuideFilterClient } from "@/components/GuideFilterClient";
import { getPillar } from "@/data/taxonomy";
import { toCardArticle, publicTaxonomy } from "@/lib/article-queries";
import { getPublishedArticles, getTaxonomy } from "@/lib/content-store";

export const metadata: Metadata = {
  title: "Guides & Travel Blog",
  description:
    "Browse all Banff, Lake Louise, Moraine Lake, Canmore, Jasper, and Yoho editorial guides by destination, season, and topic.",
  alternates: { canonical: "/guides" },
};

export default async function GuidesIndexPage() {
  const articles = await getPublishedArticles();
  const taxonomy = publicTaxonomy(await getTaxonomy(), articles);
  const pillar = getPillar(taxonomy, "guides");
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

      {pillar && (
        <nav aria-label="Guide groups" className="mt-5 flex flex-wrap gap-2">
          {pillar.groups.map((group) => (
            <Link
              key={group.slug}
              href={`/topics/guides/${group.slug}`}
              className="inline-flex min-h-[40px] items-center rounded-full border border-border bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-terracotta hover:text-terracotta"
            >
              {group.label}
            </Link>
          ))}
        </nav>
      )}

      <div className="mt-8">
        <Suspense fallback={<ArticleGridSkeleton count={6} />}>
          <GuideFilterClient articles={articles.map(toCardArticle)} taxonomy={taxonomy} />
        </Suspense>
      </div>
    </div>
  );
}
