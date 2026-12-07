import { ArticleGridSkeleton } from "@/components/ArticleGridSkeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 space-y-3">
        <div className="h-4 w-32 animate-pulse rounded bg-surface-muted" />
        <div className="h-12 w-2/3 animate-pulse rounded bg-surface-muted" />
      </div>
      <ArticleGridSkeleton count={6} />
    </div>
  );
}
