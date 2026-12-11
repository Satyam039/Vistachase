import Link from "next/link";
import { ArticleCard } from "@/components/ArticleCard";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { OfferCard } from "@/components/OfferCard";
import { SearchBar } from "@/components/SearchBar";
import { getCategoryMeta } from "@/data/categories";
import { OFFERS } from "@/data/offers";
import { articlesByCategory } from "@/lib/article-queries";
import { getPublishedArticles } from "@/lib/content-store";
import type { CategorySlug } from "@/lib/types";

export async function CategoryHubView({
  category,
  extraNotice,
}: {
  category: CategorySlug;
  extraNotice?: { title: string; body: string };
}) {
  const meta = getCategoryMeta(category);
  const articles = articlesByCategory(await getPublishedArticles(), category);
  const relatedOffers = OFFERS.filter((offer) => offer.category === category).slice(0, 2);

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

      {extraNotice && (
        <div className="mt-8 rounded-xl border border-border bg-surface p-5">
          <h2 className="font-editorial text-2xl text-ink">{extraNotice.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{extraNotice.body}</p>
        </div>
      )}

      <section aria-label={`${meta.label} editorial articles`} className="mt-10">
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
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((article, idx) => (
              <ArticleCard key={article.slug} article={article} priority={idx < 3} />
            ))}
          </div>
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
