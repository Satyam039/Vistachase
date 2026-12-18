import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { ArticleCard } from "@/components/ArticleCard";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { getAllGroupParams, getGroup } from "@/data/taxonomy";
import { articleMatchesChild, filterArticles, toCardArticle } from "@/lib/article-queries";
import { getPublishedArticles, getTaxonomy } from "@/lib/content-store";

export const dynamic = "force-dynamic";

export async function generateStaticParams() {
  return getAllGroupParams(await getTaxonomy());
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ pillar: string; group: string }>;
}): Promise<Metadata> {
  const { pillar, group } = await params;
  const entry = getGroup(await getTaxonomy(), pillar, group);
  if (!entry) return {};
  return {
    title: `${entry.group.label} — ${entry.pillar.label}`,
    description: entry.group.description,
    alternates: { canonical: `/topics/${entry.pillar.slug}/${entry.group.slug}` },
  };
}

export default async function TopicGroupHubPage({
  params,
  searchParams,
}: {
  params: Promise<{ pillar: string; group: string }>;
  searchParams: Promise<{ child?: string }>;
}) {
  const { pillar, group } = await params;
  const { child: selectedChildParam } = await searchParams;
  const entry = getGroup(await getTaxonomy(), pillar, group);
  if (!entry) notFound();

  const published = await getPublishedArticles();
  const allGroupPosts = filterArticles(published, {
    category: entry.pillar.slug,
    group: entry.group.slug,
  }).map(toCardArticle);

  const activeChildNode = selectedChildParam
    ? entry.group.children.find((c) => c.slug === selectedChildParam)
    : undefined;

  const visiblePosts = activeChildNode
    ? allGroupPosts.filter((post) => articleMatchesChild(post, activeChildNode.slug))
    : allGroupPosts;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: entry.pillar.label, href: entry.pillar.href },
          ...(activeChildNode
            ? [
                {
                  label: entry.group.label,
                  href: `/topics/${entry.pillar.slug}/${entry.group.slug}`,
                },
                { label: activeChildNode.label },
              ]
            : [{ label: entry.group.label }]),
        ]}
      />

      <header className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
          {entry.pillar.label} &rsaquo; {entry.group.label}
        </p>
        <h1 className="font-editorial mt-2 text-4xl leading-tight text-ink sm:text-5xl">
          {activeChildNode ? activeChildNode.label : entry.group.label}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-ink-muted sm:text-lg">
          {entry.group.description}
        </p>
      </header>

      {/* Level 2 Child Node Filter Chips */}
      <section aria-label={`Topics inside ${entry.group.label}`} className="mt-8">
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/topics/${entry.pillar.slug}/${entry.group.slug}`}
            aria-current={!activeChildNode ? "page" : undefined}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
              !activeChildNode
                ? "border-evergreen bg-evergreen text-evergreen-ink"
                : "border-border bg-surface text-ink hover:border-terracotta"
            }`}
          >
            All ({allGroupPosts.length})
          </Link>

          {entry.group.children
            .filter((node) => !node.hidden && allGroupPosts.some((p) => articleMatchesChild(p, node.slug)))
            .map((node) => {
            const count = allGroupPosts.filter((p) => articleMatchesChild(p, node.slug)).length;
            const active = activeChildNode?.slug === node.slug;
            return (
              <Link
                key={node.slug}
                href={`/topics/${entry.pillar.slug}/${entry.group.slug}?child=${node.slug}`}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors ${
                  active
                    ? "border-evergreen bg-evergreen font-medium text-evergreen-ink"
                    : "border-border bg-surface text-ink hover:border-terracotta"
                }`}
              >
                <span>{node.label}</span>
                <span className="text-xs opacity-75">({count})</span>
              </Link>
            );
          })}
        </div>
      </section>

      <section aria-label="Group guides" className="mt-10">
        {visiblePosts.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface px-6 py-12 text-center">
            <h2 className="font-editorial text-3xl text-ink">
              No guides published for{" "}
              {activeChildNode ? activeChildNode.label : entry.group.label} yet
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm text-ink-muted">
              Browse other topics in {entry.group.label} or return to {entry.pillar.label}.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href={entry.pillar.href}
                className="inline-flex min-h-[44px] items-center rounded-md bg-evergreen px-5 text-sm font-medium text-evergreen-ink"
              >
                Explore all {entry.pillar.label}
              </Link>
              {activeChildNode && (
                <Link
                  href={`/topics/${entry.pillar.slug}/${entry.group.slug}`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink"
                >
                  View all in {entry.group.label}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visiblePosts.map((article, idx) => (
              <ArticleCard key={article.slug} article={article} priority={idx < 3} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
