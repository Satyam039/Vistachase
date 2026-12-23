// Two-Day Rockies Explorer: both shared day tours (Banff & Yoho Discovery, then Columbia Icefield
// Adventure) with 10% off, from the owner's "Update Vista Chase web" doc. The price is the two
// tours' live "from" prices less 10%. "Book Both Days" opens the package checkout (one payment for
// both days); guests who want dates that aren't listed can still ask through the contact form.

import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { withSeo } from "@/lib/seo/server";
import { PageSeoExtras } from "@/components/seo/PageSeoExtras";
import { ArrowRight, BedDouble, Check, CheckCircle2, ChevronRight, Clock, Info, MapPin, Star, Users } from "lucide-react";
import { getTours } from "@/lib/api/catalog";
import { FALLBACK_TOURS } from "@/lib/api/fallback-data";
import type { TourWithAvailability } from "@/lib/api/types";
import { PackagePrice } from "@/components/tours/SharedToursLanding";
import { fromPrice, reviewsLabel } from "@/lib/tours";
import { PICKUP_TIMES, TWO_DAY_PACKAGE, packagePrice } from "@/lib/sharedTours";
import { PackageTripJsonLd } from "@/components/seo/PackageTripJsonLd";
import { cachePublicData } from "@/lib/api/cachePolicy";
import { FaqBrowser } from "@/components/faq/FaqBrowser";
import { TWO_DAY_ROCKIES_EXPLORER_FAQS } from "@/lib/twoDayPackageFaqs";
import { PACKAGE_NAMES } from "@/lib/tourNames";

// Rendered once and served from cache, refreshed in the background at most every minute, instead of
// on every request (fix recheck, 10 Nov 2026, N2/R2: 2.7-10 s responses and 5xx under a crawl).
// Seats and prices on this page can be up to a minute old; checkout (/book) always reads them live.
export const revalidate = 60;

// Code defaults; a published override from the SEO portal replaces only the fields it sets.
const baseMetadata: Metadata = {
  title: "Two-Day Rockies Explorer: Banff & Icefield | Vista Chase",
  description:
    "Both small-group day tours in one booking: Banff & Yoho Discovery and Columbia Icefield Adventure. Save 10%, small groups, pickup in Banff & Canmore.",
  alternates: { canonical: "/two-day-rockies-explorer" },
};

export function generateMetadata(): Promise<Metadata> {
  return withSeo("/two-day-rockies-explorer", baseMetadata);
}

