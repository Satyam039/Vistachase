import Link from "next/link";
import { SearchBar } from "@/components/SearchBar";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-terracotta">404</p>
      <h1 className="font-editorial mt-2 text-4xl text-ink sm:text-5xl">
        Trail or guide not found
      </h1>
      <p className="mt-4 text-base leading-relaxed text-ink-muted">
        The editorial page you requested does not exist or has moved. Search our guides or jump to a
        regional hub below.
      </p>

      <div className="mx-auto mt-6 max-w-xl text-left">
        <SearchBar id="not-found-search" />
      </div>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center rounded-md bg-evergreen px-5 text-sm font-medium text-evergreen-ink"
        >
          Back to homepage
        </Link>
        <Link
          href="/guides"
          className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-surface px-5 text-sm font-medium text-ink"
        >
          Browse all guides
        </Link>
        <Link
          href="/destinations"
          className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-surface px-5 text-sm font-medium text-ink"
        >
          Destinations
        </Link>
      </div>
    </div>
  );
}
