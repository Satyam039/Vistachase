"use client";

import { useEffect, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as MlMap, Marker } from "maplibre-gl";

const STYLE = "https://tiles.openfreemap.org/styles/positron";

export interface FleetMarkerItem {
  vehicleId: string;
  name: string;
  licensePlate: string;
  latitude: number;
  longitude: number;
  heading: number;
  speedKmh: number;
  isStale: boolean;
  runName?: string | null;
}

interface FleetMapProps {
  vehicles: FleetMarkerItem[];
  selectedVehicleId?: string | null;
  onSelectVehicle?: (vehicleId: string) => void;
  onError?: () => void;
  label?: string;
}

interface MarkerHandle {
  marker: Marker;
  halo: HTMLSpanElement;
  circle: HTMLSpanElement;
  arrow: HTMLSpanElement;
  caption: HTMLSpanElement;
}

function createMarkerDom(item: FleetMarkerItem, selected: boolean): { el: HTMLButtonElement } & Omit<MarkerHandle, "marker"> {
  const el = document.createElement("button");
  el.type = "button";
  el.ariaLabel = `${item.name} (${item.licensePlate})`;
  el.className = "group relative flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-summit-400";

  const halo = document.createElement("span");
  halo.className = item.isStale ? "hidden" : "absolute -inset-2 rounded-full bg-ocean-500/25 motion-safe:animate-ping";

  const circle = document.createElement("span");
  circle.className = `relative flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-white ${
    item.isStale ? "bg-amber-500" : "bg-ocean-600"
  } ${selected ? "ring-4 ring-summit-400" : ""} shadow-md text-white text-[11px] font-semibold`;

  const arrow = document.createElement("span");
  arrow.style.display = "inline-block";
  const headingDeg = Number.isFinite(Number(item.heading)) ? Math.round(Number(item.heading)) : 0;
  arrow.style.transform = `rotate(${headingDeg}deg)`;
  arrow.textContent = "▲";
  circle.appendChild(arrow);

  const caption = document.createElement("span");
  caption.className = "pointer-events-none absolute top-9 whitespace-nowrap rounded-full bg-obsidian-950/90 px-2.5 py-0.5 text-[11px] text-white shadow";
  caption.textContent = item.name;

  el.append(halo, circle, caption);
  return { el, halo, circle, arrow, caption };
}

function updateMarkerDom(handle: MarkerHandle, item: FleetMarkerItem, selected: boolean) {
  handle.halo.className = item.isStale ? "hidden" : "absolute -inset-2 rounded-full bg-ocean-500/25 motion-safe:animate-ping";
  handle.circle.className = `relative flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-white ${
    item.isStale ? "bg-amber-500" : "bg-ocean-600"
  } ${selected ? "ring-4 ring-summit-400" : ""} shadow-md text-white text-[11px] font-semibold`;
  const headingDeg = Number.isFinite(Number(item.heading)) ? Math.round(Number(item.heading)) : 0;
  handle.arrow.style.transform = `rotate(${headingDeg}deg)`;
  handle.caption.textContent = item.name;
}

export function FleetMap({ vehicles, selectedVehicleId, onSelectVehicle, onError, label = "Live fleet map" }: FleetMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const handlesRef = useRef<Map<string, MarkerHandle>>(new Map());
  const mlModuleRef = useRef<typeof import("maplibre-gl") | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const fitOnceRef = useRef(false);
  const vehiclesRef = useRef(vehicles);
  const onSelectRef = useRef(onSelectVehicle);

  vehiclesRef.current = vehicles;
  onSelectRef.current = onSelectVehicle;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ml = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;
        mlModuleRef.current = ml;
        const m = new ml.Map({
          container: containerRef.current,
          style: STYLE,
          center: [-115.65, 51.2],
          zoom: 9.5,
          cooperativeGestures: true,
          attributionControl: { compact: true },
        });
        mapRef.current = m;
        m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
        m.on("load", () => {
          if (!cancelled) setMapReady(true);
        });
      } catch (err) {
        console.warn("FleetMap unavailable", err);
        if (!cancelled) onError?.();
      }
    })();

    const handles = handlesRef.current;
    return () => {
      cancelled = true;
      handles.forEach((h) => h.marker.remove());
      handles.clear();
      mapRef.current?.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = mapRef.current;
    const ml = mlModuleRef.current;
    if (!m || !ml || !mapReady) return;

    const currentIds = new Set(vehicles.map((v) => v.vehicleId));
    handlesRef.current.forEach((h, id) => {
      if (!currentIds.has(id)) {
        h.marker.remove();
        handlesRef.current.delete(id);
      }
    });

    const bounds = new ml.LngLatBounds();
    let hasBounds = false;

    for (const item of vehicles) {
      hasBounds = true;
      bounds.extend([item.longitude, item.latitude]);
      const isSelected = item.vehicleId === selectedVehicleId;
      const existing = handlesRef.current.get(item.vehicleId);
      if (existing) {
        existing.marker.setLngLat([item.longitude, item.latitude]);
        updateMarkerDom(existing, item, isSelected);
      } else {
        const dom = createMarkerDom(item, isSelected);
        dom.el.addEventListener("click", () => onSelectRef.current?.(item.vehicleId));
        const marker = new ml.Marker({ element: dom.el }).setLngLat([item.longitude, item.latitude]).addTo(m);
        handlesRef.current.set(item.vehicleId, { marker, ...dom });
      }
    }

    if (hasBounds && !fitOnceRef.current) {
      fitOnceRef.current = true;
      m.fitBounds(bounds, { padding: 72, maxZoom: 13 });
    }
  }, [vehicles, selectedVehicleId, mapReady]);

  useEffect(() => {
    const m = mapRef.current;
    if (!m || !mapReady || !selectedVehicleId) return;
    const target = vehiclesRef.current.find((v) => v.vehicleId === selectedVehicleId);
    if (target) {
      m.easeTo({ center: [target.longitude, target.latitude], zoom: Math.max(m.getZoom(), 12), duration: 700 });
    }
  }, [selectedVehicleId, mapReady]);

  return <div ref={containerRef} role="region" aria-label={label} className="h-[26rem] w-full sm:h-[34rem]" />;
}
