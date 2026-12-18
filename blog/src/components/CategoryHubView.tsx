import Link from "next/link";
import { ArticleCard } from "@/components/ArticleCard";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { OfferCard } from "@/components/OfferCard";
import { SearchBar } from "@/components/SearchBar";
import { getCategoryMeta } from "@/data/categories";
import { OFFERS } from "@/data/offers";
import { getPillar } from "@/data/taxonomy";
import { articlesByCategory, publicTaxonomy } from "@/lib/article-queries";
import { getPublishedArticles, getTaxonomy } from "@/lib/content-store";
import type { CategorySlug } from "@/lib/types";

export async function CategoryHubView({
  category,
  extraNotice,
}: {
  category: CategorySlug;
  extraNotice?: { title: string; body: string };
}) {
  const meta = getCategoryMeta(category);
  const published = await getPublishedArticles();
  const pillar = getPillar(publicTaxonomy(await getTaxonomy(), published), category);
  const articles = articlesByCategory(published, category);
  const relatedOffers = OFFERS.filter((offer) => offer.category === category).slice(0, 2);

  const knownGroupSlugs = new Set(pillar?.groups.map((g) => g.slug) ?? []);
  const populatedGroups = (pillar?.groups ?? []).filter((group) =>
    articles.some((a) => a.group === group.slug),
  );
  const ungrouped = articles.filter((a) => !a.group || !knownGroupSlugs.has(a.group));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: meta.label }]} />

      <header className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
          {meta.label}
        </p>
        <h1 className="font-editorial mt-2 text-4xl leading-tight text-ink sm:text-5xl">
          {meta.headline}
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-muted sm:text-lg">
          {meta.description}
        </p>
      </header>

      <div className="mt-6 max-w-2xl">
        <SearchBar id={`search-${category}`} />
      </div>

      {pillar && (
        <nav aria-label={`${meta.label} groups`} className="mt-5 flex flex-wrap gap-2">
          {pillar.groups.map((group) => (
            <Link
              key={group.slug}
              href={`/topics/${pillar.slug}/${group.slug}`}
              className="inline-flex min-h-[40px] items-center rounded-full border border-border bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-terracotta hover:text-terracotta"
            >
              {group.label}
            </Link>
          ))}
        </nav>
      )}

      {extraNotice && (
        <div className="mt-8 rounded-xl border border-border bg-surface p-5">
          <h2 className="font-editorial text-2xl text-ink">{extraNotice.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{extraNotice.body}</p>
        </div>
      )}

      <section aria-label={`${meta.label} editorial articles`} className="mt-10 space-y-12">
        {articles.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center">
            <p className="text-base text-ink-muted">
              No articles are assigned to this section yet. Browse all guides below.
            </p>
            <Link
              href="/guides"
              className="mt-4 inline-flex min-h-[44px] items-center rounded-md bg-evergreen px-5 text-sm font-medium text-evergreen-ink"
            >
              View all guides
            </Link>
          </div>
        ) : (
          <>
            {populatedGroups.map((group) => {
              const groupArticles = articles.filter((a) => a.group === group.slug);
              return (
                <div key={group.slug} className="space-y-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
                    <h2 className="font-editorial text-3xl text-ink">{group.label}</h2>
                    <Link
                      href={`/topics/${category}/${group.slug}`}
                      className="text-sm font-medium text-terracotta hover:underline"
                    >
                      Explore {group.label} &rarr;
                    </Link>
                  </div>
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {groupArticles.map((article, idx) => (
                      <ArticleCard key={article.slug} article={article} priority={idx < 3} />
                    ))}
                  </div>
                </div>
              );
            })}

            {ungrouped.length > 0 && (
              <div className="space-y-5">
                {populatedGroups.length > 0 && (
                  <div className="border-b border-border pb-2">
                    <h2 className="font-editorial text-3xl text-ink">More in {meta.label}</h2>
                  </div>
                )}
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {ungrouped.map((article, idx) => (
                    <ArticleCard key={article.slug} article={article} priority={idx < 3} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {relatedOffers.length > 0 && (
        <section aria-labelledby="hub-partner-options" className="mt-14 space-y-4">
          <div>
            <h2 id="hub-partner-options" className="font-editorial text-3xl text-ink">
              Disclosed partner &amp; related-company options
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Commercial links are clearly labeled and kept separate from editorial rankings.
            </p>
          </div>
          <div className="space-y-4">
            {relatedOffers.map((offer) => (
              <OfferCard key={offer.id} offer={offer} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
