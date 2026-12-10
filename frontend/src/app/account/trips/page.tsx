"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { POLICY_URL, canCancelFree, cancellationSentence, cancellationShort, departureInstant, formatRockiesDate } from "@/lib/policy";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Ticket,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Star,
  ArrowRight,
  LogOut,
  RefreshCw,
  Settings,
} from "lucide-react";
import { tourPagePath } from "@/lib/retiredTours";
import { portalFor } from "@/lib/portals";
import { tourDisplayName } from "@/lib/tourNames";

interface TripBooking {
  id: string;
  /** Set when this booking is one day of a multi-day trip (known by its Day 1 reference). */
  trip?: { title: string; reference: string; day: number; days: number; references: string[] } | null;
  bookingReference: string;
  voucherCode: string;
  customerName: string;
  customerEmail: string;
  totalSeats: number;
  adultsCount: number;
  childrenCount: number;
  totalAmount: number;
  currency: string;
  status: string;
  createdAt: string;
  paymentPlan?: "FULL" | "DEPOSIT";
  depositAmount?: number;
  amountPaid?: number;
  balanceDue?: number;
  balanceDueAt?: string | null;
  pickupTime?: string;
  pickupCustomText?: string;
  activeTrackingToken?: string | null;
  voucherToken?: string;
  reviewToken?: string;
  tourDeparture: {
    id: string;
    date: string;
    departureTime: string;
    tour?: {
      id: string;
      title: string;
      slug: string;
      image?: string;
      featuredImage?: string;
      category?: string;
    };
    shuttleRoute?: {
      id: string;
      name: string;
      origin: string;
      destination: string;
    };
  };
  pickupStop?: {
    id: string;
    name: string;
    address: string;
    town: string;
  };
  review?: {
    id: string;
    rating: number;
    title: string;
    body: string;
  };
  /** The latest request to staff to cancel (pending, declined with why, or closed). */
  cancelRequest?: {
    status: "PENDING" | "DECLINED" | "CLOSED";
    reason: string | null;
    requestedAt: string;
    answeredAt: string | null;
  } | null;
}

// Guests ask staff to cancel ("Request cancellation"); staff approve or decline in admin
// (Bookings → Requests) and the refund follows the policy as it stood when the guest asked.
// true brings back the instant self-cancel 72+ hours before departure (requests stay for later).
const INSTANT_SELF_CANCEL = false;

const CANCELLABLE = ["CONFIRMED", "PAID_UNSYNCED"];

/** Keeps the days of a multi-day trip together (in day order), where the first of them appears. */
function groupByTrip(list: TripBooking[]) {
  const groups: { trip: TripBooking["trip"]; bookings: TripBooking[] }[] = [];
  const byTrip = new Map<string, TripBooking[]>();
  for (const b of list) {
    if (!b.trip) {
      groups.push({ trip: null, bookings: [b] });
      continue;
    }
    const days = byTrip.get(b.trip.reference);
    if (days) days.push(b);
    else {
      const fresh = [b];
      byTrip.set(b.trip.reference, fresh);
      groups.push({ trip: b.trip, bookings: fresh });
    }
  }
  for (const g of groups) g.bookings.sort((a, b) => (a.trip?.day ?? 0) - (b.trip?.day ?? 0));
  return groups;
}

