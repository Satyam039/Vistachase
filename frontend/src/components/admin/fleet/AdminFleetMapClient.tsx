"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Compass, ExternalLink, MapPin, Navigation, Phone, Radio, RefreshCw, Truck } from "lucide-react";
import { AdminHeader, StaffSignIn } from "@/components/admin/AdminHeader";
import { FleetMap, type FleetMarkerItem } from "@/components/tracking/FleetMap";

interface FleetVehicle {
  vehicleId: string;
  name: string;
  type: string;
  capacity: number;
  licensePlate: string;
  trackingDeviceId: string | null;
  vehicleStatus: string;
  latestPosition: {
    latitude: number;
    longitude: number;
    heading: number;
    speedKmh: number;
    accuracyMeters: number | null;
    source: string;
    timestamp: string;
  } | null;
  staleSeconds: number | null;
  isStale: boolean;
  activeRun: {
    id: string;
    name: string;
    date: string;
    departureTime: string | null;
    status: string;
    driverName: string | null;
    driverPhone: string | null;
    trackingToken: string | null;
    totalPassengers: number;
    boardedPassengers: number;
  } | null;
}

const pad = (n: number) => String(n).padStart(2, "0");
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function formatAge(ts?: string | null): string {
  if (!ts) return "No GPS signal yet";
  const sec = Math.max(0, Math.floor((Date.now() - new Date(ts).getTime()) / 1000));
  if (sec < 10) return "Just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

export default function AdminFleetMapClient() {
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [vehicles, setVehicles] = useState<FleetVehicle[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauthorized, setUnauthorized] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const esRef = useRef<EventSource | null>(null);

  const fetchSnapshot = useCallback(async (date: string) => {
    try {
      const res = await fetch(`/api/track/admin/fleet?date=${encodeURIComponent(date)}`, { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setUnauthorized(true);
        esRef.current?.close();
        esRef.current = null;
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error);
      setUnauthorized(false);
      setError(null);
      setVehicles(data.vehicles ?? []);
    } catch {
      setError("Couldn't load live fleet telemetry.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Recompute relative ping ages smoothly every 5s
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setLoading(true);
    void fetchSnapshot(selectedDate);

    let es: EventSource | null = null;
    if (typeof EventSource !== "undefined" && !unauthorized) {
      es = new EventSource(`/api/track/admin/stream?date=${encodeURIComponent(selectedDate)}`);
      esRef.current = es;
      es.addEventListener("open", () => {
        setStreamConnected(true);
      });
      es.addEventListener("snapshot", (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { vehicles?: FleetVehicle[] };
          if (parsed.vehicles) {
            setVehicles(parsed.vehicles);
            setUnauthorized(false);
            setError(null);
            setLoading(false);
          }
        } catch {
          // Ignore malformed frame
        }
      });
      es.addEventListener("ping", (ev) => {
        try {
          const ping = JSON.parse((ev as MessageEvent).data) as {
            vehicleId?: unknown;
            latitude?: unknown;
            longitude?: unknown;
            heading?: unknown;
            speedKmh?: unknown;
            accuracyMeters?: unknown;
            source?: unknown;
            timestamp?: unknown;
          };
          if (
            typeof ping.vehicleId !== "string" ||
            typeof ping.latitude !== "number" ||
            typeof ping.longitude !== "number"
          ) {
            return;
          }
          const safeHeading = typeof ping.heading === "number" && Number.isFinite(ping.heading) ? ping.heading : 0;
          const safeSpeed = typeof ping.speedKmh === "number" && Number.isFinite(ping.speedKmh) ? ping.speedKmh : 0;
          const safeAcc = typeof ping.accuracyMeters === "number" && Number.isFinite(ping.accuracyMeters) ? ping.accuracyMeters : null;
          const safeSource = typeof ping.source === "string" ? ping.source : "DRIVER_WEB";
          const safeTs = typeof ping.timestamp === "string" ? ping.timestamp : new Date().toISOString();
          setVehicles((prev) =>
            prev.map((v) =>
              v.vehicleId !== ping.vehicleId
                ? v
                : {
                    ...v,
                    isStale: false,
                    staleSeconds: 0,
                    latestPosition: {
                      latitude: ping.latitude as number,
                      longitude: ping.longitude as number,
                      heading: safeHeading,
                      speedKmh: safeSpeed,
                      accuracyMeters: safeAcc,
                      source: safeSource,
                      timestamp: safeTs,
                    },
                  }
            )
          );
        } catch {
          // Ignore malformed ping
        }
      });
      es.addEventListener("error", () => {
        setStreamConnected(false);
      });
    }

    // Automatic REST fallback polling if SSE drops
    pollRef.current = setInterval(() => {
      if (document.visibilityState === "visible" && !unauthorized) {
        void fetchSnapshot(selectedDate);
      }
    }, 12_000);

    return () => {
      es?.close();
      esRef.current = null;
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [selectedDate, fetchSnapshot, unauthorized]);

  const mapMarkers: FleetMarkerItem[] = useMemo(
    () =>
      vehicles
        .filter((v) => v.latestPosition !== null)
        .map((v) => {
          const pos = v.latestPosition!;
          const ageSec = Math.floor((nowMs - new Date(pos.timestamp).getTime()) / 1000);
          return {
            vehicleId: v.vehicleId,
            name: v.name,
            licensePlate: v.licensePlate,
            latitude: pos.latitude,
            longitude: pos.longitude,
            heading: pos.heading,
            speedKmh: pos.speedKmh,
            isStale: ageSec > 120,
            runName: v.activeRun?.name ?? null,
          };
        }),
    [vehicles, nowMs]
  );

  const liveCount = vehicles.filter((v) => {
    if (!v.latestPosition) return false;
    return nowMs - new Date(v.latestPosition.timestamp).getTime() <= 120_000;
  }).length;
  const activeRunsCount = vehicles.filter((v) => v.activeRun && v.activeRun.status !== "COMPLETED").length;

  return (
    <div className="min-h-screen bg-obsidian-50 text-obsidian-900">
      <AdminHeader
        current="/admin/live-fleet"
        eyebrow="Staff · Telemetry"
        title="Live fleet tracking"
        subtitle="Real-time GPS vehicle positions, active driver runs, and guest tracking links."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-xs font-medium ring-1 ${
                streamConnected ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-obsidian-100 text-slate-700 ring-obsidian-900/10"
              }`}
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              {streamConnected ? "Live SSE Connected" : "Polling Sync"}
            </span>
            <input
              type="date"
              aria-label="Fleet schedule date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-10 rounded-full border border-obsidian-900/15 bg-white px-4 text-sm text-obsidian-900"
            />
            <button
              type="button"
              onClick={() => void fetchSnapshot(selectedDate)}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-obsidian-900/15 bg-white px-4 text-sm text-obsidian-900 hover:bg-obsidian-50"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </button>
          </div>
        }
      />

      <div className="mx-auto max-w-7xl space-y-6 px-page py-8">
        {unauthorized ? (
          <StaffSignIn />
        ) : (
          <>
            {error && (
              <p role="alert" className="flex items-center gap-2 rounded-2xl bg-red-50 px-5 py-4 text-sm text-red-800 ring-1 ring-red-200">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {error}
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-4">
              <div className="bg-white p-5 ring-1 ring-obsidian-900/[0.07]">
                <p className="text-xs uppercase tracking-[0.18em] text-slate-600">Total active vehicles</p>
                <p className="mt-2 text-3xl font-light tabular-nums text-obsidian-900">{vehicles.length}</p>
              </div>
              <div className="bg-white p-5 ring-1 ring-obsidian-900/[0.07]">
                <p className="text-xs uppercase tracking-[0.18em] text-slate-600">Live GPS (&lt;2 min)</p>
                <p className="mt-2 text-3xl font-light tabular-nums text-ocean-700">{liveCount}</p>
              </div>
              <div className="bg-white p-5 ring-1 ring-obsidian-900/[0.07]">
                <p className="text-xs uppercase tracking-[0.18em] text-slate-600">Active runs today</p>
                <p className="mt-2 text-3xl font-light tabular-nums text-obsidian-900">{activeRunsCount}</p>
              </div>
              <div className="bg-white p-5 ring-1 ring-obsidian-900/[0.07]">
                <p className="text-xs uppercase tracking-[0.18em] text-slate-600">Signal delayed / none</p>
                <p className="mt-2 text-3xl font-light tabular-nums text-amber-700">{vehicles.length - liveCount}</p>
              </div>
            </div>

            {loading ? (
              <div className="bg-white p-12 text-center text-slate-600 ring-1 ring-obsidian-900/[0.07]">Loading live fleet map…</div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
                <section className="overflow-hidden bg-white ring-1 ring-obsidian-900/[0.07]">
                  <div className="flex items-center justify-between border-b border-obsidian-900/[0.06] px-6 py-4">
                    <h2 className="flex items-center gap-2 text-base font-medium text-obsidian-900">
                      <Compass className="h-4 w-4 text-ocean-600" aria-hidden="true" />
                      Corridor Map ({mapMarkers.length} with GPS)
                    </h2>
                    <span className="text-xs text-slate-600">Select a vehicle to focus</span>
                  </div>
                  {mapMarkers.length > 0 ? (
                    <FleetMap vehicles={mapMarkers} selectedVehicleId={selectedVehicleId} onSelectVehicle={setSelectedVehicleId} />
                  ) : (
                    <div className="flex h-[26rem] flex-col items-center justify-center p-8 text-center text-slate-600">
                      <Truck className="h-9 w-9 text-slate-400" aria-hidden="true" />
                      <p className="mt-3 text-base text-obsidian-900">No GPS coordinates received yet</p>
                      <p className="mt-1 max-w-md text-sm text-slate-600">
                        Drivers can tap <strong>Start Live GPS</strong> in the <Link href="/driver" className="text-ocean-600 underline">Driver Console</Link>, or hardware telematics pings can stream directly here.
                      </p>
                    </div>
                  )}
                </section>

                <aside className="space-y-3">
                  {vehicles.map((v) => {
                    const pos = v.latestPosition;
                    const fresh = pos ? Date.now() - new Date(pos.timestamp).getTime() <= 120_000 : false;
                    const isSelected = selectedVehicleId === v.vehicleId;
                    return (
                      <div
                        key={v.vehicleId}
                        onClick={() => pos && setSelectedVehicleId(v.vehicleId)}
                        className={`cursor-pointer bg-white p-5 ring-1 transition ${
                          isSelected ? "ring-2 ring-ocean-600" : "ring-obsidian-900/[0.07] hover:ring-obsidian-900/20"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-medium text-obsidian-900">{v.name}</h3>
                            <p className="mt-0.5 font-mono text-xs text-slate-600">{v.licensePlate}</p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              fresh ? "bg-emerald-50 text-emerald-800" : pos ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {fresh ? "LIVE" : pos ? "STALE" : "OFFLINE"}
                          </span>
                        </div>

                        {v.activeRun ? (
                          <div className="mt-3 space-y-1 border-t border-obsidian-900/[0.06] pt-3 text-sm">
                            <p className="text-obsidian-900">
                              {v.activeRun.name} <span className="text-xs text-slate-600">({v.activeRun.status})</span>
                            </p>
                            <p className="text-xs text-slate-600">
                              Driver: {v.activeRun.driverName || "Unassigned"} · Guests: {v.activeRun.boardedPassengers}/{v.activeRun.totalPassengers}
                            </p>
                            {v.activeRun.driverPhone && (
                              <a
                                href={`tel:${v.activeRun.driverPhone}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-xs text-ocean-600 hover:underline"
                              >
                                <Phone className="h-3 w-3" aria-hidden="true" /> {v.activeRun.driverPhone}
                              </a>
                            )}
                          </div>
                        ) : (
                          <p className="mt-3 border-t border-obsidian-900/[0.06] pt-3 text-xs text-slate-500">No run scheduled on {selectedDate}</p>
                        )}

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                          <span className="flex items-center gap-1">
                            <Navigation className="h-3 w-3 text-ocean-600" aria-hidden="true" />
                            {pos ? `${pos.speedKmh} km/h · ${formatAge(pos.timestamp)}` : "No ping"}
                          </span>
                          {v.activeRun?.trackingToken && (
                            <Link
                              href={`/track/${v.activeRun.trackingToken}`}
                              target="_blank"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 text-ocean-600 hover:underline"
                            >
                              Guest view <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                        {pos && (
                          <p className="mt-1 flex items-center gap-1 font-mono text-[11px] text-slate-500">
                            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                            {pos.latitude.toFixed(5)}, {pos.longitude.toFixed(5)} ·{" "}
                            {pos.source === "DEVICE" ? "Device" : pos.source === "SIMULATED" ? "Simulated" : "Driver app"}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </aside>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