export default async function TwoDayRockiesExplorerPage() {
  cachePublicData();
  let tours: TourWithAvailability[] = [];
  try {
    tours = await getTours({ category: "SHARED" });
  } catch (err) {
    tours = FALLBACK_TOURS.filter((t) => t.category === "SHARED");
  }
  const dayTours = TWO_DAY_PACKAGE.days.map((d) => tours.find((t) => t.slug === d.slug));
  const [day1, day2] = dayTours.map((tour) => (tour ? fromPrice(tour) : 0));
  // Rating row under the hero (owner, 2026-12-19), from Day 1's tour like the tour pages' row.
  const ratedTour = dayTours.find((t) => t && t.rating > 0);
  const { price, separate } = packagePrice(day1, day2);
  const requestHref = `/contact-us?package=${TWO_DAY_PACKAGE.slug}`;

  return (
    <div className="bg-obsidian-50 text-obsidian-900">
      <PageSeoExtras path="/two-day-rockies-explorer" />
      <PackageTripJsonLd
        path={TWO_DAY_PACKAGE.href}
        name={TWO_DAY_PACKAGE.title}
        description={String(baseMetadata.description)}
        image={TWO_DAY_PACKAGE.images[0].src}
        days={TWO_DAY_PACKAGE.days.map((d) => d.title)}
        touristType="Small Group"
        crumbs={[{ name: "Home", path: "/" }, { name: "Small-group tours", path: "/shared-tours" }, { name: TWO_DAY_PACKAGE.title }]}
      />
      <section data-nav-hero className="relative isolate flex min-h-[34rem] items-end overflow-hidden bg-obsidian-950 text-white sm:min-h-[40rem] lg:min-h-[72vh]">
        <div className="absolute inset-0 -z-10 grid grid-cols-2 gap-0.5">
          {TWO_DAY_PACKAGE.images.map((img, i) => (
            <div key={img.src} className="relative">
              <Image src={img.src} alt={img.alt} fill priority={i === 0} sizes="50vw" className="object-cover" />
            </div>
          ))}
        </div>
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ocean-950 via-ocean-950/55 to-ocean-950/20" />
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center px-page pb-14 pt-[calc(var(--vc-nav-open-h,100px)+1.5rem)] text-center" data-scroll-fade>
          <nav aria-label="Breadcrumb" className="mb-5">
            <ol className="flex items-center justify-center gap-1.5 text-sm text-slate-200">
              <li>
                <Link href="/" className="hover:text-white hover:underline">Home</Link>
              </li>
              <li aria-hidden="true">
                <ChevronRight className="h-3.5 w-3.5" />
              </li>
              <li>
                <Link href="/shared-tours" className="hover:text-white hover:underline">Small-group tours</Link>
              </li>
              <li aria-hidden="true" className="max-sm:hidden">
                <ChevronRight className="h-3.5 w-3.5" />
              </li>
              <li aria-current="page" className="text-white max-sm:hidden">Two-day package</li>
            </ol>
          </nav>
          <p className="mb-4 bg-summit-200 px-3 py-1 text-xs uppercase tracking-[0.14em] text-obsidian-900">{TWO_DAY_PACKAGE.saving}</p>
          <h1 className="text-balance text-[clamp(2.25rem,9vw,2.75rem)] font-light leading-[1.05] tracking-tight text-white sm:text-6xl lg:text-7xl">
            {PACKAGE_NAMES[TWO_DAY_PACKAGE.slug]}
          </h1>
          <p className="mt-4 text-sm uppercase tracking-[0.3em] text-summit-300 sm:text-base">{TWO_DAY_PACKAGE.label}</p>
          <p className="mx-auto mt-4 max-w-2xl text-base font-light leading-relaxed text-slate-100 sm:text-lg">{TWO_DAY_PACKAGE.description}</p>
        </div>
      </section>

      {/* Reviews and cancellation row, as on the tour pages (owner, 2026-12-19) */}
      <div className="border-b border-obsidian-900/[0.06] bg-white">
        <p className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-2.5 gap-y-1 px-page py-4 text-base text-slate-700">
          {ratedTour ? (
            <>
              <Link href="/#reviews" className="inline-flex items-center gap-1.5 text-obsidian-900 hover:underline">
                <Star className="h-4 w-4 fill-summit-500 text-summit-500" aria-hidden="true" />
                {ratedTour.rating.toFixed(1)} rating
              </Link>
              <span aria-hidden="true">·</span>
              <span>{reviewsLabel(ratedTour)}</span>
              <span aria-hidden="true">·</span>
            </>
          ) : null}
          <span>Small group</span>
          <span aria-hidden="true">·</span>
          <a href="#package-faq-heading" title="Cancel the whole package at least 24 hours before your first tour for a full refund" className="inline-flex items-center gap-1 text-emerald-800 hover:underline">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Free 24 hour cancellation
          </a>
        </p>
      </div>

      <div className="mx-auto grid max-w-7xl items-start gap-8 px-page py-14 sm:py-20 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:gap-12">
        <div className="space-y-6">
          {TWO_DAY_PACKAGE.days.map((d, i) => (
            <article key={d.slug} className="overflow-hidden rounded-none bg-white ring-1 ring-obsidian-900/[0.07] sm:grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div className="relative aspect-[4/3] sm:aspect-auto">
                <Image src={d.image} alt={d.imageAlt} fill sizes="(max-width: 640px) 92vw, 320px" className="object-cover" />
              </div>
              <div className="p-6 sm:p-8">
                <p className="text-sm uppercase tracking-[0.22em] text-ocean-600">Day {i + 1}</p>
                <h2 className="mt-1 text-2xl font-light text-obsidian-900">{d.title}</h2>
                <p className="mt-1 text-sm text-slate-600">{d.label}</p>
                <h3 className="mt-5 text-xs uppercase tracking-[0.2em] text-slate-500">Planned stops</h3>
                <ul className="mt-2 grid gap-x-4 gap-y-1 text-base text-slate-700 sm:grid-cols-2">
                  {d.stops.map((s) => (
                    <li key={s} className="flex gap-2">
                      <MapPin className="mt-1 h-3.5 w-3.5 shrink-0 text-ocean-600" aria-hidden="true" />
                      {s}
                    </li>
                  ))}
                </ul>
                <h3 className="mt-5 text-xs uppercase tracking-[0.2em] text-slate-500">Included</h3>
                <ul className="mt-2 space-y-1 text-base text-slate-700">
                  {d.included.map((x) => (
                    <li key={x} className="flex gap-2">
                      <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-ocean-600" aria-hidden="true" />
                      {x}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-sm text-slate-600">{d.lunch}</p>
                <Link href={`/${d.slug}`} className="mt-4 inline-flex items-center gap-1.5 text-sm text-ocean-700 underline underline-offset-4">
                  See this day&rsquo;s full tour page <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
          <p className="flex gap-2 text-sm text-slate-600">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-ocean-600" aria-hidden="true" />
            Stops and their order may change with the season, weather and road conditions. Other guests may join either day: this is not a private tour.
          </p>
        </div>

        <aside className="rounded-none bg-obsidian-950 p-6 text-white sm:p-8 lg:sticky lg:top-[calc(var(--vc-header-h,80px)+24px)]" aria-label="Price and booking">
          <PackagePrice price={price} separate={separate} size="lg" />
          <ul className="mt-6 space-y-3 text-base text-white/85">
            <li className="flex gap-3">
              <Clock className="mt-1 h-4 w-4 shrink-0 text-summit-300" aria-hidden="true" />
              {TWO_DAY_PACKAGE.duration}
            </li>
            <li className="flex gap-3">
              <Users className="mt-1 h-4 w-4 shrink-0 text-summit-300" aria-hidden="true" />
              Small groups each day
            </li>
            <li className="flex gap-3">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-summit-300" aria-hidden="true" />
              Pickup in Banff &amp; Canmore. {PICKUP_TIMES}
            </li>
            <li className="flex gap-3">
              <Info className="mt-1 h-4 w-4 shrink-0 text-summit-300" aria-hidden="true" />
              <span>
                Meeting point: wait for your driver-guide at your hotel&apos;s pickup point (for example, the Main Motor Court / Conference Entrance at Fairmont Banff Springs) 10 minutes before your exact pickup time.{" "}
                <Link href="/pickup-finder" className="text-white underline underline-offset-2">
                  Find your hotel&apos;s pickup point
                </Link>
              </span>
            </li>
            <li className="flex gap-3">
              <BedDouble className="mt-1 h-4 w-4 shrink-0 text-summit-300" aria-hidden="true" />
              Accommodation not included. Guests arrange their own overnight stay.
            </li>
          </ul>
          <Link href={`${TWO_DAY_PACKAGE.href}/book`} className="golden-summit-btn mt-7 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-base">
            Book Both Days <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <p className="mt-3 text-sm text-white/60">
            Choose a date for each tour and pay once, with 10% off.{" "}
            <Link href={requestHref} className="text-white underline underline-offset-2">
              Need other dates? Ask us
            </Link>
            .
          </p>
          <p className="mt-4 flex gap-2 border-t border-white/10 pt-4 text-sm text-white/80">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            Free cancellation up to 24 hours before your first tour
          </p>
        </aside>
      </div>

      {/* Frequently Asked Questions */}
      <section aria-labelledby="package-faq-heading" className="border-t border-obsidian-900/[0.08] bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-4xl px-page">
          <div className="mb-10 text-center" data-reveal>
            <p className="mb-3 text-xs uppercase tracking-[0.24em] text-ocean-700">Need to know</p>
            <h2 id="package-faq-heading" className="text-balance text-3xl font-light tracking-tight text-obsidian-900 sm:text-4xl">
              Frequently Asked Questions
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-base text-slate-600">
              Everything you need to know about the Two-Day Rockies Explorer shared tour package.
            </p>
          </div>
          <div data-reveal>
            <FaqBrowser compact topics={[]} items={TWO_DAY_ROCKIES_EXPLORER_FAQS} />
          </div>
          <div className="mt-10 rounded-2xl bg-obsidian-50 p-6 text-center text-sm text-slate-600">
            Have questions about luggage, child seats, payments or vehicle accessibility? Visit our{" "}
            <Link href="/faq" className="font-medium text-ocean-700 underline underline-offset-4">
              main FAQ page
            </Link>
            .
          </div>
        </div>
      </section>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: TWO_DAY_ROCKIES_EXPLORER_FAQS.map((faq) => ({
              "@type": "Question",
              name: faq.q,
              acceptedAnswer: {
                "@type": "Answer",
                text: faq.a,
              },
            })),
          }),
        }}
      />
    </div>
  );
}
