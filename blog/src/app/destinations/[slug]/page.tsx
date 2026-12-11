import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { ArticleCard } from "@/components/ArticleCard";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { OfferCard } from "@/components/OfferCard";
import { articlesByDestination } from "@/lib/article-queries";
import { getPublishedArticles } from "@/lib/content-store";
import { DESTINATIONS, getDestination } from "@/data/destinations";
import { OFFERS } from "@/data/offers";

export function generateStaticParams() {
  return DESTINATIONS.map((dest) => ({ slug: dest.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const dest = getDestination(slug);
  if (!dest) return {};
  return {
    title: `${dest.name} Travel Guides & Park Logistics`,
    description: dest.overview,
    alternates: { canonical: `/destinations/${dest.slug}` },
  };
}

export default async function DestinationHubPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const dest = getDestination(slug);
  if (!dest) notFound();

  const articles = articlesByDestination(await getPublishedArticles(), dest.slug);
  const offers = OFFERS.filter((o) => o.destination === dest.slug).slice(0, 2);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Destinations", href: "/destinations" },
          { label: dest.name },
        ]}
      />

      <header className="grid gap-8 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-6">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
            {dest.region}
          </p>
          <h1 className="font-editorial mt-2 text-4xl leading-tight text-ink sm:text-5xl lg:text-6xl">
            {dest.name}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-ink-muted sm:text-lg">
            {dest.overview}
          </p>

          <dl className="mt-6 grid gap-4 rounded-xl border border-border bg-surface p-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-semibold text-ink">Best seasonal window</dt>
              <dd className="mt-1 text-ink-muted">{dest.bestSeason}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Access &amp; passes</dt>
              <dd className="mt-1 text-ink-muted">{dest.accessNote}</dd>
            </div>
          </dl>
        </div>

        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border bg-surface-muted lg:col-span-6">
          <Image
            src={dest.coverImage}
            alt={dest.coverAlt}
            fill
            priority
            sizes="(min-width: 1024px) 48vw, 100vw"
            className="object-cover"
          />
        </div>
      </header>

      {/* Seasonal Notice + Highlights */}
      <div className="mt-10 grid gap-6 lg:grid-cols-12">
        <aside className="rounded-xl border border-l-4 border-border border-l-terracotta bg-surface p-5 lg:col-span-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terracotta">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            Seasonal Notice
          </div>
          <h2 className="font-editorial mt-2 text-2xl text-ink">{dest.seasonalAlert.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            {dest.seasonalAlert.summary}
          </p>
          <a
            href={dest.seasonalAlert.officialUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-terracotta hover:underline"
          >
            {dest.seasonalAlert.officialLabel}
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </aside>

        <section
          aria-labelledby="dest-highlights"
          className="rounded-xl border border-border bg-surface p-5 lg:col-span-7"
        >
          <h2 id="dest-highlights" className="font-editorial text-2xl text-ink">
            Key Areas &amp; Highlights in {dest.name}
          </h2>
          <ul className="mt-3 grid gap-2.5 text-sm text-ink-muted sm:grid-cols-2">
            {dest.highlights.map((item) => (
              <li key={item} className="rounded-md bg-canvas px-3.5 py-2.5 text-ink">
                {item}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Curated Guides for this Destination */}
      <section aria-labelledby="dest-guides" className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="dest-guides" className="font-editorial text-3xl text-ink">
            {dest.name} Editorial Guides
          </h2>
          <Link
            href={`/guides?destination=${dest.slug}`}
            className="inline-flex min-h-[44px] items-center text-sm font-medium text-terracotta hover:underline"
          >
            Filter in archive &rarr;
          </Link>
        </div>

        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {articles.map((article) => (
            <ArticleCard key={article.slug} article={article} />
          ))}
        </div>
      </section>

      {offers.length > 0 && (
        <section aria-labelledby="dest-offers" className="mt-12 space-y-4">
          <h2 id="dest-offers" className="font-editorial text-2xl text-ink">
            Disclosed Partner &amp; Related-Company Options
          </h2>
          {offers.map((offer) => (
            <OfferCard key={offer.id} offer={offer} />
          ))}
        </section>
      )}
    </div>
  );
}
