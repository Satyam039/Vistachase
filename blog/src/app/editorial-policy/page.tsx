import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/Breadcrumbs";

export const metadata: Metadata = {
  title: "Editorial Policy & Commercial Disclosures",
  description:
    "Tourism Banff independent publication charter, related-company ownership disclosure, affiliate policy, and photography verification standards.",
  alternates: { canonical: "/editorial-policy" },
};

export default function EditorialPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Breadcrumbs
        items={[{ label: "Home", href: "/" }, { label: "Editorial Policy & Disclosures" }]}
      />

      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
          Governance &amp; Transparency
        </p>
        <h1 className="font-editorial mt-2 text-4xl leading-tight text-ink sm:text-5xl">
          Editorial Policy &amp; Commercial Disclosures
        </h1>
      </header>

      <div className="mt-8 space-y-8 text-base leading-relaxed text-ink">
        <section className="rounded-xl border border-border bg-surface p-6">
          <h2 className="font-editorial text-3xl text-ink">
            1. Independent Publication (Not an Official Authority)
          </h2>
          <p className="mt-3 text-ink-muted">
            Tourism Banff (<strong className="text-ink">tourismbanff.com</strong>) is an independent
            travel editorial publication covering Banff National Park, the Bow Valley, Jasper,
            Yoho, and Calgary trip planning. We are not affiliated with Parks Canada, the Town of
            Banff, Banff &amp; Lake Louise Tourism, Tourism Canmore Kananaskis, or any municipal or
            federal government agency.
          </p>
        </section>

        <section className="rounded-xl border border-border bg-surface p-6">
          <h2 className="font-editorial text-3xl text-ink">
            2. Related-Company &amp; Affiliate Link Disclosure
          </h2>
          <p className="mt-3 text-ink-muted">
            When an article or destination hub includes a commercial link, it is visually separated
            from editorial guidance and labeled explicitly:
          </p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-ink-muted">
            <li>
              <strong className="text-ink">Related Company:</strong> Links to{" "}
              <strong className="text-ink">Vista Chase</strong> and{" "}
              <strong className="text-ink">Banff Elite</strong> represent related tour and private
              charter businesses. These relationships are disclosed directly on every card where they
              appear.
            </li>
            <li>
              <strong className="text-ink">Affiliate Links:</strong> Links to third-party partners
              such as Pursuit or Viator carry <code className="text-ink">rel=&quot;sponsored&quot;</code>{" "}
              attributes and may earn a referral commission at no extra cost to the reader.
            </li>
            <li>
              <strong className="text-ink">Editorial Separation:</strong> Commission rates or
              related-company ownership never alter editorial advice, public transit guidance, or
              destination coverage.
            </li>
          </ul>
        </section>

        <section className="rounded-xl border border-border bg-surface p-6">
          <h2 className="font-editorial text-3xl text-ink">
            3. Factual Verification &amp; Photography Standards
          </h2>
          <p className="mt-3 text-ink-muted">
            We do not publish fabricated hotel ratings, live room prices, ticket availability, or
            unconfirmed 2027 event dates. Guides link directly to primary official agencies (such
            as Parks Canada, 511 Alberta, and Town of Banff) for time-sensitive rules and safety
            bulletins, and every photograph used on this publication is sourced from verified local
            assets.
          </p>
        </section>

        <p className="text-sm text-ink-muted">
          Ready to explore?{" "}
          <Link href="/guides" className="font-medium text-terracotta hover:underline">
            Browse all guides
          </Link>{" "}
          or{" "}
          <Link href="/destinations" className="font-medium text-terracotta hover:underline">
            explore destination hubs
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
