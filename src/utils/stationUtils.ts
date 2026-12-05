/**
 * Shared formatting and filtering helpers for normalized GoaCharge stations.
 */

import type { GoaChargeStation } from "../types/station";
import { haversineDistanceKm } from "./geoUtils";

/** Returns the maximum connector power in kW for a station, or null if unreported. */
export function getMaxPowerKW(station: GoaChargeStation): number | null {
  return station.connections.reduce<number | null>(
    (max, c) => (c.powerKW != null ? (max == null ? c.powerKW : Math.max(max, c.powerKW)) : max),
    null
  );
}

/** Formats standard OCM connector type IDs or custom BEE names into readable labels. */
export function getConnectorTypeName(typeId: number | null, customName?: string | null): string {
  if (customName) return customName;
  switch (typeId) {
    case 33:
      return "CCS-2 (DC)";
    case 25:
      return "Type 2 (AC)";
    case 1036:
      return "Type 2 Cable";
    case 2:
      return "CHAdeMO";
    case 28:
      return "GB/T (DC)";
    default:
      return typeId ? `Connector #${typeId}` : "Standard EV Plug";
  }
}

/** Formats OCM current type ID into a concise label. */
export function getCurrentTypeName(currentTypeId: number | null): string {
  switch (currentTypeId) {
    case 30:
      return "DC Fast";
    case 20:
      return "AC 3-Phase";
    case 10:
      return "AC 1-Phase";
    default:
      return "";
  }
}

/** Returns a displayable operator label without inventing unknown names. */
export function getOperatorLabel(station: GoaChargeStation): string {
  if (station.operatorName) return station.operatorName;
  if (station.operatorId != null) return `OCM Operator #${station.operatorId}`;
  return "Operator not specified";
}

/** Returns a concise provenance label for a station. */
export function getSourceLabel(station: GoaChargeStation): string {
  if (station.sources && station.sources.length > 1) return "OCM + BEE";
  return station.source === "bee" ? "BEE Goa" : "Open Charge Map";
}

/**
 * Computes the minimum distance in km from a station to a route polyline
 * by sampling route coordinates (fast approximation for Goa-scale routes).
 */
export function minDistanceToRouteKm(
  station: GoaChargeStation,
  routeCoords: [number, number][]
): number {
  if (routeCoords.length === 0) return Infinity;

  // Sample dense polylines so large routes stay fast while preserving ~200m resolution
  const step = routeCoords.length > 400 ? Math.ceil(routeCoords.length / 400) : 1;
  let minKm = Infinity;

  for (let i = 0; i < routeCoords.length; i += step) {
    const [lng, lat] = routeCoords[i];
    const d = haversineDistanceKm(station.latitude, station.longitude, lat, lng);
    if (d < minKm) minKm = d;
  }

  // Always check final coordinate
  const [lastLng, lastLat] = routeCoords[routeCoords.length - 1];
  const lastDist = haversineDistanceKm(station.latitude, station.longitude, lastLat, lastLng);
  return Math.min(minKm, lastDist);
}
