"use client";

import React, { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface ColdChainRouteMapProps {
  optimizedRouteGeoJson: string | null;
  routeSource: string;
  isVisible: boolean;
  heightClass?: string;
}

interface ParsedFeature {
  type?: string;
  properties?: Record<string, unknown>;
  geometry?: {
    type?: string;
    coordinates?: unknown;
  };
}

interface ParsedGeoJson {
  type?: string;
  features?: ParsedFeature[];
}

function escapeHtml(raw: unknown): string {
  const str = String(raw ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createDepotIcon(): L.DivIcon {
  return L.divIcon({
    className: "agrobid-map-marker",
    html: `<div style="width:32px;height:32px;border-radius:9999px;background:#143D28;color:#FFFFFF;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(15,23,42,0.38);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:11px;font-family:system-ui,sans-serif;">CT</div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
  });
}

function createStopIcon(stopOrder: number, isOsrm: boolean): L.DivIcon {
  const bg = isOsrm ? "#1F6A43" : "#0284C7";
  return L.divIcon({
    className: "agrobid-map-marker",
    html: `<div style="width:30px;height:30px;border-radius:9999px;background:${bg};color:#FFFFFF;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;font-family:system-ui,sans-serif;">${stopOrder}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -15],
  });
}

export default function ColdChainRouteMap({
  optimizedRouteGeoJson,
  routeSource,
  isVisible,
  heightClass = "h-72 sm:h-80",
}: ColdChainRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const boundsRef = useRef<L.LatLngBounds | null>(null);

  const parsed = useMemo<ParsedGeoJson | null>(() => {
    if (!optimizedRouteGeoJson) return null;
    try {
      return JSON.parse(optimizedRouteGeoJson) as ParsedGeoJson;
    } catch {
      return null;
    }
  }, [optimizedRouteGeoJson]);

  const isOsrm = routeSource === "OSRM";

  // Khởi tạo đúng 1 instance Leaflet trên container và hủy sạch trong cleanup (tương thích React 19 Strict Mode)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [10.18, 105.85],
      zoom: 9,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      boundsRef.current = null;
    };
  }, []);

  // Vẽ lại tuyến đường và các marker đánh số khi GeoJSON thay đổi
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const bounds = L.latLngBounds([]);

    const features = Array.isArray(parsed?.features) ? parsed.features : [];
    for (const feature of features) {
      const geom = feature.geometry;
      const props = feature.properties ?? {};
      if (!geom?.type) continue;

      if (geom.type === "LineString" && Array.isArray(geom.coordinates)) {
        // GeoJSON lưu [lng, lat] -> đổi sang Leaflet [lat, lng]
        const latLngs: [number, number][] = [];
        for (const pt of geom.coordinates) {
          if (
            Array.isArray(pt) &&
            pt.length >= 2 &&
            typeof pt[0] === "number" &&
            typeof pt[1] === "number"
          ) {
            const pair: [number, number] = [pt[1], pt[0]];
            latLngs.push(pair);
            bounds.extend(pair);
          }
        }

        if (latLngs.length >= 2) {
          L.polyline(latLngs, {
            color: isOsrm ? "#1F6A43" : "#0284C7",
            weight: isOsrm ? 4.5 : 3.5,
            opacity: 0.9,
            dashArray: isOsrm ? undefined : "8 8",
            lineJoin: "round",
          }).addTo(group);
        }
      } else if (geom.type === "Point" && Array.isArray(geom.coordinates)) {
        const lng = geom.coordinates[0];
        const lat = geom.coordinates[1];
        if (typeof lng !== "number" || typeof lat !== "number") continue;

        const pos: [number, number] = [lat, lng];
        bounds.extend(pos);

        if (props.kind === "depot") {
          const label = escapeHtml(props.label || "Trung tâm điều phối Cần Thơ");
          L.marker(pos, { icon: createDepotIcon() })
            .bindPopup(
              `<div style="font-family:system-ui,sans-serif;font-size:13px;line-height:1.45;">
                <div style="font-weight:800;color:#143D28;margin-bottom:2px;">Điểm xuất phát</div>
                <div>${label}</div>
                <div style="font-family:monospace;font-size:11px;color:#57534E;margin-top:4px;">${lat.toFixed(4)}, ${lng.toFixed(4)}</div>
              </div>`
            )
            .addTo(group);
        } else if (props.kind === "stop") {
          const stopOrder = Number(props.stopOrder || 1);
          const cropName = escapeHtml(props.cropName || "Lô nông sản");
          const origin = escapeHtml(props.origin || "ĐBSCL");
          const farmerName = escapeHtml(props.farmerName || "");
          const temp = props.requiredColdTempCelsius ?? "";
          const weight = Number(props.estimatedWeightKg || 0).toLocaleString("vi-VN");
          const legKm = Number(props.legDistanceKm || 0).toFixed(1);

          L.marker(pos, { icon: createStopIcon(stopOrder, isOsrm) })
            .bindPopup(
              `<div style="font-family:system-ui,sans-serif;font-size:13px;line-height:1.45;min-width:190px;">
                <div style="font-weight:800;color:#143D28;margin-bottom:2px;">Điểm #${stopOrder}: ${cropName}</div>
                <div style="color:#44403C;">${origin}</div>
                ${farmerName ? `<div style="color:#57534E;font-size:12px;">${farmerName}</div>` : ""}
                <div style="margin-top:6px;padding-top:6px;border-top:1px solid #E7E5E4;font-size:12px;display:flex;justify-content:space-between;gap:8px;">
                  <span><strong>Nhiệt chuẩn:</strong> ${escapeHtml(temp)}°C</span>
                  <span><strong>${weight} kg</strong></span>
                </div>
                <div style="font-size:11px;color:#57534E;margin-top:2px;">Chặng chim bay: ~${legKm} km</div>
              </div>`
            )
            .addTo(group);
        }
      }
    }

    boundsRef.current = bounds.isValid() ? bounds : null;
    if (isVisible && bounds.isValid()) {
      map.invalidateSize();
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
    }
  }, [parsed, isOsrm, isVisible]);

  // Chống lỗi khung xám 0x0 khi bản đồ chuyển từ tab className="hidden" sang "block"
  useEffect(() => {
    if (!isVisible) return;
    const map = mapRef.current;
    if (!map) return;

    const refresh = () => {
      map.invalidateSize();
      if (boundsRef.current && boundsRef.current.isValid()) {
        map.fitBounds(boundsRef.current, { padding: [36, 36], maxZoom: 13 });
      }
    };

    const rafId = window.requestAnimationFrame(refresh);
    const timerId = window.setTimeout(refresh, 120);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [isVisible]);

  return (
    <div className="relative rounded-2xl overflow-hidden border border-[#C5D2BC] bg-stone-100">
      <div
        ref={containerRef}
        className={`w-full ${heightClass} z-0`}
        aria-label="Bản đồ lộ trình thu gom xe lạnh"
      />
      <div className="absolute top-3 right-3 z-[400] pointer-events-none flex items-center gap-2">
        <span
          className={`px-3 py-1 rounded-full text-xs font-extrabold shadow-sm border ${
            isOsrm
              ? "bg-emerald-950/90 text-white border-emerald-400/40"
              : "bg-sky-900/90 text-white border-sky-300/40"
          }`}
        >
          {isOsrm ? "Đường bộ OSRM" : "Dự phòng Haversine"}
        </span>
      </div>
    </div>
  );
}
