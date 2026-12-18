import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calendar, ExternalLink } from "lucide-react";
import { ArticleCard } from "@/components/ArticleCard";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { SearchBar } from "@/components/SearchBar";
import { getPillar } from "@/data/taxonomy";
import { articlesByCategory, publicTaxonomy } from "@/lib/article-queries";
import { getPublishedArticles, getTaxonomy } from "@/lib/content-store";

export const metadata: Metadata = {
  title: "Events & Calgary 2027 Planning",
  description:
    "Seasonal Rockies cultural festivals and editorial pre/post-conference planning guides for Calgary 2027 visitors.",
  alternates: { canonical: "/events" },
};

export default async function EventsPage() {
  const published = await getPublishedArticles();
  const articles = articlesByCategory(published, "events");
  const pillar = getPillar(publicTaxonomy(await getTaxonomy(), published), "events");

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Events" }]} />

      <header className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
          Events &amp; Conferences
        </p>
        <h1 className="font-editorial mt-2 text-4xl leading-tight text-ink sm:text-5xl">
          Calgary 2027 &amp; Mountain Festivals
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-muted sm:text-lg">
          Editorial trip-planning coverage for major Calgary conventions and Canadian Rockies
          seasonal gatherings. Confirm official event dates directly with organizers before booking.
        </p>
      </header>

      <div className="mt-6 max-w-2xl">
        <SearchBar id="search-events" />
      </div>

      {pillar && (
        <nav aria-label="Event groups" className="mt-5 flex flex-wrap gap-2">
          {pillar.groups.map((group) => (
            <Link
              key={group.slug}
              href={`/topics/events/${group.slug}`}
              className="inline-flex min-h-[40px] items-center rounded-full border border-border bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-terracotta hover:text-terracotta"
            >
              {group.label}
            </Link>
          ))}
        </nav>
      )}

      {/* Calgary 2027 Featured Planning Callout */}
      <section
        aria-labelledby="calgary-2027-callout"
        className="mt-8 rounded-xl border border-border bg-surface p-6 sm:p-8"
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terracotta">
              <Calendar className="h-4 w-4" aria-hidden="true" />
              Calgary 2027 Hub
            </div>
            <h2 id="calgary-2027-callout" className="font-editorial mt-2 text-3xl text-ink">
              Combining Calgary 2027 Conferences with Banff &amp; Canmore
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Explore airport-to-Banff transfer guides, realistic two-day mountain extensions, and
              official Tourism Calgary / BMO Centre verification links without unverified event
              listings.
            </p>
          </div>
          <Link
            href="/events/calgary/2027"
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-lg bg-evergreen px-5 text-sm font-medium text-evergreen-ink transition-opacity hover:opacity-90"
          >
            Open Calgary 2027 guide hub
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section aria-label="Event editorial articles" className="mt-10">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {articles.map((article, idx) => (
            <ArticleCard key={article.slug} article={article} priority={idx < 3} />
          ))}
        </div>
      </section>

      <section
        aria-labelledby="official-event-calendars"
        className="mt-12 rounded-xl border border-border bg-surface p-6"
      >
        <h2 id="official-event-calendars" className="font-editorial text-2xl text-ink">
          Official Event &amp; Venue Calendars
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Tourism Banff never publishes unconfirmed 2027 dates or ticket prices. Verify schedules
          directly with primary organizers:
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a
            href="https://www.visitcalgary.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink hover:border-terracotta"
          >
            Tourism Calgary
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
          <a
            href="https://venues.calgarystampede.com/venues/bmo-centre/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink hover:border-terracotta"
          >
            BMO Centre at Stampede Park
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
          <a
            href="https://www.banffcentre.ca/banffmountainfestival"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink hover:border-terracotta"
          >
            Banff Centre Mountain Festival
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </section>
    </div>
  );
}
