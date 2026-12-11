import type { Metadata } from "next";
import { Calendar, ExternalLink, Info } from "lucide-react";
import { ArticleCard } from "@/components/ArticleCard";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { OfferCard } from "@/components/OfferCard";
import { getPublishedArticles } from "@/lib/content-store";
import { OFFERS } from "@/data/offers";

export const metadata: Metadata = {
  title: "Calgary 2027 Travel & Mountain Extension Planning",
  description:
    "Editorial planning hub for Calgary 2027 conference delegates and festival visitors extending their trip to Banff and Canmore.",
  alternates: { canonical: "/events/calgary/2027" },
};

export default async function Calgary2027Page() {
  const relevantSlugs = new Set([
    "calgary-2027-rockies-conference-travel-guide",
    "five-day-banff-yoho-and-jasper-itinerary",
    "canmore-vs-banff-where-to-stay",
    "moraine-lake-access-rules-and-shuttle-guide",
    "banff-parking-rules-and-intercept-lots",
    "banff-packing-checklist-all-seasons",
  ]);
  const guides = (await getPublishedArticles()).filter((a) => relevantSlugs.has(a.slug));
  const transferOffer = OFFERS.find((o) => o.id === "banff-elite-private-charter");

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Events", href: "/events" },
          { label: "Calgary 2027" },
        ]}
      />

      <header className="max-w-3xl">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
          <Calendar className="h-4 w-4" aria-hidden="true" />
          Calgary 2027 Planning Hub
        </p>
        <h1 className="font-editorial mt-2 text-4xl leading-tight text-ink sm:text-5xl">
          Calgary 2027: Pre- &amp; Post-Conference Banff Guides
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-muted sm:text-lg">
          Practical mountain transit, base-town lodging comparisons, and seasonal Rockies
          itineraries for travellers pairing Calgary 2027 events with the Bow Valley.
        </p>
      </header>

      <aside className="mt-8 rounded-xl border border-l-4 border-border border-l-terracotta bg-surface p-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-terracotta">
          <Info className="h-4 w-4" aria-hidden="true" />
          Editorial Verification Notice
        </div>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Tourism Banff is an independent travel publication, not an official event organizer. No
          unconfirmed 2027 conference dates or attendance figures are published on this page; check{" "}
          <a
            href="https://www.visitcalgary.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-terracotta hover:underline"
          >
            Tourism Calgary
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>{" "}
          or your official conference secretariat before booking non-refundable travel.
        </p>
      </aside>

      <section aria-labelledby="calgary-2027-guides" className="mt-10">
        <h2 id="calgary-2027-guides" className="font-editorial text-3xl text-ink">
          Recommended Mountain Extension Guides
        </h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {guides.map((article, idx) => (
            <ArticleCard key={article.slug} article={article} priority={idx < 3} />
          ))}
        </div>
      </section>

      {transferOffer && (
        <section aria-labelledby="calgary-2027-transfer" className="mt-12 space-y-4">
          <h2 id="calgary-2027-transfer" className="font-editorial text-2xl text-ink">
            Disclosed Private Transfer Option
          </h2>
          <OfferCard offer={transferOffer} />
        </section>
      )}
    </div>
  );
}
