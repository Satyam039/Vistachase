import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import type { Article } from "@/lib/types";
import { getDestination } from "@/data/destinations";

function formatShortDate(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function ArticleCard({
  article,
  priority = false,
}: {
  article: Article;
  priority?: boolean;
}) {
  const destination = getDestination(article.destination);

  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border border-border bg-surface transition-colors hover:border-terracotta/50">
      <Link
        href={`/guides/${article.slug}`}
        className="relative block aspect-[16/10] w-full overflow-hidden bg-surface-muted"
        tabIndex={-1}
        aria-hidden="true"
      >
        <Image
          src={article.coverImage}
          alt={article.coverAlt}
          fill
          priority={priority}
          sizes="(min-width: 1024px) 30vw, (min-width: 640px) 46vw, 94vw"
          className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-[0.1em]">
          <span className="text-terracotta">{article.kicker}</span>
          {destination && (
            <>
              <span aria-hidden="true" className="text-ink-muted">
                &bull;
              </span>
              <span className="text-ink-muted">{destination.name}</span>
            </>
          )}
        </div>

        <h3 className="font-editorial mt-2 text-2xl leading-snug tracking-tight text-ink">
          <Link
            href={`/guides/${article.slug}`}
            className="hover:text-terracotta hover:underline focus-visible:underline"
          >
            {article.title}
          </Link>
        </h3>

        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-ink-muted">
          {article.excerpt}
        </p>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {article.readTimeMinutes} min read
          </span>
          <time dateTime={article.updatedAt}>Updated {formatShortDate(article.updatedAt)}</time>
        </div>
      </div>
    </article>
  );
}

export function LeadArticleBanner({ article }: { article: Article }) {
  const destination = getDestination(article.destination);

  return (
    <article
      style={{
        backgroundColor: "var(--banner-bg)",
        color: "var(--banner-ink)",
      }}
      className="grid overflow-hidden rounded-xl border border-border lg:grid-cols-12"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden lg:col-span-7 lg:aspect-auto lg:min-h-[380px]">
        <Image
          src={article.coverImage}
          alt={article.coverAlt}
          fill
          priority
          sizes="(min-width: 1024px) 58vw, 100vw"
          className="object-cover"
        />
      </div>

      <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-5 lg:p-10">
        <div
          style={{ color: "var(--banner-muted)" }}
          className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-[0.14em]"
        >
          <span>Lead Guide</span>
          {destination && (
            <>
              <span aria-hidden="true">&bull;</span>
              <span>{destination.name}</span>
            </>
          )}
        </div>

        <h2 className="font-editorial mt-3 text-3xl leading-tight sm:text-4xl">
          <Link
            href={`/guides/${article.slug}`}
            className="hover:underline focus-visible:underline"
          >
            {article.title}
          </Link>
        </h2>

        <p
          style={{ color: "var(--banner-muted)" }}
          className="mt-4 text-base leading-relaxed"
        >
          {article.excerpt}
        </p>

        <div className="mt-6">
          <Link
            href={`/guides/${article.slug}`}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-canvas px-4 py-2 text-sm font-medium text-ink transition-opacity hover:opacity-90"
          >
            Read full guide
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
