import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Calendar, Compass, MapPin, ShieldCheck } from "lucide-react";
import { ArticleCard, LeadArticleBanner } from "@/components/ArticleCard";
import { OfferCard } from "@/components/OfferCard";
import { SearchBar } from "@/components/SearchBar";
import { ARTICLES } from "@/data/articles";
import { CATEGORIES } from "@/data/categories";
import { DESTINATIONS } from "@/data/destinations";
import { OFFERS } from "@/data/offers";

export default function HomePage() {
  const leadStory = ARTICLES.find((a) => a.leadStory) ?? ARTICLES[0];
  const featuredGuides = ARTICLES.filter(
    (a) => a.featured && a.slug !== leadStory.slug,
  ).slice(0, 3);
  const recentGuides = ARTICLES.filter(
    (a) => a.slug !== leadStory.slug && !featuredGuides.some((f) => f.slug === a.slug),
  ).slice(0, 6);

  return (
    <div>
      {/* Hero Banner */}
      <section aria-label="Introduction" className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
        <div
          style={{
            backgroundColor: "var(--banner-bg)",
            color: "var(--banner-ink)",
          }}
          className="relative overflow-hidden rounded-xl border border-border"
        >
          <div className="relative flex min-h-[300px] w-full flex-col justify-end sm:h-[340px] lg:h-[400px]">
            <Image
              src="/images/moraine-lake-ten-peaks.webp"
              alt="Moraine Lake and the Valley of the Ten Peaks in Banff National Park"
              fill
              priority
              sizes="(min-width: 1280px) 1216px, 100vw"
              className="object-cover"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#20372C] via-[#20372C]/65 to-transparent"
            />
            <div className="relative z-10 p-5 sm:p-8 lg:p-10">
              <p
                style={{ color: "var(--banner-muted)" }}
                className="text-xs font-medium uppercase tracking-[0.16em]"
              >
                Travel guides &bull; Local insights
              </p>
              <h1 className="font-editorial mt-2 max-w-2xl text-4xl leading-[1.06] sm:text-5xl lg:text-6xl">
                Explore beyond the ordinary.
              </h1>
              <p
                style={{ color: "var(--banner-muted)" }}
                className="mt-3 max-w-xl text-sm sm:text-base"
              >
                Independent field guides, shuttle logistics, and seasonal itineraries across Banff,
                Lake Louise, Canmore, Jasper, and Yoho.
              </p>
            </div>
          </div>
        </div>

        {/* Global Search Bar */}
        <div className="mt-5">
          <SearchBar id="home-search" />
        </div>

        {/* Topic Hub Quick Links */}
        <nav aria-label="Explore by topic" className="mt-4 flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <Link
              key={cat.slug}
              href={cat.href}
              className="inline-flex min-h-[40px] items-center rounded-full border border-border bg-surface px-4 text-sm font-medium text-ink transition-colors hover:border-terracotta hover:text-terracotta"
            >
              {cat.label}
            </Link>
          ))}
        </nav>
      </section>

      {/* Calgary 2027 & Upcoming Events Strip */}
      <section
        aria-labelledby="home-calgary-2027"
        className="mx-auto mt-12 max-w-7xl px-4 sm:px-6 lg:px-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
              Events &amp; Conferences
            </p>
            <h2 id="home-calgary-2027" className="font-editorial mt-1 text-3xl text-ink sm:text-4xl">
              Calgary 2027 &amp; Rockies Seasonal Events
            </h2>
          </div>
          <Link
            href="/events/calgary/2027"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-terracotta hover:underline"
          >
            Calgary 2027 planning hub
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <Link
            href="/guides/calgary-2027-rockies-conference-travel-guide"
            className="group rounded-xl border border-border bg-surface p-5 transition-colors hover:border-terracotta/50"
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terracotta">
              <Calendar className="h-4 w-4" aria-hidden="true" />
              Conferences
            </div>
            <h3 className="font-editorial mt-2 text-2xl text-ink group-hover:text-terracotta">
              Calgary 2027 Pre- &amp; Post-Conference Banff Extensions
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Realistic transfer times from BMO Centre &amp; YYC, plus how to verify official event
              schedules before booking mountain nights.
            </p>
          </Link>

          <Link
            href="/guides/banff-mountain-film-and-book-festival-guide"
            className="group rounded-xl border border-border bg-surface p-5 transition-colors hover:border-terracotta/50"
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terracotta">
              <Compass className="h-4 w-4" aria-hidden="true" />
              Festivals
            </div>
            <h3 className="font-editorial mt-2 text-2xl text-ink group-hover:text-terracotta">
              Banff Mountain Film &amp; Book Festival Field Notes
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Navigating Tunnel Mountain screenings, pass releases, and shoulder-season trail gear
              in late autumn.
            </p>
          </Link>

          <Link
            href="/destinations/banff"
            className="group rounded-xl border border-border bg-surface p-5 transition-colors hover:border-terracotta/50"
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terracotta">
              <MapPin className="h-4 w-4" aria-hidden="true" />
              Explore Banff
            </div>
            <h3 className="font-editorial mt-2 text-2xl text-ink group-hover:text-terracotta">
              Town of Banff &amp; Bow Valley Hub
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Intercept parking, Roam Public Transit links, hot springs, and walkable downtown
              dining guides.
            </p>
          </Link>
        </div>

        <div className="mt-4">
          <Link
            href="/events"
            className="flex min-h-[48px] w-full items-center justify-between rounded-lg bg-evergreen px-5 text-sm font-medium text-evergreen-ink transition-opacity hover:opacity-95"
          >
            <span>Explore events &amp; seasonal planning guides</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Lead Editorial Story */}
      <section
        aria-labelledby="home-lead-feature"
        className="mx-auto mt-14 max-w-7xl px-4 sm:px-6 lg:px-8"
      >
        <h2 id="home-lead-feature" className="sr-only">
          Featured lead guide
        </h2>
        <LeadArticleBanner article={leadStory} />
      </section>

      {/* Editor's Picks */}
      <section
        aria-labelledby="home-editors-picks"
        className="mx-auto mt-14 max-w-7xl px-4 sm:px-6 lg:px-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
              Reader Favorites
            </p>
            <h2 id="home-editors-picks" className="font-editorial mt-1 text-3xl text-ink sm:text-4xl">
              Essential Banff &amp; Bow Valley Guides
            </h2>
          </div>
          <Link
            href="/guides"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-terracotta hover:underline"
          >
            All {ARTICLES.length} guides
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {featuredGuides.map((article) => (
            <ArticleCard key={article.slug} article={article} />
          ))}
        </div>
      </section>

      {/* Explore Local Towns & Parks */}
      <section
        aria-labelledby="home-destinations"
        className="mx-auto mt-14 max-w-7xl px-4 sm:px-6 lg:px-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
              Regional Hubs
            </p>
            <h2 id="home-destinations" className="font-editorial mt-1 text-3xl text-ink sm:text-4xl">
              Explore the Parks &amp; Mountain Towns
            </h2>
          </div>
          <Link
            href="/destinations"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-terracotta hover:underline"
          >
            All destinations
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {DESTINATIONS.map((dest) => (
            <Link
              key={dest.slug}
              href={`/destinations/${dest.slug}`}
              className="group overflow-hidden rounded-xl border border-border bg-surface transition-colors hover:border-terracotta/50"
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-surface-muted">
                <Image
                  src={dest.coverImage}
                  alt={dest.coverAlt}
                  fill
                  sizes="(min-width: 1024px) 30vw, (min-width: 640px) 46vw, 94vw"
                  className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                />
              </div>
              <div className="p-5">
                <p className="text-xs font-medium uppercase tracking-[0.1em] text-terracotta">
                  {dest.region}
                </p>
                <h3 className="font-editorial mt-1 text-2xl text-ink group-hover:text-terracotta">
                  {dest.name}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{dest.tagline}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Latest Planning & Trail Stories */}
      <section
        aria-labelledby="home-latest-guides"
        className="mx-auto mt-14 max-w-7xl px-4 sm:px-6 lg:px-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
              Plan Your Trip
            </p>
            <h2 id="home-latest-guides" className="font-editorial mt-1 text-3xl text-ink sm:text-4xl">
              Latest Trails, Dining &amp; Logistics Guides
            </h2>
          </div>
          <Link
            href="/guides"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-terracotta hover:underline"
          >
            Filter all guides
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {recentGuides.map((article) => (
            <ArticleCard key={article.slug} article={article} />
          ))}
        </div>
      </section>

      {/* Contextual Partner & Related-Company Offers */}
      <section
        aria-labelledby="home-book-experiences"
        className="mx-auto mt-14 max-w-7xl px-4 sm:px-6 lg:px-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
              Partner &amp; Related-Company Links
            </p>
            <h2 id="home-book-experiences" className="font-editorial mt-1 text-3xl text-ink sm:text-4xl">
              Tours, Shuttles &amp; Experiences
            </h2>
          </div>
          <Link
            href="/editorial-policy"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink hover:underline"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            How we disclose links
          </Link>
        </div>

        <div className="mt-6 space-y-4">
          {OFFERS.slice(0, 3).map((offer) => (
            <OfferCard key={offer.id} offer={offer} />
          ))}
        </div>
      </section>
    </div>
  );
}
