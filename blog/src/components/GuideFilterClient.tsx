"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { ArticleCard } from "@/components/ArticleCard";
import { CATEGORIES } from "@/data/categories";
import { DESTINATIONS } from "@/data/destinations";
import { getGroup, getPillar } from "@/data/taxonomy";
import { filterArticles } from "@/lib/article-queries";
import type { Article, CategorySlug, DestinationSlug, Season, TaxonomyPillar } from "@/lib/types";

const SEASONS: { value: Season | "all"; label: string }[] = [
  { value: "all", label: "All seasons" },
  { value: "summer", label: "Summer" },
  { value: "fall", label: "Fall / Larch" },
  { value: "winter", label: "Winter" },
  { value: "all-season", label: "Year-round" },
];

export function GuideFilterClient({
  articles,
  taxonomy,
  fixedCategory,
  showQueryInput = true,
  initialQuery = "",
}: {
  articles: Article[];
  taxonomy: TaxonomyPillar[];
  fixedCategory?: CategorySlug;
  showQueryInput?: boolean;
  initialQuery?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const q = searchParams.get("q") ?? initialQuery;
  const category = (fixedCategory ?? searchParams.get("category") ?? "all") as
    | CategorySlug
    | "all";
  const group = searchParams.get("group") ?? "all";
  const childNode = searchParams.get("child") ?? "all";
  const destination = (searchParams.get("destination") ?? "all") as DestinationSlug | "all";
  const season = (searchParams.get("season") ?? "all") as Season | "all";

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draftQuery, setDraftQuery] = useState(q);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setDraftQuery(q);
  }, [q]);

  useEffect(() => {
    if (!drawerOpen) return;
    drawerCloseRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const activePillar = category !== "all" ? getPillar(taxonomy, category) : undefined;
  const availableGroups = activePillar?.groups ?? [];
  const activeGroup =
    category !== "all" && group !== "all" ? getGroup(taxonomy, category, group)?.group : undefined;
  const availableChildren = activeGroup?.children ?? [];

  function updateParams(updates: Record<string, string>) {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (!value || value === "all") {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    });
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function resetAll() {
    setDraftQuery("");
    router.replace(pathname, { scroll: false });
  }

  const results = useMemo(
    () => filterArticles(articles, { q, category, group, childNode, destination, season }),
    [articles, q, category, group, childNode, destination, season],
  );

  const activeFilterCount =
    (q.trim() ? 1 : 0) +
    (!fixedCategory && category !== "all" ? 1 : 0) +
    (group !== "all" ? 1 : 0) +
    (childNode !== "all" ? 1 : 0) +
    (destination !== "all" ? 1 : 0) +
    (season !== "all" ? 1 : 0);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            {showQueryInput && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateParams({ q: draftQuery.trim() });
                }}
                className="flex flex-1 flex-col gap-2 sm:flex-row"
              >
                <label htmlFor="guide-keyword" className="sr-only">
                  Filter guides by keyword
                </label>
                <input
                  id="guide-keyword"
                  type="search"
                  value={draftQuery}
                  onChange={(e) => setDraftQuery(e.target.value)}
                  placeholder="Filter by topic, lake, trail, or hotel..."
                  className="min-h-[44px] flex-1 rounded-md border border-border bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-evergreen px-4 text-sm font-medium text-evergreen-ink transition-opacity hover:opacity-90"
                >
                  Apply
                </button>
              </form>
            )}

            <div className="flex items-center justify-between gap-3 lg:hidden">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </button>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border px-4 text-sm font-medium text-terracotta"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="hidden lg:flex lg:flex-wrap lg:items-end lg:gap-3">
            {!fixedCategory && (
              <div>
                <label
                  htmlFor="filter-category"
                  className="mb-1 block text-xs font-medium text-ink-muted"
                >
                  Section
                </label>
                <select
                  id="filter-category"
                  value={category}
                  onChange={(e) =>
                    updateParams({ category: e.target.value, group: "all", child: "all" })
                  }
                  className="min-h-[44px] rounded-md border border-border bg-canvas px-3 text-sm text-ink"
                >
                  <option value="all">All sections</option>
                  {CATEGORIES.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {availableGroups.length > 0 && (
              <div>
                <label
                  htmlFor="filter-group"
                  className="mb-1 block text-xs font-medium text-ink-muted"
                >
                  Group
                </label>
                <select
                  id="filter-group"
                  value={group}
                  onChange={(e) => updateParams({ group: e.target.value, child: "all" })}
                  className="min-h-[44px] rounded-md border border-border bg-canvas px-3 text-sm text-ink"
                >
                  <option value="all">All groups</option>
                  {availableGroups.map((g) => (
                    <option key={g.slug} value={g.slug}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {availableChildren.length > 0 && (
              <div>
                <label
                  htmlFor="filter-child"
                  className="mb-1 block text-xs font-medium text-ink-muted"
                >
                  Topic
                </label>
                <select
                  id="filter-child"
                  value={childNode}
                  onChange={(e) => updateParams({ child: e.target.value })}
                  className="min-h-[44px] rounded-md border border-border bg-canvas px-3 text-sm text-ink"
                >
                  <option value="all">All topics</option>
                  {availableChildren.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label
                htmlFor="filter-destination"
                className="mb-1 block text-xs font-medium text-ink-muted"
              >
                Destination
              </label>
              <select
                id="filter-destination"
                value={destination}
                onChange={(e) => updateParams({ destination: e.target.value })}
                className="min-h-[44px] rounded-md border border-border bg-canvas px-3 text-sm text-ink"
              >
                <option value="all">All destinations</option>
                {DESTINATIONS.map((d) => (
                  <option key={d.slug} value={d.slug}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="filter-season"
                className="mb-1 block text-xs font-medium text-ink-muted"
              >
                Season
              </label>
              <select
                id="filter-season"
                value={season}
                onChange={(e) => updateParams({ season: e.target.value })}
                className="min-h-[44px] rounded-md border border-border bg-canvas px-3 text-sm text-ink"
              >
                {SEASONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex min-h-[44px] items-center rounded-md border border-border px-3.5 text-sm font-medium text-terracotta hover:bg-surface-muted"
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-ink-muted">
          <p role="status" aria-live="polite">
            Showing <strong className="text-ink">{results.length}</strong>{" "}
            {results.length === 1 ? "guide" : "guides"}
          </p>

          {activeFilterCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {q.trim() && (
                <button
                  type="button"
                  onClick={() => updateParams({ q: "" })}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-border bg-canvas px-3 text-ink hover:bg-surface-muted"
                >
                  Query: &ldquo;{q}&rdquo;
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {!fixedCategory && category !== "all" && (
                <button
                  type="button"
                  onClick={() => updateParams({ category: "all", group: "all", child: "all" })}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-border bg-canvas px-3 text-ink hover:bg-surface-muted"
                >
                  Section: {activePillar?.label ?? category}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {group !== "all" && (
                <button
                  type="button"
                  onClick={() => updateParams({ group: "all", child: "all" })}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-border bg-canvas px-3 text-ink hover:bg-surface-muted"
                >
                  Group: {activeGroup?.label ?? group}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {childNode !== "all" && (
                <button
                  type="button"
                  onClick={() => updateParams({ child: "all" })}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-border bg-canvas px-3 text-ink hover:bg-surface-muted"
                >
                  Topic: {childNode}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {destination !== "all" && (
                <button
                  type="button"
                  onClick={() => updateParams({ destination: "all" })}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-border bg-canvas px-3 text-ink hover:bg-surface-muted"
                >
                  Place: {destination}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {season !== "all" && (
                <button
                  type="button"
                  onClick={() => updateParams({ season: "all" })}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-border bg-canvas px-3 text-ink hover:bg-surface-muted"
                >
                  Season: {season}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {results.length === 0 ? (
        <div
          role="status"
          className="rounded-xl border border-border bg-surface px-6 py-12 text-center"
        >
          <h2 className="font-editorial text-3xl text-ink">No matching guides found</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
            No articles matched that exact filter combination. Clear filters to browse all Rockies
            guides or pick a destination below.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-evergreen px-5 text-sm font-medium text-evergreen-ink"
            >
              Reset all filters
            </button>
            <button
              type="button"
              onClick={() => updateParams({ q: "", destination: "moraine-lake", season: "all" })}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border bg-canvas px-4 text-sm font-medium text-ink"
            >
              Browse Moraine Lake guides
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((article, index) => (
            <ArticleCard key={article.slug} article={article} priority={index < 3} />
          ))}
        </div>
      )}

      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/50 lg:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filter guides"
            className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl border-t border-border bg-canvas p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-4">
              <h2 className="font-editorial text-2xl text-ink">Filter guides</h2>
              <button
                ref={drawerCloseRef}
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close filters"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface text-ink"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {!fixedCategory && (
                <div>
                  <label
                    htmlFor="mobile-filter-category"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Section
                  </label>
                  <select
                    id="mobile-filter-category"
                    value={category}
                    onChange={(e) =>
                      updateParams({ category: e.target.value, group: "all", child: "all" })
                    }
                    className="min-h-[44px] w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
                  >
                    <option value="all">All sections</option>
                    {CATEGORIES.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {availableGroups.length > 0 && (
                <div>
                  <label
                    htmlFor="mobile-filter-group"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Group
                  </label>
                  <select
                    id="mobile-filter-group"
                    value={group}
                    onChange={(e) => updateParams({ group: e.target.value, child: "all" })}
                    className="min-h-[44px] w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
                  >
                    <option value="all">All groups</option>
                    {availableGroups.map((g) => (
                      <option key={g.slug} value={g.slug}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {availableChildren.length > 0 && (
                <div>
                  <label
                    htmlFor="mobile-filter-child"
                    className="mb-1.5 block text-sm font-medium text-ink"
                  >
                    Topic
                  </label>
                  <select
                    id="mobile-filter-child"
                    value={childNode}
                    onChange={(e) => updateParams({ child: e.target.value })}
                    className="min-h-[44px] w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
                  >
                    <option value="all">All topics</option>
                    {availableChildren.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="mobile-filter-destination"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Destination
                </label>
                <select
                  id="mobile-filter-destination"
                  value={destination}
                  onChange={(e) => updateParams({ destination: e.target.value })}
                  className="min-h-[44px] w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
                >
                  <option value="all">All destinations</option>
                  {DESTINATIONS.map((d) => (
                    <option key={d.slug} value={d.slug}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="mobile-filter-season"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Season
                </label>
                <select
                  id="mobile-filter-season"
                  value={season}
                  onChange={(e) => updateParams({ season: e.target.value })}
                  className="min-h-[44px] w-full rounded-md border border-border bg-surface px-3 text-base text-ink"
                >
                  {SEASONS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md border border-border bg-surface text-sm font-medium text-ink"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md bg-evergreen text-sm font-medium text-evergreen-ink"
              >
                Show {results.length} {results.length === 1 ? "guide" : "guides"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
