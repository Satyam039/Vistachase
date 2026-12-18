import Image from "next/image";
import Link from "next/link";
import { BookOpen, Clock, ExternalLink } from "lucide-react";
import { ArticleCard } from "@/components/ArticleCard";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { OfferCard } from "@/components/OfferCard";
import { getCategoryMeta } from "@/data/categories";
import { getDestination } from "@/data/destinations";
import { getOffersByIds } from "@/data/offers";
import { getChildNode, getGroup } from "@/data/taxonomy";
import { getTaxonomy } from "@/lib/content-store";
import type { Article } from "@/lib/types";

function formatLongDate(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-CA", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** The full post page. Used by /guides/[slug] and by the admin preview. */
export async function ArticleView({
  article,
  related,
  publisherName,
}: {
  article: Article;
  related: Article[];
  publisherName: string;
}) {
  const category = getCategoryMeta(article.category);
  const destination = getDestination(article.destination);
  const offers = getOffersByIds(article.offerIds);
  const taxonomy = await getTaxonomy();
  const groupInfo = article.group ? getGroup(taxonomy, article.category, article.group) : undefined;
  const childInfo =
    article.group && article.childNode
      ? getChildNode(taxonomy, article.category, article.group, article.childNode)
      : undefined;
  const showToc = article.sections.length >= 2;

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.excerpt,
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    author: {
      "@type": "Organization",
      name: article.byline,
    },
    publisher: {
      "@type": "Organization",
      name: publisherName,
      url: "https://tourismbanff.com",
    },
    image: [`https://tourismbanff.com${article.coverImage}`],
    mainEntityOfPage: `https://tourismbanff.com/guides/${article.slug}`,
  };

  return (
    <article className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd).replace(/</g, "\\u003c") }}
      />

      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: category.label, href: category.href },
          ...(groupInfo
            ? [
                {
                  label: groupInfo.group.label,
                  href: `/topics/${category.slug}/${groupInfo.group.slug}`,
                },
              ]
            : []),
          { label: article.title },
        ]}
      />

      {/* Article Header */}
      <header className="max-w-4xl">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em]">
          <Link href={category.href} className="text-terracotta hover:underline">
            {article.kicker}
          </Link>
          {destination && (
            <>
              <span aria-hidden="true" className="text-ink-muted">
                &bull;
              </span>
              <Link
                href={`/destinations/${destination.slug}`}
                className="text-ink-muted hover:text-ink hover:underline"
              >
                {destination.name}
              </Link>
            </>
          )}
        </div>

        <h1 className="font-editorial mt-3 text-4xl leading-[1.08] text-ink sm:text-5xl lg:text-6xl">
          {article.title}
        </h1>

        <p className="mt-4 text-lg leading-relaxed text-ink-muted sm:text-xl">
          {article.excerpt}
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-border py-3 text-sm text-ink-muted">
          <span>
            By <strong className="font-medium text-ink">{article.byline}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4" aria-hidden="true" />
            {article.readTimeMinutes} min read
          </span>
          <span>
            Last verified:{" "}
            <time dateTime={article.updatedAt} className="text-ink">
              {formatLongDate(article.updatedAt)}
            </time>
          </span>
        </div>
      </header>

      {/* Cover Image */}
      <figure className="mt-8 overflow-hidden rounded-xl border border-border bg-surface">
        <div className="relative aspect-[16/9] max-h-[540px] w-full bg-surface-muted">
          <Image
            src={article.coverImage}
            alt={article.coverAlt}
            fill
            priority
            sizes="(min-width: 1280px) 1216px, 100vw"
            className="object-cover"
          />
        </div>
        <figcaption className="px-4 py-2.5 text-xs text-ink-muted">
          {article.coverAlt}
        </figcaption>
      </figure>

      {/* Body + Sticky TOC */}
      <div className="mt-10 grid gap-10 lg:grid-cols-12">
        {showToc && (
          <aside aria-label="In this guide" className="lg:col-span-4 lg:order-2">
            <div className="rounded-xl border border-border bg-surface p-5 lg:sticky lg:top-24">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                In this guide
              </div>
              <ol className="mt-3 space-y-2 text-sm">
                {article.sections.map((section, idx) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="inline-flex min-h-[36px] items-start gap-2 text-ink-muted hover:text-terracotta hover:underline"
                    >
                      <span className="font-mono text-xs text-terracotta">0{idx + 1}</span>
                      <span>{section.heading}</span>
                    </a>
                  </li>
                ))}
              </ol>

              {(groupInfo || destination) && (
                <div className="mt-5 space-y-4 border-t border-border pt-4">
                  {groupInfo && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Topic Group
                      </p>
                      <Link
                        href={`/topics/${category.slug}/${groupInfo.group.slug}`}
                        className="mt-1 inline-flex min-h-[32px] items-center text-sm font-medium text-ink hover:text-terracotta hover:underline"
                      >
                        {groupInfo.group.label}
                      </Link>
                      {childInfo && (
                        <p className="mt-0.5 text-xs text-ink-muted">
                          <Link
                            href={`/topics/${category.slug}/${groupInfo.group.slug}?child=${childInfo.child.slug}`}
                            className="hover:text-terracotta hover:underline"
                          >
                            {childInfo.child.label}
                          </Link>
                        </p>
                      )}
                    </div>
                  )}

                  {destination && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Destination Hub
                      </p>
                      <Link
                        href={`/destinations/${destination.slug}`}
                        className="mt-1 inline-flex min-h-[36px] items-center text-sm font-medium text-ink hover:text-terracotta hover:underline"
                      >
                        Explore {destination.name} guides &rarr;
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        <div className={showToc ? "lg:col-span-8 lg:order-1" : "lg:col-span-9"}>
          <div className="max-w-editorial space-y-10 text-[17px] leading-[1.75] text-ink">
            {article.sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-24 space-y-4">
                <h2 className="font-editorial text-3xl leading-snug text-ink sm:text-4xl">
                  {section.heading}
                </h2>

                {section.paragraphs.map((paragraph, pIndex) => (
                  <p key={pIndex} className="text-ink">
                    {paragraph}
                  </p>
                ))}

                {section.bullets && section.bullets.length > 0 && (
                  <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed text-ink">
                    {section.bullets.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )}

                {section.tip && (
                  <div className="rounded-lg border-l-4 border-terracotta bg-surface p-4 text-sm leading-relaxed text-ink">
                    <p className="font-semibold uppercase tracking-wider text-terracotta">
                      Local Planning Note
                    </p>
                    <p className="mt-1 text-ink-muted">{section.tip}</p>
                  </div>
                )}

                {section.image && (
                  <figure className="overflow-hidden rounded-lg border border-border bg-surface">
                    <div className="relative aspect-[16/10] w-full bg-surface-muted">
                      <Image
                        src={section.image.src}
                        alt={section.image.alt}
                        fill
                        sizes="(min-width: 1024px) 720px, 100vw"
                        className="object-cover"
                      />
                    </div>
                    {section.image.caption && (
                      <figcaption className="px-4 py-2.5 text-xs text-ink-muted">
                        {section.image.caption}
                      </figcaption>
                    )}
                  </figure>
                )}
              </section>
            ))}

            {/* Official Sources & Editorial Standards */}
            {article.sources.length > 0 && (
              <section
                aria-labelledby="article-sources"
                className="rounded-xl border border-border bg-surface p-5"
              >
                <h2 id="article-sources" className="font-editorial text-2xl text-ink">
                  Official Sources &amp; Verification
                </h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Verify seasonal alerts, pass fees, and road notices directly with primary park or
                  municipal agencies before departure:
                </p>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {article.sources.map((source) => (
                    <li key={source.url}>
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 text-terracotta hover:underline"
                      >
                        {source.label}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Contextual Disclosed Commercial Offers (omitted cleanly when none apply) */}
            {offers.length > 0 && (
              <section aria-labelledby="article-related-offers" className="space-y-4 pt-2">
                <div>
                  <h2 id="article-related-offers" className="font-editorial text-2xl text-ink">
                    Disclosed Related-Company &amp; Partner Options
                  </h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    Editorial guidance above is written independently. Commercial links below are
                    clearly badged with ownership or affiliate disclosures.
                  </p>
                </div>
                {offers.map((offer) => (
                  <OfferCard key={offer.id} offer={offer} />
                ))}
              </section>
            )}
          </div>
        </div>
      </div>

      {/* Related Stories */}
      {related.length > 0 && (
        <section
          aria-labelledby="article-related-guides"
          className="mt-16 border-t border-border pt-10"
        >
          <h2 id="article-related-guides" className="font-editorial text-3xl text-ink">
            Related Rockies Guides
          </h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <ArticleCard key={item.slug} article={item} />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
