// "Customize your itinerary" (owner, 2026-12-10): a private Rockies trip the guest builds by picking
// places, activities, days and pace, mirroring Banff Elite's /customise-your-itinerary. It is a
// request, not a checkout: the team replies with a plan and a price (form: CustomItineraryForm).

import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { CalendarDays, ChevronRight, Gauge, MapPin, Users } from "lucide-react";
import { CustomItineraryForm } from "@/components/forms/CustomItineraryForm";
import { CUSTOM_ITINERARY_PATH } from "@/lib/customItinerary";
import { withSeo } from "@/lib/seo/server";
import { PageSeoExtras } from "@/components/seo/PageSeoExtras";

const baseMetadata: Metadata = {
  title: "Customize Your Itinerary | Private Rockies Tours | Vista Chase",
  description:
    "Build your own private tour of Banff, Lake Louise, Yoho, the Icefields Parkway and Jasper. Pick your places, dates and pace, and our Canmore team sends you a plan and a price.",
  alternates: { canonical: CUSTOM_ITINERARY_PATH },
};

const POINTS = [
  { icon: MapPin, title: "Your places", body: "Handpick the stops, from one lake to a route across the parks." },
  { icon: CalendarDays, title: "Your dates", body: "Start on the day you choose, for one day or up to a week." },
  { icon: Gauge, title: "Your pace", body: "Linger where you love it, and leave out what doesn't fit." },
  { icon: Users, title: "Your group", body: "A private vehicle and driver-guide just for the people travelling with you." },
];

const STEPS = [
  { title: "Build your trip", body: "Pick places, activities, days and pace below. No payment now." },
  { title: "Get your plan and price", body: "Our local team checks routes, seasons and times, and emails you a day-by-day plan with one price." },
  { title: "Confirm your booking", body: "Happy with it? We confirm your booking and send your ticket with the full itinerary." },
];

export default function CustomiseYourItineraryPage() {
  return (
    <>
      <PageSeoExtras path={CUSTOM_ITINERARY_PATH} />
      <div className="bg-obsidian-50 text-obsidian-900">
        <section data-nav-hero className="relative isolate flex min-h-[56vh] items-end overflow-hidden bg-obsidian-950 text-white">
          <Image src="/media/photos/emerald-lake-island.webp" alt="Emerald Lake in Yoho National Park" fill priority sizes="100vw" className="-z-10 object-cover" data-parallax="10" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ocean-950 via-ocean-950/45 to-ocean-950/20" />
          <div className="mx-auto flex w-full max-w-7xl flex-col items-center px-page pb-12 pt-[calc(var(--vc-nav-open-h,100px)+1.5rem)] text-center" data-scroll-fade>
            <nav aria-label="Breadcrumb" className="mb-6">
              <ol className="flex items-center justify-center gap-1.5 text-sm text-slate-200">
                <li>
                  <Link href="/" className="hover:text-white hover:underline">
                    Home
                  </Link>
                </li>
                <li aria-hidden="true">
                  <ChevronRight className="h-3.5 w-3.5" />
                </li>
                <li>
                  <Link href="/private-tours" className="hover:text-white hover:underline">
                    Private Tours
                  </Link>
                </li>
                <li aria-hidden="true">
                  <ChevronRight className="h-3.5 w-3.5" />
                </li>
                <li aria-current="page" className="text-white">
                  Customize your itinerary
                </li>
              </ol>
            </nav>
            <h1 className="mx-auto max-w-3xl text-balance text-4xl font-light leading-[1.05] tracking-tight text-white sm:text-6xl">Customize your itinerary</h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg font-light leading-relaxed text-white/85">
              Your Rockies, your way. Choose the places, the dates and the pace, and we&apos;ll shape a private trip around your group.
            </p>
          </div>
        </section>

        <section aria-labelledby="custom-intro" className="mx-auto max-w-7xl px-page py-14 sm:py-20">
          <div className="mx-auto max-w-3xl text-center" data-reveal>
            <h2 id="custom-intro" className="text-3xl font-light text-obsidian-900 sm:text-4xl">
              A route built around what you want to see
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              A custom itinerary isn&apos;t a set departure. You tell us the lakes, viewpoints and activities you have in mind, and our
              Canmore team arranges the order, the timing and the vehicle for one day or several.
            </p>
          </div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-stagger>
            {POINTS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07]">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-summit-200 text-obsidian-900">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-lg text-obsidian-900">{title}</h3>
                <p className="mt-1 text-base text-slate-600">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <div className="mx-auto grid max-w-7xl items-start gap-8 px-page pb-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)] lg:gap-12">
          <aside aria-labelledby="custom-steps" className="min-w-0 lg:sticky lg:top-[calc(var(--vc-header-h,80px)+1.5rem)]">
            <h2 id="custom-steps" className="text-2xl font-light text-obsidian-900">
              How it works
            </h2>
            <ol className="mt-6 space-y-5">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-obsidian-900 text-sm text-white" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>
                    <span className="block text-base text-obsidian-900">{s.title}</span>
                    <span className="block text-sm text-slate-600">{s.body}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="mt-8 text-sm text-slate-600">
              Prefer a set route?{" "}
              <Link href="/private-tours" className="text-ocean-600 underline underline-offset-4 hover:text-obsidian-900">
                See our private tours
              </Link>{" "}
              or{" "}
              <Link href="/multi-day-tour-package-for-banff" className="text-ocean-600 underline underline-offset-4 hover:text-obsidian-900">
                multi-day journeys
              </Link>
              .
            </p>
          </aside>

          <section aria-labelledby="custom-form" className="rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07] sm:p-10">
            <h2 id="custom-form" className="text-2xl font-light text-obsidian-900 sm:text-3xl">
              Send your itinerary request
            </h2>
            <p className="mb-8 mt-2 text-base text-slate-600">Tell us what you&apos;d love to see. A custom plan starts from here.</p>
            <CustomItineraryForm />
          </section>
        </div>
      </div>
    </>
  );
}

export function generateMetadata(): Promise<Metadata> {
  return withSeo(CUSTOM_ITINERARY_PATH, baseMetadata);
}
