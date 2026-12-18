import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { SearchBar } from "@/components/SearchBar";
import { DESTINATIONS } from "@/data/destinations";
import { getPillar } from "@/data/taxonomy";
import { articlesByDestination, publicTaxonomy } from "@/lib/article-queries";
import { getPublishedArticles, getTaxonomy } from "@/lib/content-store";

export const metadata: Metadata = {
  title: "Destinations — Parks, Lakes & Mountain Towns",
  description:
    "Explore independent planning hubs for Banff, Lake Louise, Moraine Lake, Canmore, Jasper, and Yoho National Park.",
  alternates: { canonical: "/destinations" },
};

export default async function DestinationsPage() {
  const published = await getPublishedArticles();
  const pillar = getPillar(publicTaxonomy(await getTaxonomy(), published), "destinations");
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Destinations" }]} />

      <header className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
          Destinations
        </p>
        <h1 className="font-editorial mt-2 text-4xl leading-tight text-ink sm:text-5xl">
          Banff, Bow Valley &amp; Rockies Hubs
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-muted sm:text-lg">
          Regional orientation, seasonal access rules, and linked editorial guides for six core
          destinations across Alberta and British Columbia.
        </p>
      </header>

      <div className="mt-6 max-w-2xl">
        <SearchBar id="search-destinations" />
      </div>

      {pillar && (
        <nav aria-label="Destination groups" className="mt-5 flex flex-wrap gap-2">
          {pillar.groups.map((group) => (
            <Link
              key={group.slug}
              href={`/topics/destinations/${group.slug}`}
              className="inline-flex min-h-[40px] items-center rounded-full border border-border bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-terracotta hover:text-terracotta"
            >
              {group.label}
            </Link>
          ))}
        </nav>
      )}

      <section aria-label="Destination hubs" className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {DESTINATIONS.map((dest, idx) => {
          const count = articlesByDestination(published, dest.slug).length;
          return (
            <article
              key={dest.slug}
              className="group flex flex-col overflow-hidden rounded-xl border border-border bg-surface"
            >
              <Link
                href={`/destinations/${dest.slug}`}
                tabIndex={-1}
                aria-hidden="true"
                className="relative aspect-[16/10] w-full overflow-hidden bg-surface-muted"
              >
                <Image
                  src={dest.coverImage}
                  alt={dest.coverAlt}
                  fill
                  priority={idx < 3}
                  sizes="(min-width: 1024px) 30vw, (min-width: 768px) 46vw, 94vw"
                  className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                />
              </Link>

              <div className="flex flex-1 flex-col p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-terracotta">
                  {dest.region}
                </p>
                <h2 className="font-editorial mt-1.5 text-3xl text-ink">
                  <Link href={`/destinations/${dest.slug}`} className="hover:text-terracotta hover:underline">
                    {dest.name}
                  </Link>
                </h2>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-muted">
                  {dest.overview}
                </p>

                <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm">
                  <span className="text-xs text-ink-muted">
                    {count} {count === 1 ? "guide" : "guides"}
                  </span>
                  <Link
                    href={`/destinations/${dest.slug}`}
                    className="inline-flex min-h-[40px] items-center gap-1 font-medium text-terracotta hover:underline"
                  >
                    Open hub
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
