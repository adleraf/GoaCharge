import { useState, useEffect, useMemo, useCallback } from "react";
import GoaMap from "../components/GoaMap";
import { Sidebar } from "../components/Sidebar";
import { TopBar, type FilterType } from "../components/TopBar";
import { BottomStats } from "../components/BottomStats";
import { StationDetailCard } from "../components/StationDetailCard";
import { NearestChargerCard } from "../components/NearestChargerCard";
import { RoutePanel } from "../components/RoutePanel";
import { fetchChargers } from "../services/chargerService";
import { fetchDrivingRoute, getUserLocation, type RouteData } from "../services/routeService";
import { useGeolocation } from "../hooks/useGeolocation";
import { findNearestStation, type NearestResult } from "../utils/geoUtils";
import type { GoaChargeStation } from "../types/station";
import "../styles/explore.css";

export function Explore() {
  const [allStations, setAllStations] = useState<GoaChargeStation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedStation, setSelectedStation] = useState<GoaChargeStation | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterType>("all");
  const [flyToCoords, setFlyToCoords] = useState<[number, number] | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // ── Geolocation / Near Me ─────────────────────────────────────────
  const geo = useGeolocation();
  const [nearMeActive, setNearMeActive] = useState(false);
  const [nearMeDismissed, setNearMeDismissed] = useState(false);

  // ── Routing state ──────────────────────────────────────────────
  const [activeRoute, setActiveRoute] = useState<RouteData | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeStationName, setRouteStationName] = useState("");
  const [fitRouteTrigger, setFitRouteTrigger] = useState(0);

  // Compute nearest station whenever user position or station list changes
  const nearestResult: NearestResult | null = useMemo(() => {
    if (!nearMeActive || !geo.coords || allStations.length === 0) return null;
    return findNearestStation(geo.coords.latitude, geo.coords.longitude, allStations);
  }, [nearMeActive, geo.coords, allStations]);

  const handleToggleNearMe = useCallback(() => {
    if (nearMeActive) {
      // Stop
      geo.stopWatching();
      setNearMeActive(false);
      setNearMeDismissed(false);
    } else {
      // Start
      geo.startWatching();
      setNearMeActive(true);
      setNearMeDismissed(false);
    }
  }, [nearMeActive, geo]);

  const startRouteToStation = useCallback(
    async (station: GoaChargeStation) => {
      setRouteLoading(true);
      setRouteError(null);
      setRouteStationName(station.name);

      try {
        const origin: [number, number] =
          nearMeActive && geo.coords
            ? [geo.coords.longitude, geo.coords.latitude]
            : await getUserLocation();

        const destination: [number, number] = [station.longitude, station.latitude];
        const route = await fetchDrivingRoute(origin, destination);

        setActiveRoute(route);
        setIsNavigating(false);
        setNearMeDismissed(true); // hide the nearest card once route is drawn
        setSelectedStation(null); // close detail card so route & panel are unobstructed
      } catch (err) {
        const message = err instanceof Error ? err.message : "Route calculation failed";
        setRouteError(message);
        console.error("[Explore] Route calculation failed:", err);
      } finally {
        setRouteLoading(false);
      }
    },
    [nearMeActive, geo.coords]
  );

  const handleNearMeGoThere = useCallback(() => {
    if (!nearestResult) return;
    void startRouteToStation(nearestResult.station);
  }, [nearestResult, startRouteToStation]);

  const handleNavigateToStation = useCallback(() => {
    if (!selectedStation) return;
    void startRouteToStation(selectedStation);
  }, [selectedStation, startRouteToStation]);

  const handleClearRoute = useCallback(() => {
    setActiveRoute(null);
    setIsNavigating(false);
    setRouteError(null);
    setRouteStationName("");
    // Re-show the nearest charger card
    setNearMeDismissed(false);
  }, []);

  const handleToggleNavigation = useCallback(() => {
    setIsNavigating((prev) => !prev);
  }, []);

  const handleRecenterRoute = useCallback(() => {
    if (activeRoute) {
      setFitRouteTrigger((n) => n + 1);
    }
  }, [activeRoute]);

  const handleNearMeDismiss = useCallback(() => {
    setNearMeDismissed(true);
  }, []);

  // Fetch real Goa charging stations from our backend proxy
  useEffect(() => {
    let isMounted = true;

    fetchChargers()
      .then((res) => {
        if (!isMounted) return;
        setAllStations(res.stations);
        setLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        console.error("[Explore] Failed to load stations:", err);
        setError(err.message || "Failed to load charging stations");
        setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Filter stations by active filter and search query
  const filteredStations = useMemo(() => {
    let result = allStations;

    // 1. Filter by category
    if (activeFilter === "fast") {
      result = result.filter((s) =>
        s.connections.some((c) => (c.powerKW != null && c.powerKW >= 50) || c.levelId === 3)
      );
    } else if (activeFilter === "dc") {
      result = result.filter((s) =>
        s.connections.some((c) => c.currentTypeId === 30)
      );
    } else if (activeFilter === "ac") {
      result = result.filter((s) =>
        s.connections.some((c) => c.currentTypeId === 10 || c.currentTypeId === 20)
      );
    }

    // 2. Filter by search query
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.town && s.town.toLowerCase().includes(q)) ||
          (s.addressLine1 && s.addressLine1.toLowerCase().includes(q)) ||
          (s.operatorName && s.operatorName.toLowerCase().includes(q)) ||
          (s.district && s.district.toLowerCase().includes(q))
      );
    }

    return result;
  }, [allStations, activeFilter, searchQuery]);

  // Synchronized station selection
  const handleSelectStation = (station: GoaChargeStation) => {
    setSelectedStation(station);
    setFlyToCoords([station.longitude, station.latitude]);
    setRouteError(null);
    // Close mobile drawer if open
    setIsMobileSidebarOpen(false);
  };

  const handleCloseDetail = () => {
    setSelectedStation(null);
  };

  const handleFocusStation = () => {
    if (selectedStation) {
      setFlyToCoords([selectedStation.longitude, selectedStation.latitude]);
    }
  };

  return (
    <div className="explore-layout">
      {/* Sidebar with responsive toggle */}
      <Sidebar
        stations={filteredStations}
        loading={loading}
        selectedStationId={selectedStation?.ocmId ?? null}
        onSelectStation={handleSelectStation}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      {/* Main Map View Area */}
      <main className="explore-main">
        <TopBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          stations={allStations}
          onSelectStation={handleSelectStation}
          activeFilter={activeFilter}
          onFilterChange={setActiveFilter}
          onToggleMobileMenu={() => setIsMobileSidebarOpen((prev) => !prev)}
        />

        <div className="map-wrapper">
          <GoaMap
            stations={filteredStations}
            selectedStationId={selectedStation?.ocmId ?? null}
            onSelectStation={handleSelectStation}
            flyToCoords={flyToCoords}
            activeRoute={activeRoute}
            isNavigating={isNavigating}
            fitRouteTrigger={fitRouteTrigger}
            userLocation={nearMeActive ? geo.coords : null}
            isLocating={nearMeActive && geo.isWatching}
            onToggleNearMe={handleToggleNearMe}
          />
        </div>

        {/* Nearest Charger Card (from Near Me feature) */}
        {nearMeActive && nearestResult && !nearMeDismissed && !activeRoute && (
          <NearestChargerCard
            station={nearestResult.station}
            distanceKm={nearestResult.distanceKm}
            onGoThere={handleNearMeGoThere}
            onDismiss={handleNearMeDismiss}
            isLoading={routeLoading}
          />
        )}

        {/* Route Panel — shown when a driving route is active */}
        {activeRoute && (
          <RoutePanel
            stationName={routeStationName}
            distanceKm={activeRoute.distanceKm}
            durationMin={activeRoute.durationMin}
            isNavigating={isNavigating}
            onToggleNavigation={handleToggleNavigation}
            onClearRoute={handleClearRoute}
            onRecenterRoute={handleRecenterRoute}
          />
        )}

        {/* Route error toast */}
        {routeError && (
          <div className="explore-nearme-error-toast" role="alert">
            <span>⚠️ {routeError}</span>
            <button
              type="button"
              className="toast-dismiss-btn"
              onClick={() => setRouteError(null)}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {/* Geolocation error toast */}
        {nearMeActive && geo.error && !routeError && (
          <div className="explore-nearme-error-toast" role="alert">
            <span>📍 {geo.error}</span>
          </div>
        )}

        {/* Selected Station Detail Panel */}
        {selectedStation && (
          <StationDetailCard
            station={selectedStation}
            onClose={handleCloseDetail}
            onFocusOnMap={handleFocusStation}
            onNavigate={handleNavigateToStation}
            isCalculatingRoute={routeLoading}
          />
        )}

        {/* Dynamic Statistics Bar */}
        <BottomStats
          stations={allStations}
          activeFilter={activeFilter}
          onFilterChange={setActiveFilter}
        />

        {/* Error Notification */}
        {error && (
          <div className="explore-error-toast" role="alert">
            <span>⚠️ {error}</span>
          </div>
        )}
      </main>
    </div>
  );
}