import Image from "next/image";
import { ExternalLink } from "lucide-react";
import type { OfferCardData } from "@/lib/types";

export function OfferCard({ offer }: { offer: OfferCardData }) {
  const isAffiliate = offer.relationship === "affiliate";
  const rel = isAffiliate ? "sponsored noopener noreferrer" : "noopener noreferrer";

  return (
    <aside
      aria-label={`${offer.badgeLabel}: ${offer.title}`}
      className="overflow-hidden rounded-lg border border-border bg-surface"
    >
      <div className="grid sm:grid-cols-12">
        <div className="relative aspect-[16/10] w-full bg-surface-muted sm:col-span-4 sm:aspect-auto sm:min-h-[160px]">
          <Image
            src={offer.image}
            alt={offer.imageAlt}
            fill
            sizes="(min-width: 640px) 220px, 100vw"
            className="object-cover"
          />
        </div>

        <div className="flex flex-col justify-between p-4 sm:col-span-8 sm:p-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded bg-surface-muted px-2 py-0.5 text-xs font-semibold uppercase tracking-wider text-ink">
                {offer.badgeLabel}
              </span>
              <span className="text-xs font-medium text-ink-muted">{offer.partner}</span>
            </div>

            <h3 className="font-editorial mt-2 text-2xl leading-snug text-ink">
              {offer.title}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{offer.description}</p>
          </div>

          <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-ink-muted">{offer.disclosure}</p>
            <a
              href={offer.href}
              target="_blank"
              rel={rel}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-md bg-evergreen px-4 py-2 text-sm font-medium text-evergreen-ink transition-opacity hover:opacity-90"
            >
              {offer.ctaLabel}
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </aside>
  );
}
