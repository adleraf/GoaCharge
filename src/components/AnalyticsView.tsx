import { useMemo } from "react";
import type { ChargersApiResponse, GoaChargeStation } from "../types/station";
import { getConnectorTypeName, getMaxPowerKW, getOperatorLabel } from "../utils/stationUtils";

interface AnalyticsViewProps {
  stations: GoaChargeStation[];
  meta: ChargersApiResponse["meta"] | null;
  loading: boolean;
  error: string | null;
  onFilterOperatorInDirectory: (operatorQuery: string) => void;
  onToggleMobileMenu: () => void;
}

interface BreakdownRow {
  label: string;
  count: number;
  percent: number;
}

function toBreakdownRows(counts: Map<string, number>, total: number, limit?: number): BreakdownRow[] {
  const sorted = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit ?? counts.size);

  return sorted.map(([label, count]) => ({
    label,
    count,
    percent: total > 0 ? Math.round((count / total) * 100) : 0,
  }));
}

export function AnalyticsView({
  stations,
  meta,
  loading,
  error,
  onFilterOperatorInDirectory,
  onToggleMobileMenu,
}: AnalyticsViewProps) {
  const stats = useMemo(() => {
    const total = stations.length;
    let fastCount = 0;
    let reportedPointsTotal = 0;
    let stationsReportingPoints = 0;

    let ocmOnly = 0;
    let beeOnly = 0;
    let combined = 0;

    const districtCounts = new Map<string, number>();
    const operatorCounts = new Map<string, number>();
    const connectorCounts = new Map<string, number>();
    const powerTierCounts = new Map<string, number>([
      ["DC Fast (≥50 kW)", 0],
      ["DC Standard (<50 kW)", 0],
      ["AC Charging", 0],
      ["Power Unspecified", 0],
    ]);

    for (const st of stations) {
      const maxPower = getMaxPowerKW(st);
      const isFast = st.connections.some(
        (c) => (c.powerKW != null && c.powerKW >= 50) || c.levelId === 3
      );
      if (isFast) fastCount++;

      // Reported charging bays/connectors
      if (st.numberOfPoints != null && st.numberOfPoints > 0) {
        reportedPointsTotal += st.numberOfPoints;
        stationsReportingPoints++;
      } else {
        const summedQty = st.connections.reduce((acc, c) => acc + (c.quantity ?? 0), 0);
        if (summedQty > 0) {
          reportedPointsTotal += summedQty;
          stationsReportingPoints++;
        }
      }

      // Source breakdown
      if (st.sources && st.sources.length > 1) {
        combined++;
      } else if (st.source === "bee") {
        beeOnly++;
      } else {
        ocmOnly++;
      }

      // District breakdown
      const district = st.district?.trim() || "District Unspecified";
      districtCounts.set(district, (districtCounts.get(district) ?? 0) + 1);

      // Operator breakdown
      const opLabel = getOperatorLabel(st);
      operatorCounts.set(opLabel, (operatorCounts.get(opLabel) ?? 0) + 1);

      // Highest power/current tier per station
      const hasDc = st.connections.some((c) => c.currentTypeId === 30);
      const hasAc = st.connections.some((c) => c.currentTypeId === 10 || c.currentTypeId === 20);
      if (isFast) {
        powerTierCounts.set("DC Fast (≥50 kW)", (powerTierCounts.get("DC Fast (≥50 kW)") ?? 0) + 1);
      } else if (hasDc || (maxPower != null && maxPower >= 25)) {
        powerTierCounts.set(
          "DC Standard (<50 kW)",
          (powerTierCounts.get("DC Standard (<50 kW)") ?? 0) + 1
        );
      } else if (hasAc || maxPower != null) {
        powerTierCounts.set("AC Charging", (powerTierCounts.get("AC Charging") ?? 0) + 1);
      } else {
        powerTierCounts.set(
          "Power Unspecified",
          (powerTierCounts.get("Power Unspecified") ?? 0) + 1
        );
      }

      // Connector standards (count unique standards per station or total connector rows)
      for (const c of st.connections) {
        const name = getConnectorTypeName(c.connectionTypeId, c.connectorTypeName);
        connectorCounts.set(name, (connectorCounts.get(name) ?? 0) + (c.quantity ?? 1));
      }
    }

    const totalConnectorInstances = Array.from(connectorCounts.values()).reduce(
      (sum, v) => sum + v,
      0
    );

    // Known operators excluding "Operator not specified"
    const knownOperators = Array.from(operatorCounts.keys()).filter(
      (k) => k !== "Operator not specified"
    ).length;

    return {
      total,
      fastCount,
      reportedPointsTotal,
      stationsReportingPoints,
      knownOperators,
      ocmOnly,
      beeOnly,
      combined,
      districts: toBreakdownRows(districtCounts, total),
      powerTiers: toBreakdownRows(powerTierCounts, total),
      operators: toBreakdownRows(operatorCounts, total, 8),
      connectors: toBreakdownRows(connectorCounts, totalConnectorInstances, 8),
      totalConnectorInstances,
    };
  }, [stations]);

  const fetchedTime = meta?.fetchedAt
    ? new Date(meta.fetchedAt).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  return (
    <section className="explore-subview" aria-label="Goa EV network analytics">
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
            <h2 className="subview-title">Goa Network Analytics</h2>
            <p className="subview-subtitle">
              Live statistics derived strictly from the normalized Open Charge Map & BEE Goa dataset
            </p>
          </div>
        </div>
      </header>

      <div className="subview-scroll-body">
        {error ? (
          <div className="subview-state-box error">
            <span>⚠️ {error}</span>
          </div>
        ) : loading ? (
          <div className="subview-state-box">Computing metrics from station dataset…</div>
        ) : stats.total === 0 ? (
          <div className="subview-state-box">
            <strong>No station data available.</strong>
            <span>Statistics will appear once charging stations are loaded.</span>
          </div>
        ) : (
          <div className="analytics-content">
            {/* Top KPI Cards */}
            <div className="analytics-kpi-grid">
              <div className="analytics-kpi-card">
                <span className="kpi-label">Unique Goa Stations</span>
                <span className="kpi-value">{stats.total}</span>
                <span className="kpi-note">
                  {meta ? `${meta.duplicatesDetected} cross-source duplicates merged` : "Deduplicated catalog"}
                </span>
              </div>
              <div className="analytics-kpi-card">
                <span className="kpi-label">Fast Chargers (≥50 kW)</span>
                <span className="kpi-value">{stats.fastCount}</span>
                <span className="kpi-note">
                  {Math.round((stats.fastCount / stats.total) * 100)}% of total stations
                </span>
              </div>
              <div className="analytics-kpi-card">
                <span className="kpi-label">Reported Charging Bays</span>
                <span className="kpi-value">{stats.reportedPointsTotal}</span>
                <span className="kpi-note">
                  Across {stats.stationsReportingPoints} stations reporting counts
                </span>
              </div>
              <div className="analytics-kpi-card">
                <span className="kpi-label">Identified Operators</span>
                <span className="kpi-value">{stats.knownOperators}</span>
                <span className="kpi-note">Click an operator below to browse</span>
              </div>
            </div>

            {/* Breakdown Cards */}
            <div className="analytics-grid">
              {/* Power Tiers */}
              <div className="analytics-panel">
                <h3 className="analytics-panel-title">Power & Charging Tiers</h3>
                <div className="bar-list">
                  {stats.powerTiers.map((row) => (
                    <div key={row.label} className="bar-row">
                      <div className="bar-row-head">
                        <span>{row.label}</span>
                        <span>
                          {row.count} ({row.percent}%)
                        </span>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${row.percent}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* District Breakdown */}
              <div className="analytics-panel">
                <h3 className="analytics-panel-title">Coverage by District</h3>
                <div className="bar-list">
                  {stats.districts.map((row) => (
                    <div key={row.label} className="bar-row">
                      <div className="bar-row-head">
                        <span>{row.label}</span>
                        <span>
                          {row.count} ({row.percent}%)
                        </span>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill accent-blue" style={{ width: `${row.percent}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Top Operators */}
              <div className="analytics-panel">
                <h3 className="analytics-panel-title">Top Operators in Dataset</h3>
                <div className="bar-list">
                  {stats.operators.map((row) => {
                    const isClickable = row.label !== "Operator not specified";
                    return (
                      <div key={row.label} className="bar-row">
                        <div className="bar-row-head">
                          {isClickable ? (
                            <button
                              type="button"
                              className="operator-link-btn"
                              onClick={() => onFilterOperatorInDirectory(row.label)}
                              title={`Browse ${row.label} stations`}
                            >
                              {row.label}
                            </button>
                          ) : (
                            <span>{row.label}</span>
                          )}
                          <span>
                            {row.count} ({row.percent}%)
                          </span>
                        </div>
                        <div className="bar-track">
                          <div className="bar-fill" style={{ width: `${row.percent}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Connector Standards */}
              <div className="analytics-panel">
                <h3 className="analytics-panel-title">
                  Connector Plugs ({stats.totalConnectorInstances} total connectors)
                </h3>
                <div className="bar-list">
                  {stats.connectors.map((row) => (
                    <div key={row.label} className="bar-row">
                      <div className="bar-row-head">
                        <span>{row.label}</span>
                        <span>
                          {row.count} ({row.percent}%)
                        </span>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill accent-blue" style={{ width: `${row.percent}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Data Provenance & Transparency */}
            <div className="analytics-panel provenance-panel">
              <h3 className="analytics-panel-title">Data Provenance & Transparency</h3>
              <div className="provenance-grid">
                <div className="provenance-stat">
                  <span className="provenance-label">Open Charge Map Only</span>
                  <strong>{stats.ocmOnly}</strong>
                </div>
                <div className="provenance-stat">
                  <span className="provenance-label">BEE Goa Registry Only</span>
                  <strong>{stats.beeOnly}</strong>
                </div>
                <div className="provenance-stat">
                  <span className="provenance-label">Cross-Verified (OCM + BEE)</span>
                  <strong>{stats.combined}</strong>
                </div>
                {meta && (
                  <div className="provenance-stat">
                    <span className="provenance-label">OCM Goa Filter</span>
                    <strong>
                      {meta.ocm.goaCount} kept / {meta.ocm.filteredOut} outside Goa
                    </strong>
                  </div>
                )}
              </div>
              <p className="provenance-note">
                {fetchedTime ? `Snapshot fetched ${fetchedTime}. ` : ""}
                Figures reflect catalog metadata from Open Charge Map and the Bureau of Energy
                Efficiency (BEE) Goa registry; real-time bay occupancy is not reported by public
                sources.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
