"use client";

import Link from "next/link";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-terracotta">Error</p>
      <h1 className="font-editorial mt-2 text-4xl text-ink">Something went wrong</h1>
      <p className="mt-3 text-base text-ink-muted">
        We could not render this editorial page right now. Try reloading or return to the main
        guides archive.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex min-h-[44px] items-center rounded-md bg-evergreen px-5 text-sm font-medium text-evergreen-ink"
        >
          Try again
        </button>
        <Link
          href="/guides"
          className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-surface px-5 text-sm font-medium text-ink"
        >
          View all guides
        </Link>
      </div>
    </div>
  );
}
