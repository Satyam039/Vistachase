import Link from "next/link";
import { CATEGORIES } from "@/data/categories";
import { DESTINATIONS } from "@/data/destinations";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-border bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-base font-semibold uppercase tracking-[0.08em] text-ink">
              Tourism Banff
            </p>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-muted">
              An independent Canadian Rockies editorial publication covering Banff, Lake Louise,
              Moraine Lake, Canmore, Jasper, Yoho, and Calgary 2027 trip planning.
            </p>
            <p className="mt-3 max-w-md rounded-md border border-border bg-canvas px-3 py-2 text-xs leading-relaxed text-ink-muted">
              <strong className="font-semibold text-ink">Publication notice:</strong> Tourism Banff
              is not an official tourism authority, Parks Canada site, or government agency. Related
              company links and affiliate links are explicitly labeled on every page where they
              appear.
            </p>
          </div>

          <div className="lg:col-span-2">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Sections
            </h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {CATEGORIES.map((cat) => (
                <li key={cat.slug}>
                  <Link
                    href={cat.href}
                    className="inline-flex min-h-[36px] items-center text-ink hover:text-terracotta hover:underline"
                  >
                    {cat.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-2">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Destinations
            </h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {DESTINATIONS.map((dest) => (
                <li key={dest.slug}>
                  <Link
                    href={`/destinations/${dest.slug}`}
                    className="inline-flex min-h-[36px] items-center text-ink hover:text-terracotta hover:underline"
                  >
                    {dest.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Standards &amp; Search
            </h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              <li>
                <Link
                  href="/editorial-policy"
                  className="inline-flex min-h-[36px] items-center text-ink hover:text-terracotta hover:underline"
                >
                  Editorial Policy &amp; Disclosures
                </Link>
              </li>
              <li>
                <Link
                  href="/events/calgary/2027"
                  className="inline-flex min-h-[36px] items-center text-ink hover:text-terracotta hover:underline"
                >
                  Calgary 2027 Travel Planning
                </Link>
              </li>
              <li>
                <Link
                  href="/search"
                  className="inline-flex min-h-[36px] items-center text-ink hover:text-terracotta hover:underline"
                >
                  Search All Guides
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {new Date().getFullYear()} Tourism Banff Editorial Publication (tourismbanff.com)</p>
          <p>Verified local Rockies photography &bull; Editorial rankings independent of paid links</p>
        </div>
      </div>
    </footer>
  );
}
