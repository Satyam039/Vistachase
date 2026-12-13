"use client";

// Compact journey card (owner, 2026-12-13; Airbnb listing cards as the reference, about half the
// old height): photo with a savings badge, a small tag, the title without its type prefix, one
// line, three facts, one price line and one "View itinerary" button. Every other detail (seasonal
// prices, activities, airport transfers, dates, accommodation, drop-off) lives on the tour's own
// page. Used on the Private Tours page and the Multi-Day page; copy in lib/privateTours.ts `card`.
//
// Cards in a row share one height: the grid stretches them, the title is clamped to one line, the description and facts to two, and the
// facts row and the line under the price keep a fixed height whether or not they have text.

import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { money } from "@/lib/pricing";
import type { PrivateTourOption } from "@/lib/privateTours";

const BUTTON =
  "golden-summit-btn inline-flex h-11 w-full items-center justify-center gap-2 rounded-full px-5 text-sm uppercase tracking-[0.14em] font-medium";

function openBanffEliteEnquiry() {
  window.dispatchEvent(
    new CustomEvent("vc:open-concierge", {
      detail: {
        topic: "banff-elite",
        starterMessage: "I would like to request a personalised tour enquiry with Banff Elite.",
      },
    }),
  );
}

export function PrivateTourCard({ option, calculatedPrice }: { option: PrivateTourOption; calculatedPrice: number }) {
  const { card } = option;
  const isCustom = option.isCustomPartner;
  const unit = option.priceUnit === "per guest" ? "per guest" : "per vehicle";

  return (
    <article className="group flex w-full flex-col overflow-hidden rounded-none border border-white/[0.12] bg-[#12161a] transition-all duration-300 hover:-translate-y-1 hover:border-summit-500/40 hover:shadow-2xl">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-obsidian-900">
        <Image
          src={option.image}
          alt={option.imageAlt}
          fill
          sizes="(max-width: 768px) 94vw, (max-width: 1200px) 46vw, 380px"
          className="object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-105"
        />
        {card.photoBadge && (
          <span className="absolute left-3 top-3 rounded-sm bg-summit-200 px-2.5 py-1 text-xs font-medium text-obsidian-900 shadow-sm">
            {card.photoBadge}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col px-5 pb-5 pt-4">
        <p className="text-xs uppercase tracking-[0.14em] text-summit-300">{card.tag}</p>
        <h3 className="mt-1 line-clamp-1 text-lg font-normal tracking-wide text-white transition-colors group-hover:text-summit-200">
          {card.title}
        </h3>
        <p className="mt-1 line-clamp-2 min-h-[2lh] text-sm leading-5 text-white/70">
          {card.line}
        </p>
        <p className="mt-2 line-clamp-2 min-h-[2lh] text-xs leading-5 text-white/85">
          {card.facts.map((fact, i) => (
            <Fragment key={fact}>
              {i > 0 && (
                <span className="text-white/40" aria-hidden="true">
                  {" · "}
                </span>
              )}
              <span className="whitespace-nowrap">{fact}</span>
            </Fragment>
          ))}
        </p>

        <div className="mt-auto border-t border-white/[0.08] pt-3">
          {isCustom ? (
            <p className="text-base leading-7 font-light text-white">Personalised quote</p>
          ) : calculatedPrice > 0 ? (
            <p className="text-sm leading-7 text-white/70">
              From <span className="text-base font-normal tabular-nums text-white">{money(calculatedPrice)}</span> {unit} · taxes incl.
            </p>
          ) : (
            <p className="text-base leading-7 font-light text-white">Price on request</p>
          )}
          {/* Same height on every card: the Banff Elite link below its button balances this line. */}
          {!isCustom && <p className="h-5 text-xs leading-5 text-white/55">{card.underPrice}</p>}

          <div className="mt-3">
            {isCustom ? (
              <>
                <button type="button" onClick={openBanffEliteEnquiry} className={BUTTON}>
                  Request a quote
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href={option.buttonHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-5 items-center justify-center gap-1 text-xs leading-5 text-white/70 underline-offset-2 hover:text-white hover:underline"
                >
                  Explore Banff Elite
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sr-only">(opens banffelite.com in a new tab)</span>
                </a>
              </>
            ) : (
              <Link href={option.buttonHref} className={BUTTON}>
                View itinerary
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