export default function MyTripsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<{ id: string; email: string; name: string } | null>(null);
  const [accountBookings, setAccountBookings] = useState<TripBooking[]>([]);
  const [lookupBookings, setLookupBookings] = useState<TripBooking[] | null>(null);
  const [showLookupForm, setShowLookupForm] = useState(false);
  const [activeTab, setActiveTab] = useState<"upcoming" | "past" | "cancelled">("upcoming");
  // false: bookings made with this email before the account existed stay hidden until it's confirmed.
  const [emailVerified, setEmailVerified] = useState(true);
  const [verifyNote, setVerifyNote] = useState("");
  const [portalNote, setPortalNote] = useState("");

  // Lookup by Reference + Email state (for guests not logged in or unverified accounts)
  const [searchRef, setSearchRef] = useState("");
  const [searchEmail, setSearchEmail] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState("");

  const bookings = lookupBookings ?? accountBookings;
  const updateBookingsState = (updater: (list: TripBooking[]) => TripBooking[]) => {
    setAccountBookings(updater);
    setLookupBookings((prev) => (prev ? updater(prev) : null));
  };

  // Review modal state
  const [reviewModalBooking, setReviewModalBooking] = useState<TripBooking | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<string | null>(null);

  // Cancellation modal state
  const [cancellingBooking, setCancellingBooking] = useState<TripBooking | null>(null);
  const [cancellingLoading, setCancellingLoading] = useState(false);
  const [cancelMessage, setCancelMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  // Booking & Cancellation Policy for one booking: its category's deadline, measured from Day 1
  // for a package, and whether it is a private package (80% back).
  const policyOf = (b: TripBooking) => {
    const category = b.tourDeparture.tour?.category ?? (b.tourDeparture.shuttleRoute ? "SHUTTLE" : undefined);
    const first = (b.trip && bookings.find((x) => x.bookingReference === b.trip!.reference)) || b;
    const multiDay = !!b.trip && category === "PRIVATE";
    return {
      category,
      multiDay,
      open: canCancelFree(first.tourDeparture.date, first.tourDeparture.departureTime, multiDay ? "MULTIDAY" : category),
    };
  };
  const cancelPolicy = cancellingBooking ? policyOf(cancellingBooking) : null;
  // Instant cancel (INSTANT_SELF_CANCEL, before the deadline) or a request to staff.
  const instantCancel = !!cancelPolicy && INSTANT_SELF_CANCEL && cancelPolicy.open;

  useEffect(() => {
    checkAuthAndLoad();
  }, []);

  async function checkAuthAndLoad() {
    setLoading(true);
    try {
      const meRes = await fetch("/api/auth/me");
      const meData = await meRes.json();

      // My Trips is the guest side. A staff or partner sign-in sees "Find your booking" and the
      // guest sign-in, with a note, instead of being sent to its own portal.
      const portal = portalFor(meData.user?.role);
      if (meData.authenticated && meData.user && portal !== "customer") {
        setPortalNote(
          `You're signed in to the ${portal === "partner" ? "partner" : "staff"} portal. My Trips is for guest bookings: find one by its reference below, or sign in with the guest account you booked with.`,
        );
      } else if (meData.authenticated && meData.user) {
        setUser(meData.user);
        const tripsRes = await fetch("/api/account/trips");
        const tripsData = await tripsRes.json();
        if (tripsData.bookings) {
          setAccountBookings(tripsData.bookings);
        }
        setEmailVerified(tripsData.emailVerified !== false);
      }
    } catch (e) {
      console.error("Failed to load customer trips", e);
    } finally {
      setLoading(false);
    }
  }

  async function sendConfirmation() {
    setVerifyNote("");
    try {
      const res = await fetch("/api/auth/resend-verification", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      setVerifyNote(res.ok && data.success ? data.message || "Confirmation link sent. Check your inbox." : data.error || "We couldn't send the link. Please try again later.");
    } catch {
      setVerifyNote("We couldn't reach the server. Please try again.");
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setAccountBookings([]);
    setLookupBookings(null);
    router.push("/login");
  }

  async function handleLookupSingleBooking(e: React.FormEvent) {
    e.preventDefault();
    setLookupError("");
    setLookupLoading(true);
    try {
      const res = await fetch("/api/bookings/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: searchRef.trim(),
          email: searchEmail.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !Array.isArray(data.bookings) || data.bookings.length === 0) {
        setLookupError(data.error || "Booking not found. Please verify your booking reference and email address.");
        return;
      }
      const found: TripBooking[] = data.bookings;
      setLookupBookings(found);
      setShowLookupForm(false);
      // Jump straight to the tab that holds the looked-up booking(s).
      const nowTime = new Date();
      const hasUpcoming = found.some((b) => b.status !== "CANCELLED" && b.status !== "REFUNDED" && departureInstant(b.tourDeparture.date, b.tourDeparture.departureTime) >= nowTime);
      const hasPast = found.some((b) => b.status !== "CANCELLED" && b.status !== "REFUNDED" && departureInstant(b.tourDeparture.date, b.tourDeparture.departureTime) < nowTime);
      setActiveTab(hasUpcoming ? "upcoming" : hasPast ? "past" : "cancelled");
    } catch {
      setLookupError("Unable to retrieve booking at this time. Please try again.");
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleCancelConfirm() {
    if (!cancellingBooking) return;
    setCancellingLoading(true);
    setCancelMessage(null);

    if (!instantCancel) return handleCancelRequest();
    try {
      const res = await fetch("/api/bookings/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingReference: cancellingBooking.bookingReference,
          ...(cancellingBooking.voucherToken ? { t: cancellingBooking.voucherToken } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setCancelMessage({
          type: "error",
          text: data.error || "Failed to cancel booking.",
        });
      } else {
        setCancelMessage({
          type: "success",
          text: "Booking has been cancelled and seats released. A confirmation email has been sent.",
        });
        // Update local state
        updateBookingsState((prev) =>
          prev.map((b) =>
            b.bookingReference === cancellingBooking.bookingReference
              ? { ...b, status: "CANCELLED" }
              : b
          )
        );
        setTimeout(() => {
          setCancellingBooking(null);
          setCancelMessage(null);
        }, 2500);
      }
    } catch {
      setCancelMessage({
        type: "error",
        text: "Network error occurred while cancelling booking.",
      });
    } finally {
      setCancellingLoading(false);
    }
  }

  async function handleCancelRequest() {
    if (!cancellingBooking) return;
    try {
      const res = await fetch("/api/bookings/request-cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingReference: cancellingBooking.bookingReference,
          reason: cancelReason.trim(),
          ...(cancellingBooking.voucherToken ? { t: cancellingBooking.voucherToken } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        setCancelMessage({ type: "error", text: data.error || "We couldn't send your request. Please try again." });
        return;
      }
      setCancelMessage({ type: "success", text: "Request sent. Your booking stays active until our team reviews it, and we'll email you the outcome." });
      updateBookingsState((prev) =>
        prev.map((b) =>
          b.bookingReference === cancellingBooking.bookingReference
            ? { ...b, cancelRequest: { status: "PENDING", reason: null, requestedAt: new Date().toISOString(), answeredAt: null } }
            : b,
        ),
      );
      setTimeout(() => {
        setCancellingBooking(null);
        setCancelMessage(null);
        setCancelReason("");
      }, 2500);
    } catch {
      setCancelMessage({ type: "error", text: "Network error. Please try again." });
    } finally {
      setCancellingLoading(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewModalBooking) return;
    setSubmittingReview(true);
    setReviewStatus(null);

    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingReference: reviewModalBooking.bookingReference,
          rating: reviewRating,
          title: reviewTitle,
          body: reviewBody,
          ...(reviewModalBooking.reviewToken ? { t: reviewModalBooking.reviewToken } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setReviewStatus(data.error || "Failed to submit review.");
      } else {
        setReviewStatus("SUCCESS");
        // Update local booking
        updateBookingsState((prev) =>
          prev.map((b) =>
            b.id === reviewModalBooking.id
              ? {
                  ...b,
                  review: {
                    id: data.review.id,
                    rating: data.review.rating,
                    title: data.review.title,
                    body: data.review.body,
                  },
                }
              : b
          )
        );
        setTimeout(() => {
          setReviewModalBooking(null);
          setReviewStatus(null);
          setReviewTitle("");
          setReviewBody("");
        }, 1500);
      }
    } catch {
      setReviewStatus("Network error submitting review.");
    } finally {
      setSubmittingReview(false);
    }
  }

  // Filter bookings into categories
  const isCancelledStatus = (status: string) => status === "CANCELLED" || status === "REFUNDED";
  const now = new Date();
  const upcomingBookings = bookings.filter((b) => {
    if (isCancelledStatus(b.status)) return false;
    return departureInstant(b.tourDeparture.date, b.tourDeparture.departureTime) >= now;
  });

  const pastBookings = bookings.filter((b) => {
    if (isCancelledStatus(b.status)) return false;
    return departureInstant(b.tourDeparture.date, b.tourDeparture.departureTime) < now;
  });

  const cancelledBookings = bookings.filter((b) => isCancelledStatus(b.status));

  const displayBookings =
    activeTab === "upcoming"
      ? upcomingBookings
      : activeTab === "past"
      ? pastBookings
      : cancelledBookings;

  // One booking card. Days of a multi-day trip are drawn the same way, under their trip's header.
  const renderBooking = (b: TripBooking) => {
                const voucherHref = `/booking/${encodeURIComponent(b.bookingReference)}/voucher${b.voucherToken ? `?t=${encodeURIComponent(b.voucherToken)}` : ""}`;
                const title = (b.tourDeparture.tour?.title ? tourDisplayName(b.tourDeparture.tour) : "") || b.tourDeparture.shuttleRoute?.name || "Vista Chase tour";
                const image = b.tourDeparture.tour?.featuredImage || b.tourDeparture.tour?.image || "/media/photos/moraine-lake-perfect-reflection.webp";
                const date = new Date(`${b.tourDeparture.date}T00:00:00`);
                const valid = !Number.isNaN(date.getTime());
                const statusTone =
                  b.status === "CONFIRMED"
                    ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                    : isCancelledStatus(b.status)
                    ? "bg-red-50 text-red-800 ring-red-200"
                    : "bg-slate-100 text-slate-700 ring-slate-200";
                return (
                  <li key={b.id}>
                    <article className="grid overflow-hidden rounded-none bg-white ring-1 ring-obsidian-900/[0.07] lg:grid-cols-[minmax(0,1fr)_16rem]">
                      {/* Photo with date badge */}
                      <div className="relative aspect-[16/9] sm:aspect-[21/9] lg:col-span-2 lg:aspect-[3/1]">
                        <Image src={image} alt="" fill sizes="(max-width: 1280px) 100vw, 80rem" className="object-cover" />
                        {valid && (
                          <span className="absolute left-4 top-4 flex flex-col items-center rounded-2xl bg-white px-3 py-2 text-center shadow-lg">
                            <span className="text-xs uppercase tracking-wider text-ocean-700">
                              {date.toLocaleDateString("en-CA", { month: "short" })}
                            </span>
                            <span className="text-2xl font-light leading-none text-obsidian-900">{date.getDate()}</span>
                          </span>
                        )}
                      </div>

                      {/* Details */}
                      <div className="space-y-4 p-6">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-3 py-1 text-xs ring-1 ${statusTone}`}>
                            {b.status.charAt(0) + b.status.slice(1).toLowerCase()}
                          </span>
                          {b.trip && <span className="rounded-full bg-ocean-50 px-3 py-1 text-xs text-ocean-800">Day {b.trip.day} of {b.trip.days}</span>}
                              <span className="rounded-full bg-obsidian-900/[0.05] px-3 py-1 font-mono text-xs text-obsidian-800">{b.bookingReference}</span>
                        </div>
                        <h3 className="text-xl leading-snug text-obsidian-900 sm:text-2xl sm:font-light">
                          {b.tourDeparture.tour?.slug ? (
                            <Link href={tourPagePath(b.tourDeparture.tour.slug)} className="hover:text-ocean-700">
                              {title}
                            </Link>
                          ) : (
                            title
                          )}
                        </h3>
                        <dl className="grid gap-x-6 gap-y-2 text-sm text-slate-700 sm:grid-cols-3">
                          <div className="flex items-center gap-2">
                            <Calendar className="h-4 w-4 shrink-0 text-ocean-600" aria-hidden="true" />
                            <dt className="sr-only">Date</dt>
                            <dd>
                              {valid
                                ? date.toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", year: "numeric" })
                                : b.tourDeparture.date}
                            </dd>
                          </div>
                          <div className="flex items-center gap-2">
                            <Clock className="h-4 w-4 shrink-0 text-ocean-600" aria-hidden="true" />
                            <dt className="sr-only">Departure</dt>
                            <dd>Departs {b.tourDeparture.departureTime || "08:00"}</dd>
                          </div>
                          <div className="flex items-center gap-2">
                            <Users className="h-4 w-4 shrink-0 text-ocean-600" aria-hidden="true" />
                            <dt className="sr-only">Guests</dt>
                            <dd>
                              {b.adultsCount} adult{b.adultsCount === 1 ? "" : "s"}
                              {b.childrenCount > 0 ? `, ${b.childrenCount} child${b.childrenCount === 1 ? "" : "ren"}` : ""}
                            </dd>
                          </div>
                        </dl>
                        <div className="flex items-start gap-3 rounded-2xl bg-obsidian-50 p-4">
                          <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-ocean-600" aria-hidden="true" />
                          <div className="text-sm">
                            <p className="text-obsidian-900">
                              Pickup: {b.pickupStop ? b.pickupStop.name : b.pickupCustomText || "We'll confirm your pickup by email"}
                            </p>
                            {b.pickupStop?.address && (
                              <p className="text-slate-600">
                                {b.pickupStop.address}, {b.pickupStop.town}
                              </p>
                            )}
                            {b.pickupTime && <p className="mt-0.5 text-ocean-700">Pickup at {b.pickupTime}</p>}
                          </div>
                        </div>
                        {b.review && (
                          <p className="flex items-center gap-2 text-sm text-slate-700">
                            <Star className="h-4 w-4 fill-summit-500 text-summit-500" aria-hidden="true" />
                            You rated this {b.review.rating}/5 · &ldquo;{b.review.title}&rdquo;
                          </p>
                        )}
                      </div>

                      {/* Total + actions */}
                      <div className="flex flex-col gap-3 border-t border-obsidian-900/[0.07] p-6 lg:border-l lg:border-t-0">
                        <div>
                          <p className="text-sm text-slate-600">{b.paymentPlan === "DEPOSIT" ? "Total" : "Total paid"}</p>
                          <p className="text-2xl font-light text-obsidian-900">
                            CAD ${b.totalAmount.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </p>
                          {!isCancelledStatus(b.status) && (b.balanceDue ?? 0) > 0 && (
                            <p className="mt-2 rounded-2xl bg-summit-100 px-3 py-2 text-sm text-obsidian-900">
                              Balance ${(b.balanceDue ?? 0).toFixed(2)} due
                              {b.balanceDueAt ? ` by ${formatRockiesDate(b.balanceDueAt)}` : ""}.{" "}
                              <Link href={voucherHref} className="underline underline-offset-2">
                                Pay now
                              </Link>
                            </p>
                          )}
                          {b.paymentPlan === "DEPOSIT" && (b.balanceDue ?? 0) <= 0 && !isCancelledStatus(b.status) && (
                            <p className="mt-1 text-sm text-emerald-700">Paid in full</p>
                          )}
                        </div>
                        <div className="mt-auto grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
                          {b.activeTrackingToken && b.status === "CONFIRMED" && activeTab === "upcoming" && (
                            <Link
                              href={`/track/${encodeURIComponent(b.activeTrackingToken)}`}
                              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ocean-600 px-5 text-sm text-white hover:bg-ocean-700"
                            >
                              <MapPin className="h-4 w-4" aria-hidden="true" />
                              Track live shuttle
                            </Link>
                          )}
                          <Link
                            href={voucherHref}
                            className="golden-summit-btn inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm"
                          >
                            <Ticket className="h-4 w-4" aria-hidden="true" />
                            View voucher
                          </Link>
                          {!isCancelledStatus(b.status) && !b.review && b.tourDeparture.tour && activeTab === "past" && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewModalBooking(b);
                                setReviewRating(5);
                                setReviewTitle("");
                                setReviewBody("");
                              }}
                              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-obsidian-900/10 px-5 text-sm text-obsidian-900 hover:bg-obsidian-50"
                            >
                              <Star className="h-4 w-4 text-summit-600" aria-hidden="true" />
                              Write a review
                            </button>
                          )}
                          {CANCELLABLE.includes(b.status) && activeTab === "upcoming" && b.cancelRequest?.status === "PENDING" && (
                            <p className="rounded-2xl bg-summit-100 px-3 py-2 text-sm leading-snug text-obsidian-900">
                              Cancellation requested {formatRockiesDate(b.cancelRequest.requestedAt)}. Your booking stays active until our team reviews
                              it; we&rsquo;ll email you.
                            </p>
                          )}
                          {CANCELLABLE.includes(b.status) && activeTab === "upcoming" && b.cancelRequest?.status === "DECLINED" && (
                            <p className="text-sm leading-snug text-slate-600">
                              Your cancellation request was declined{b.cancelRequest.reason ? `: ${b.cancelRequest.reason}` : "."}
                            </p>
                          )}
                          {CANCELLABLE.includes(b.status) && activeTab === "upcoming" && (
                            // Fewer or more guests, another date, a new email or guest names: one request
                            // staff confirm (Manage booking on the voucher page).
                            <Link
                              href={`${voucherHref}#manage`}
                              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-obsidian-900/10 px-5 text-sm text-obsidian-900 hover:bg-obsidian-50"
                            >
                              <Users className="h-4 w-4" aria-hidden="true" />
                              Change guests or date
                            </Link>
                          )}
                          {CANCELLABLE.includes(b.status) && activeTab === "upcoming" && b.cancelRequest?.status !== "PENDING" && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelReason("");
                                setCancellingBooking(b);
                              }}
                              className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-red-200 bg-white px-5 text-sm text-red-700 transition-colors hover:border-red-700 hover:bg-red-700 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                            >
                              <XCircle className="h-4 w-4" aria-hidden="true" />
                              {INSTANT_SELF_CANCEL && policyOf(b).open ? "Cancel booking" : "Request cancellation"}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  </li>
                );
  };

  const tabs = [
    { id: "upcoming" as const, label: "Upcoming", count: upcomingBookings.length },
    { id: "past" as const, label: "Past", count: pastBookings.length },
    { id: "cancelled" as const, label: "Cancelled", count: cancelledBookings.length },
  ];
  const showLookupCard = !loading && lookupBookings === null && ((!user && accountBookings.length === 0) || showLookupForm || (user && !emailVerified && accountBookings.length === 0));
  const showList = !!user || lookupBookings !== null || accountBookings.length > 0;

  return (
    <div className="min-h-screen bg-obsidian-50 text-obsidian-900">
      {/* Header band */}
      <section className="relative isolate overflow-hidden bg-obsidian-950 text-white">
        <Image
          src="/media/photos/moraine-lake-perfect-reflection.webp"
          alt=""
          fill
          priority
          sizes="100vw"
          className="-z-10 object-cover opacity-50"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ocean-950 via-ocean-950/45 to-ocean-950/20" />
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-page pb-12 pt-14 sm:pb-16 sm:pt-20 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="mb-3 text-sm uppercase tracking-[0.22em] text-summit-300">Your Rockies journeys</p>
            <h1 className="text-4xl font-light tracking-tight text-white sm:text-5xl lg:text-6xl">My trips</h1>
            <p className="mt-3 max-w-xl text-lg font-light text-white/85">
              {user ? (
                <>
                  Welcome back, <span className="text-white">{user.name}</span>. Your vouchers, pickups and reviews are all here.
                </>
              ) : (
                "Vouchers, pickup times and trip details for every booking, in one place."
              )}
            </p>
          </div>
          {user && (
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/account/settings"
                className="inline-flex h-11 items-center gap-2 rounded-full border border-white/25 px-5 text-sm text-white hover:bg-white/10"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
                My account
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-white/25 px-5 text-sm text-white hover:bg-white/10"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-page py-10 sm:py-14">
        {user && !emailVerified && (
          <div role="status" className="mb-8 flex flex-col gap-3 rounded-2xl bg-summit-50 px-5 py-4 text-sm text-obsidian-900 ring-1 ring-summit-200 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-summit-700" aria-hidden="true" />
              <span>
                Confirm your email to see bookings made with <strong>{user.email}</strong> before you signed up. {verifyNote}
              </span>
            </p>
            <button type="button" onClick={sendConfirmation} className="inline-flex h-10 shrink-0 items-center justify-center rounded-full border border-obsidian-900/15 px-5 text-sm hover:bg-white">
              Send confirmation link
            </button>
          </div>
        )}
        {portalNote && !user && (
          <p role="status" className="mb-8 flex items-start gap-2 rounded-2xl bg-ocean-50 px-5 py-4 text-sm text-obsidian-900 ring-1 ring-ocean-100">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ocean-700" aria-hidden="true" />
            {portalNote}
          </p>
        )}
        {/* Signed out or unverified/requested lookup: find a booking by reference + email */}
        {showLookupCard && (
          <div className={user ? "mb-8 grid gap-6" : "grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"}>
            <section aria-labelledby="find-heading" className="rounded-none bg-white p-6 ring-1 ring-obsidian-900/[0.07] sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-ocean-50 text-ocean-700">
                  <Ticket className="h-5 w-5" aria-hidden="true" />
                </span>
                {user && showLookupForm && (
                  <button type="button" onClick={() => setShowLookupForm(false)} className="text-sm text-slate-600 underline underline-offset-2 hover:text-obsidian-900">
                    Close
                  </button>
                )}
              </div>
              <h2 id="find-heading" className="mt-5 text-2xl font-light text-obsidian-900 sm:text-3xl">
                Find your booking
              </h2>
              <p className="mt-2 text-base text-slate-600">
                Booked without an account? Enter your booking reference and the email address used to book to view your voucher and pickup details.
              </p>
              <form onSubmit={handleLookupSingleBooking} className="mt-6 grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-sm text-slate-700">Booking reference</span>
                  <input
                    type="text"
                    placeholder="VC-2026-98412"
                    value={searchRef}
                    onChange={(e) => setSearchRef(e.target.value)}
                    required
                    disabled={lookupLoading}
                    autoCapitalize="characters"
                    className="h-12 w-full rounded-xl border border-obsidian-900/10 bg-white px-4 font-mono text-base text-obsidian-900 placeholder:text-slate-400 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-600/30"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm text-slate-700">Email used to book</span>
                  <input
                    type="email"
                    required
                    disabled={lookupLoading}
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={searchEmail}
                    onChange={(e) => setSearchEmail(e.target.value)}
                    className="h-12 w-full rounded-xl border border-obsidian-900/10 bg-white px-4 text-base text-obsidian-900 placeholder:text-slate-400 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-600/30"
                  />
                </label>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="golden-summit-btn inline-flex h-12 items-center justify-center gap-2 rounded-full px-7 text-base disabled:opacity-60 sm:col-span-2 sm:justify-self-start"
                >
                  {lookupLoading ? "Searching…" : "Find my booking"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
              {lookupError && (
                <p role="alert" className="mt-4 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {lookupError}
                </p>
              )}
              <p className="mt-6 text-sm text-slate-600">
                Can&rsquo;t find your reference?{" "}
                <Link href="/contact-us" className="text-ocean-700 underline underline-offset-2 hover:text-ocean-900">
                  Contact us
                </Link>{" "}
                and we&rsquo;ll resend it.
              </p>
            </section>

            {!user && (
              <section aria-labelledby="signin-heading" className="flex flex-col rounded-none bg-obsidian-950 p-6 text-white sm:p-8">
                <h2 id="signin-heading" className="text-2xl font-light text-white sm:text-3xl">
                  See every trip in one place
                </h2>
                <ul className="mt-5 space-y-3 text-base text-white/85">
                  {["All your bookings and vouchers", "Pickup times as soon as they're set", "Request cancellations online", "Review your guide after the tour"].map(
                    (t) => (
                      <li key={t} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-summit-400" aria-hidden="true" />
                        {t}
                      </li>
                    ),
                  )}
                </ul>
                <div className="mt-auto flex flex-wrap gap-3 pt-8">
                  <Link href="/login" className="golden-summit-btn inline-flex h-12 items-center rounded-full px-7 text-base">
                    Sign in
                  </Link>
                  <Link href="/register" className="inline-flex h-12 items-center rounded-full border border-white/25 px-6 text-base text-white hover:bg-white/10">
                    Create account
                  </Link>
                </div>
              </section>
            )}
          </div>
        )}

        {loading && (
          <div className="py-24 text-center" role="status">
            <RefreshCw className="mx-auto mb-3 h-7 w-7 animate-spin text-ocean-600" aria-hidden="true" />
            <p className="text-base text-slate-600">Loading your trips…</p>
          </div>
        )}

        {!loading && showList && (
          <>
            {lookupBookings !== null ? (
              <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ocean-50 px-5 py-4 text-sm text-obsidian-900 ring-1 ring-ocean-100">
                <p>
                  Showing verified booking result{lookupBookings.length === 1 ? "" : "s"} for <span className="font-mono font-medium">{lookupBookings[0]?.trip?.reference ?? lookupBookings[0]?.bookingReference}</span>.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setLookupBookings(null);
                      setLookupError("");
                      setSearchRef("");
                      setSearchEmail("");
                      setShowLookupForm(true);
                    }}
                    className="inline-flex h-9 items-center justify-center rounded-full border border-obsidian-900/15 bg-white px-4 text-xs font-medium text-obsidian-900 hover:bg-obsidian-50"
                  >
                    Look up another booking
                  </button>
                  {user && accountBookings.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setLookupBookings(null);
                        setShowLookupForm(false);
                      }}
                      className="text-xs font-medium text-ocean-700 underline underline-offset-2 hover:text-ocean-900"
                    >
                      Back to my trips
                    </button>
                  )}
                </div>
              </div>
            ) : user && !showLookupForm ? (
              <div className="mb-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowLookupForm(true)}
                  className="text-sm text-ocean-700 underline underline-offset-2 hover:text-ocean-900"
                >
                  Find a booking by reference
                </button>
              </div>
            ) : null}
            {/* Segmented tabs with counts */}
            <div
              role="group"
              aria-label="Show trips"
              // Sticks 16px below the navbar, like the other in-page bars.
              className="sticky top-[calc(var(--vc-header-h,80px)+16px)] z-20 inline-flex rounded-full bg-white p-1.5 shadow-[0_12px_24px_-20px_rgba(12,31,33,0.45)] ring-1 ring-obsidian-900/[0.07]"
            >
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={activeTab === t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm transition-colors ${
                    activeTab === t.id ? "bg-obsidian-900 text-white" : "text-slate-700 hover:bg-obsidian-900/[0.05]"
                  }`}
                >
                  {t.label}
                  <span
                    className={`inline-flex min-w-6 items-center justify-center rounded-full px-1.5 text-xs ${
                      activeTab === t.id ? "bg-white/15 text-white" : "bg-obsidian-900/[0.06] text-slate-700"
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              ))}
            </div>

            <section aria-label={`${tabs.find((t) => t.id === activeTab)?.label} trips`} className="mt-8">
              {displayBookings.length === 0 ? (
                <div className="flex flex-col items-center rounded-none bg-white px-6 py-16 text-center ring-1 ring-obsidian-900/[0.07]">
                  <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-ocean-50 text-ocean-700">
                    <Calendar className="h-7 w-7" aria-hidden="true" />
                  </span>
                  <h2 className="mt-5 text-2xl font-light text-obsidian-900">
                    {activeTab === "upcoming" ? "No upcoming trips yet" : activeTab === "past" ? "No past trips yet" : "No cancelled trips"}
                  </h2>
                  <p className="mt-2 max-w-md text-base text-slate-600">
                    {activeTab === "upcoming"
                      ? "When you book a tour or shuttle, it shows up here with your voucher and pickup details."
                      : "Trips will appear here once they've happened."}
                  </p>
                  {activeTab === "upcoming" && (
                    <Link href="/search" className="golden-summit-btn mt-7 inline-flex h-12 items-center gap-2 rounded-full px-7 text-base">
                      Explore experiences
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              ) : (
                <ul className="space-y-5">
                  {groupByTrip(displayBookings).map((group) =>
                    group.trip ? (
                      <li key={`trip-${group.trip.reference}`}>
                        <section aria-label={`${group.trip.title}, booking ${group.trip.reference}`} className="space-y-3">
                          <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-l-2 border-ocean-600 pl-4">
                            <div>
                              <p className="text-xs uppercase tracking-[0.18em] text-ocean-700">{group.trip.days}-day trip</p>
                              <h3 className="text-xl font-light text-obsidian-900">{group.trip.title}</h3>
                            </div>
                            <p className="text-sm text-slate-700">
                              Booking reference <span className="font-mono text-obsidian-900">{group.trip.reference}</span>
                            </p>
                          </header>
                          <ul className="space-y-5">{group.bookings.map(renderBooking)}</ul>
                        </section>
                      </li>
                    ) : (
                      renderBooking(group.bookings[0])
                    ),
                  )}
                </ul>
              )}
            </section>
          </>
        )}

        {/* Cancellation dialog */}
        {cancellingBooking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian-950/70 p-4 backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-labelledby="cancel-title" className="w-full max-w-md space-y-5 rounded-none bg-white p-6 shadow-2xl sm:p-8">
              <h2 id="cancel-title" className="text-2xl font-light text-obsidian-900">
                {instantCancel ? "Cancel this booking?" : "Request cancellation"}
              </h2>
              <p className="text-base text-slate-700">
                <span className="font-mono">{cancellingBooking.bookingReference}</span> ·{" "}
                {tourDisplayName(cancellingBooking.tourDeparture.tour)} on {cancellingBooking.tourDeparture.date}
              </p>
              {cancelPolicy && !cancelPolicy.open && (
                <p className="rounded-2xl bg-summit-100 p-4 text-sm text-obsidian-900">
                  The cancellation deadline for this booking has passed, so the policy gives no refund. You can still ask: our team reviews every request.
                </p>
              )}
              {cancelPolicy && (
                <div className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
                  <p className="text-base">{cancellationShort(cancelPolicy.category, cancelPolicy.multiDay)}</p>
                  <p className="mt-1">
                    {cancellationSentence(cancelPolicy.category, cancelPolicy.multiDay)} Refunds take 5–10 business days.{" "}
                    <a href={POLICY_URL} className="underline underline-offset-2">
                      Full policy
                    </a>
                  </p>
                </div>
              )}
              {!instantCancel && (
                <div>
                  <label htmlFor="cancel-reason" className="mb-1.5 block text-sm text-slate-700">
                    Reason (optional)
                  </label>
                  <textarea
                    id="cancel-reason"
                    rows={3}
                    maxLength={500}
                    value={cancelReason}
                    disabled={cancellingLoading || cancelMessage?.type === "success"}
                    onChange={(e) => setCancelReason(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-obsidian-900 focus:border-ocean-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-ocean-600"
                  />
                  <p className="mt-1.5 text-sm text-slate-600">
                    Nothing changes until our team reviews your request. If it&rsquo;s approved, the booking is cancelled and any refund follows the policy above as
                    it stood when you asked.
                  </p>
                </div>
              )}
              {cancelMessage && (
                <p
                  role="alert"
                  className={`flex items-center gap-2 rounded-xl px-4 py-3 text-sm ${
                    cancelMessage.type === "success" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"
                  }`}
                >
                  {cancelMessage.type === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" /> : <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  {cancelMessage.text}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  disabled={cancellingLoading}
                  onClick={() => {
                    setCancellingBooking(null);
                    setCancelMessage(null);
                  }}
                  className="inline-flex h-11 items-center rounded-full border border-obsidian-900/10 px-5 text-sm text-obsidian-900 hover:bg-obsidian-50"
                >
                  Keep booking
                </button>
                <button
                  type="button"
                  disabled={cancellingLoading || cancelMessage?.type === "success"}
                  onClick={handleCancelConfirm}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-red-700 px-5 text-sm text-white hover:bg-red-800 disabled:opacity-60"
                >
                  {cancellingLoading && <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {instantCancel ? "Cancel booking" : "Send request"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Review dialog */}
        {reviewModalBooking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian-950/70 p-4 backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-labelledby="review-title" className="w-full max-w-lg space-y-5 rounded-none bg-white p-6 shadow-2xl sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="review-title" className="text-2xl font-light text-obsidian-900">
                    How was your day?
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">{reviewModalBooking.tourDeparture.tour?.title ? tourDisplayName(reviewModalBooking.tourDeparture.tour) : null}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewModalBooking(null)}
                  aria-label="Close"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-obsidian-900/10 text-obsidian-900 hover:bg-obsidian-50"
                >
                  <XCircle className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <form onSubmit={handleSubmitReview} className="space-y-4">
                <div>
                  <span id="review-rating-label" className="mb-1.5 block text-sm text-slate-700">
                    Your rating
                  </span>
                  <div role="radiogroup" aria-labelledby="review-rating-label" className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        type="button"
                        key={star}
                        role="radio"
                        aria-checked={reviewRating === star}
                        aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
                        onClick={() => setReviewRating(star)}
                        className="rounded-lg p-1.5 transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ocean-600"
                      >
                        <Star className={`h-7 w-7 ${star <= reviewRating ? "fill-summit-500 text-summit-500" : "text-slate-300"}`} aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                </div>
                <label className="block">
                  <span className="mb-1.5 block text-sm text-slate-700">Headline</span>
                  <input
                    type="text"
                    required
                    placeholder="An unforgettable sunrise at Moraine Lake"
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    className="h-12 w-full rounded-xl border border-obsidian-900/10 px-4 text-base text-obsidian-900 placeholder:text-slate-400 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-600/30"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm text-slate-700">Your review</span>
                  <textarea
                    rows={4}
                    required
                    placeholder="Your guide, the stops, the views…"
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    className="w-full rounded-xl border border-obsidian-900/10 p-4 text-base text-obsidian-900 placeholder:text-slate-400 focus:border-ocean-600 focus:outline-none focus:ring-2 focus:ring-ocean-600/30"
                  />
                </label>
                {reviewStatus && reviewStatus !== "SUCCESS" && (
                  <p role="alert" className="flex items-center gap-2 text-sm text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {reviewStatus}
                  </p>
                )}
                {reviewStatus === "SUCCESS" && (
                  <p role="status" className="flex items-center gap-2 text-sm text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Thank you, your review is posted.
                  </p>
                )}
                <div className="flex justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setReviewModalBooking(null)}
                    className="inline-flex h-11 items-center rounded-full border border-obsidian-900/10 px-5 text-sm text-obsidian-900 hover:bg-obsidian-50"
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={submittingReview} className="golden-summit-btn inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm">
                    {submittingReview && <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    Post review
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
