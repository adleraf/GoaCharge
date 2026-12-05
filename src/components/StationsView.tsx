import { useMemo, useState } from "react";
import type { GoaChargeStation } from "../types/station";
import type { FilterType } from "./TopBar";
import type { UserCoords } from "../hooks/useGeolocation";
import { formatDistance, haversineDistanceKm } from "../utils/geoUtils";
import {
  getConnectorTypeName,
  getMaxPowerKW,
  getOperatorLabel,
  getSourceLabel,
} from "../utils/stationUtils";

type SortMode = "name" | "power" | "distance";

interface StationsViewProps {
  stations: GoaChargeStation[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeFilter: FilterType;
  onFilterChange: (filter: FilterType) => void;
  userLocation: UserCoords | null;
  onRequestNearMe: () => void;
  onViewOnMap: (station: GoaChargeStation) => void;
  onNavigateToStation: (station: GoaChargeStation) => void;
  isCalculatingRoute: boolean;
  onToggleMobileMenu: () => void;
}

export function StationsView({
  stations,
  loading,
  error,
  searchQuery,
  onSearchChange,
  activeFilter,
  onFilterChange,
  userLocation,
  onRequestNearMe,
  onViewOnMap,
  onNavigateToStation,
  isCalculatingRoute,
  onToggleMobileMenu,
}: StationsViewProps) {
  const [districtFilter, setDistrictFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortMode>(() => (userLocation ? "distance" : "power"));

  // Derive real district options directly from the dataset
  const districts = useMemo(() => {
    const set = new Set<string>();
    stations.forEach((s) => {
      if (s.district) set.add(s.district.trim());
    });
    return Array.from(set).sort();
  }, [stations]);

  const effectiveSort: SortMode = sortBy === "distance" && !userLocation ? "power" : sortBy;

  const displayedStations = useMemo(() => {
    const withDistrict =
      districtFilter === "all"
        ? stations
        : stations.filter((s) => s.district?.trim() === districtFilter);

    const enriched = withDistrict.map((station) => ({
      station,
      maxPower: getMaxPowerKW(station),
      distanceKm: userLocation
        ? haversineDistanceKm(
            userLocation.latitude,
            userLocation.longitude,
            station.latitude,
            station.longitude
          )
        : null,
    }));

    enriched.sort((a, b) => {
      if (effectiveSort === "distance") {
        return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity);
      }
      if (effectiveSort === "power") {
        return (b.maxPower ?? -1) - (a.maxPower ?? -1) || a.station.name.localeCompare(b.station.name);
      }
      return a.station.name.localeCompare(b.station.name);
    });

    return enriched;
  }, [stations, districtFilter, userLocation, effectiveSort]);

  const filters: { id: FilterType; label: string }[] = [
    { id: "all", label: "All" },
    { id: "fast", label: "Fast (≥50 kW)" },
    { id: "dc", label: "DC Only" },
    { id: "ac", label: "AC Only" },
  ];

  return (
    <section className="explore-subview" aria-label="Charging stations directory">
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
            <h2 className="subview-title">Goa Charging Directory</h2>
            <p className="subview-subtitle">
              {loading
                ? "Loading verified Goa stations..."
                : `${displayedStations.length} charging location${displayedStations.length === 1 ? "" : "s"} matching your criteria`}
            </p>
          </div>
        </div>

        <div className="directory-controls">
          <div className="directory-search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-tertiary)" strokeWidth="2">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              placeholder="Filter by name, town, operator, address..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Filter charging stations directory"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => onSearchChange("")}
                aria-label="Clear filter"
              >
                ×
              </button>
            )}
          </div>

          <div className="directory-select-group">
            {districts.length > 0 && (
              <select
                className="subview-select"
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                aria-label="Filter by district"
              >
                <option value="all">All Districts</option>
                {districts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}

            <select
              className="subview-select"
              value={effectiveSort}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              aria-label="Sort stations"
            >
              <option value="power">Sort: Highest Power</option>
              <option value="name">Sort: Name (A–Z)</option>
              {userLocation && <option value="distance">Sort: Nearest First</option>}
            </select>

            {!userLocation && (
              <button
                type="button"
                className="subview-chip-btn"
                onClick={onRequestNearMe}
                title="Enable GPS to sort by distance"
              >
                Enable GPS Sort
              </button>
            )}
          </div>
        </div>

        <div className="filter-row" role="tablist" aria-label="Power filters">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`filter-chip ${activeFilter === f.id ? "active" : ""}`}
              onClick={() => onFilterChange(f.id)}
              role="tab"
              aria-selected={activeFilter === f.id}
            >
              {f.label}
            </button>
          ))}
        </div>
      </header>

      <div className="subview-scroll-body">
        {error ? (
          <div className="subview-state-box error">
            <span>⚠️ {error}</span>
          </div>
        ) : loading ? (
          <div className="directory-grid">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="directory-card skeleton-card">
                <div className="skeleton-line title-line"></div>
                <div className="skeleton-line text-line"></div>
                <div className="skeleton-line tag-line"></div>
              </div>
            ))}
          </div>
        ) : displayedStations.length === 0 ? (
          <div className="subview-state-box">
            <strong>No charging stations match your current filters.</strong>
            <span>Try clearing your search query or switching back to All stations.</span>
          </div>
        ) : (
          <div className="directory-grid">
            {displayedStations.map(({ station, maxPower, distanceKm }) => (
              <article key={station.ocmId} className="directory-card">
                <div className="directory-card-top">
                  <div className="directory-badges">
                    {maxPower != null && (
                      <span className="badge badge-power">⚡ {maxPower} kW</span>
                    )}
                    <span className="badge badge-location">
                      {station.town || station.district || "Goa"}
                    </span>
                    <span className="badge badge-source">{getSourceLabel(station)}</span>
                  </div>
                  {distanceKm != null && (
                    <span className="directory-distance">{formatDistance(distanceKm)}</span>
                  )}
                </div>

                <h3 className="directory-card-title">{station.name}</h3>
                <p className="directory-card-operator">{getOperatorLabel(station)}</p>

                {station.addressLine1 && (
                  <p className="directory-card-address">{station.addressLine1}</p>
                )}

                {station.connections.length > 0 && (
                  <div className="directory-connectors">
                    {station.connections.slice(0, 3).map((c, idx) => (
                      <span key={c.id || idx} className="connector-pill">
                        {getConnectorTypeName(c.connectionTypeId, c.connectorTypeName)}
                        {c.powerKW ? ` · ${c.powerKW} kW` : ""}
                      </span>
                    ))}
                    {station.connections.length > 3 && (
                      <span className="connector-pill muted">
                        +{station.connections.length - 3} more
                      </span>
                    )}
                  </div>
                )}

                <div className="directory-card-actions">
                  <button
                    type="button"
                    className="secondary-action-btn"
                    onClick={() => onViewOnMap(station)}
                  >
                    View on Map
                  </button>
                  <button
                    type="button"
                    className="primary-action-btn"
                    onClick={() => onNavigateToStation(station)}
                    disabled={isCalculatingRoute}
                  >
                    {isCalculatingRoute ? "Routing…" : "Navigate"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
