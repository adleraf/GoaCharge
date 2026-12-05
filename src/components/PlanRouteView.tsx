import { useMemo, useState } from "react";
import type { GoaChargeStation } from "../types/station";
import type { UserCoords } from "../hooks/useGeolocation";
import {
  fetchDrivingRoute,
  getUserLocation,
  type RouteData,
} from "../services/routeService";
import { formatDistance } from "../utils/geoUtils";
import {
  getMaxPowerKW,
  getOperatorLabel,
  minDistanceToRouteKm,
} from "../utils/stationUtils";

interface PlanRouteViewProps {
  stations: GoaChargeStation[];
  loading: boolean;
  userLocation: UserCoords | null;
  initialDestination: GoaChargeStation | null;
  onShowRouteOnMap: (route: RouteData, destinationStation: GoaChargeStation) => void;
  onViewStationOnMap: (station: GoaChargeStation) => void;
  onToggleMobileMenu: () => void;
}

type OriginMode = "gps" | "station";

export function PlanRouteView({
  stations,
  loading,
  userLocation,
  initialDestination,
  onShowRouteOnMap,
  onViewStationOnMap,
  onToggleMobileMenu,
}: PlanRouteViewProps) {
  const [originMode, setOriginMode] = useState<OriginMode>("gps");
  const [originStationId, setOriginStationId] = useState<string>("");
  const [destinationId, setDestinationId] = useState<string>(() =>
    initialDestination ? String(initialDestination.ocmId) : ""
  );
  const [destFilter, setDestFilter] = useState<"all" | "fast" | "dc" | "ac">("all");
  const [destSearch, setDestSearch] = useState("");

  const [plannedRoute, setPlannedRoute] = useState<RouteData | null>(null);
  const [plannedDestStation, setPlannedDestStation] = useState<GoaChargeStation | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const sortedStations = useMemo(
    () => [...stations].sort((a, b) => a.name.localeCompare(b.name)),
    [stations]
  );

  const filteredDestinations = useMemo(() => {
    let list = sortedStations;

    if (destFilter === "fast") {
      list = list.filter((s) =>
        s.connections.some((c) => (c.powerKW != null && c.powerKW >= 50) || c.levelId === 3)
      );
    } else if (destFilter === "dc") {
      list = list.filter((s) => s.connections.some((c) => c.currentTypeId === 30));
    } else if (destFilter === "ac") {
      list = list.filter((s) =>
        s.connections.some((c) => c.currentTypeId === 10 || c.currentTypeId === 20)
      );
    }

    const q = destSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.town && s.town.toLowerCase().includes(q)) ||
          (s.operatorName && s.operatorName.toLowerCase().includes(q))
      );
    }

    return list;
  }, [sortedStations, destFilter, destSearch]);

  const selectedOriginStation = useMemo(
    () => stations.find((s) => String(s.ocmId) === originStationId) ?? null,
    [stations, originStationId]
  );

  const selectedDestStation = useMemo(
    () => stations.find((s) => String(s.ocmId) === destinationId) ?? null,
    [stations, destinationId]
  );

  // Real stations along the calculated driving polyline (within 3 km of route)
  const stationsAlongRoute = useMemo(() => {
    if (!plannedRoute || !plannedDestStation) return [];
    const coords = plannedRoute.geometry.coordinates;

    return stations
      .filter(
        (s) =>
          s.ocmId !== plannedDestStation.ocmId &&
          s.ocmId !== selectedOriginStation?.ocmId
      )
      .map((station) => ({
        station,
        detourKm: minDistanceToRouteKm(station, coords),
        maxPower: getMaxPowerKW(station),
      }))
      .filter((item) => item.detourKm <= 3)
      .sort((a, b) => a.detourKm - b.detourKm)
      .slice(0, 8);
  }, [plannedRoute, plannedDestStation, stations, selectedOriginStation]);

  const handleCalculateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDestStation) {
      setRouteError("Please select a destination charging station.");
      return;
    }

    setCalculating(true);
    setRouteError(null);

    try {
      let originCoords: [number, number];

      if (originMode === "gps") {
        originCoords = userLocation
          ? [userLocation.longitude, userLocation.latitude]
          : await getUserLocation();
      } else {
        if (!selectedOriginStation) {
          throw new Error("Please choose a starting location from the station list.");
        }
        if (selectedOriginStation.ocmId === selectedDestStation.ocmId) {
          throw new Error("Origin and destination must be different stations.");
        }
        originCoords = [selectedOriginStation.longitude, selectedOriginStation.latitude];
      }

      const route = await fetchDrivingRoute(originCoords, [
        selectedDestStation.longitude,
        selectedDestStation.latitude,
      ]);

      setPlannedRoute(route);
      setPlannedDestStation(selectedDestStation);
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : "Failed to plan driving route.");
    } finally {
      setCalculating(false);
    }
  };

  return (
    <section className="explore-subview" aria-label="EV trip and route planner">
      <header className="subview-header">
        <div className="subview-header-top">
          <button
            type="button"
            className="icon-button mobile-menu-toggle"
            onClick={onToggleMobileMenu}
            aria-label="Toggle station menu"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
          <div>
            <h2 className="subview-title">Plan EV Route</h2>
            <p className="subview-subtitle">
              Calculate driving routes across Goa and discover backup chargers along the corridor
            </p>
          </div>
        </div>
      </header>

      <div className="subview-scroll-body">
        {loading ? (
          <div className="subview-state-box">Loading Goa charging stations…</div>
        ) : stations.length === 0 ? (
          <div className="subview-state-box">
            <strong>No charging stations loaded.</strong>
            <span>Unable to plan routes without station coordinates.</span>
          </div>
        ) : (
          <div className="planner-layout">
            {/* Left: Form */}
            <form className="planner-card" onSubmit={handleCalculateRoute}>
              <div className="planner-section">
                <div className="section-label">1. Starting Point</div>
                <div className="planner-mode-toggle" role="group" aria-label="Origin mode">
                  <button
                    type="button"
                    className={`filter-chip ${originMode === "gps" ? "active" : ""}`}
                    onClick={() => setOriginMode("gps")}
                  >
                    📍 My GPS Location
                  </button>
                  <button
                    type="button"
                    className={`filter-chip ${originMode === "station" ? "active" : ""}`}
                    onClick={() => setOriginMode("station")}
                  >
                    ⚡ Start from Station
                  </button>
                </div>

                {originMode === "gps" ? (
                  <p className="planner-hint">
                    {userLocation
                      ? `Live GPS ready (${userLocation.latitude.toFixed(4)}° N, ${userLocation.longitude.toFixed(4)}° E)`
                      : "Browser location permission will be requested when you calculate the route."}
                  </p>
                ) : (
                  <select
                    className="subview-select full-width"
                    value={originStationId}
                    onChange={(e) => setOriginStationId(e.target.value)}
                    aria-label="Origin charging station"
                  >
                    <option value="">Select starting station in Goa…</option>
                    {sortedStations.map((s) => (
                      <option key={s.ocmId} value={String(s.ocmId)}>
                        {s.name} {s.town ? `(${s.town})` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="planner-section">
                <div className="section-label">2. Destination Charger</div>
                <div className="filter-row">
                  {(["all", "fast", "dc", "ac"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`filter-chip ${destFilter === f ? "active" : ""}`}
                      onClick={() => setDestFilter(f)}
                    >
                      {f === "all"
                        ? "All"
                        : f === "fast"
                        ? "Fast ≥50 kW"
                        : f.toUpperCase()}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  className="planner-input"
                  placeholder="Filter destination stations by name or town…"
                  value={destSearch}
                  onChange={(e) => setDestSearch(e.target.value)}
                  aria-label="Filter destination stations"
                />

                <select
                  className="subview-select full-width"
                  value={destinationId}
                  onChange={(e) => setDestinationId(e.target.value)}
                  aria-label="Destination charging station"
                >
                  <option value="">
                    Select destination ({filteredDestinations.length} available)…
                  </option>
                  {filteredDestinations.map((s) => {
                    const kw = getMaxPowerKW(s);
                    return (
                      <option key={s.ocmId} value={String(s.ocmId)}>
                        {s.name}
                        {s.town ? ` · ${s.town}` : ""}
                        {kw != null ? ` (${kw} kW)` : ""}
                      </option>
                    );
                  })}
                </select>
              </div>

              {routeError && (
                <div className="planner-error" role="alert">
                  ⚠️ {routeError}
                </div>
              )}

              <button
                type="submit"
                className="primary-action-btn"
                disabled={calculating || !destinationId}
              >
                {calculating ? "Calculating OSRM Route…" : "Calculate Driving Route"}
              </button>
            </form>

            {/* Right: Route Result & Corridor Chargers */}
            <div className="planner-results">
              {plannedRoute && plannedDestStation ? (
                <>
                  <div className="planner-card">
                    <div className="planner-result-header">
                      <div>
                        <div className="section-label">Route Summary</div>
                        <h3 className="planner-dest-title">{plannedDestStation.name}</h3>
                        <p className="planner-hint">
                          {getOperatorLabel(plannedDestStation)} ·{" "}
                          {plannedDestStation.town || plannedDestStation.district || "Goa"}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="primary-action-btn planner-map-btn"
                        onClick={() => onShowRouteOnMap(plannedRoute, plannedDestStation)}
                      >
                        Show on Map
                      </button>
                    </div>

                    <div className="planner-metrics">
                      <div className="route-metric-card">
                        <span className="metric-label">Driving Distance</span>
                        <span className="metric-val">{plannedRoute.distanceKm.toFixed(1)} km</span>
                      </div>
                      <div className="route-metric-card">
                        <span className="metric-label">Estimated Time</span>
                        <span className="metric-val">{plannedRoute.durationMin} min</span>
                      </div>
                      <div className="route-metric-card">
                        <span className="metric-label">Chargers ≤3 km</span>
                        <span className="metric-val">{stationsAlongRoute.length}</span>
                      </div>
                    </div>
                  </div>

                  <div className="planner-card">
                    <div className="section-label">
                      Chargers Along Corridor (within 3 km of route)
                    </div>
                    {stationsAlongRoute.length === 0 ? (
                      <p className="planner-hint">
                        No intermediate stations found within 3 km of this driving path.
                      </p>
                    ) : (
                      <div className="corridor-list">
                        {stationsAlongRoute.map(({ station, detourKm, maxPower }) => (
                          <div key={station.ocmId} className="corridor-item">
                            <div className="corridor-item-main">
                              <strong>{station.name}</strong>
                              <span>
                                {station.town || station.district || "Goa"} ·{" "}
                                {formatDistance(detourKm)} off route
                                {maxPower != null ? ` · ${maxPower} kW` : ""}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="secondary-action-btn corridor-btn"
                              onClick={() => onViewStationOnMap(station)}
                            >
                              Inspect
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="planner-card planner-empty">
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--accent-teal)" strokeWidth="1.5">
                    <circle cx="12" cy="5" r="3"></circle>
                    <line x1="12" y1="22" x2="12" y2="8"></line>
                    <path d="M5 12H2a10 10 0 0 0 20 0h-3"></path>
                  </svg>
                  <h3>Ready to Plan Your Goa EV Trip</h3>
                  <p>
                    Pick an origin and destination charger on the left to compute real road
                    distance, drive duration, and backup stations along your route.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
