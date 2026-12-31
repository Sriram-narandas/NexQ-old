import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import {
  Clock,
  MapPin,
  PauseCircle,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Users,
  X,
  Zap,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { translateApiError } from "../i18n/errorCodes";
import type {
  BusinessCategory,
  BusinessSummary,
  CrowdPin,
  QRPass,
  SectorInfo,
  TicketInfo,
  UserProfile,
} from "../types";
import {
  Badge,
  BottomSheet,
  Button,
  CrowdPill,
  EmptyState,
  ErrorState,
  VenueCardSkeleton,
} from "./ui";

interface DiscoverMapProps {
  token: string | null;
  user: UserProfile | null;
  onJoinedQueue: (ticket: TicketInfo, qrPass: QRPass) => void;
  onRequireAuth?: () => void;
}

const DEFAULT_CENTER = { lat: 17.385, lng: 78.4867 };

const PIN_COLOR: Record<CrowdPin, string> = {
  GREEN: "#16a34a",
  AMBER: "#d97706",
  RED: "#dc2626",
};

const QUICK_CATEGORY_LABELS = [
  { key: "HOSPITAL", fallbackLabel: "Clinics" },
  { key: "BANK", fallbackLabel: "Banks" },
  { key: "SALON", fallbackLabel: "Salons" },
  { key: "RESTAURANT", fallbackLabel: "Restaurants" },
  { key: "RETAIL", fallbackLabel: "Retail" },
  { key: "TECH", fallbackLabel: "Tech Repair" },
];

function createCrowdIcon(pin: CrowdPin, waiting: number) {
  return L.divIcon({
    className: "crowd-pin-marker",
    html: `<div class="crowd-pin-bubble" style="background:${PIN_COLOR[pin]}"><span>${waiting}</span></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -32],
  });
}

function MapViewportSync({ focus }: { focus: { lat: number; lng: number } | null }) {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 150);
    return () => window.clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    if (focus) {
      map.panTo([focus.lat, focus.lng], { animate: true, duration: 0.4 });
    }
  }, [map, focus]);

  return null;
}

export function DiscoverMap({
  token,
  user,
  onJoinedQueue,
}: DiscoverMapProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [center] = useState(DEFAULT_CENTER);
  const [radiusKm, setRadiusKm] = useState(15);
  const [category, setCategory] = useState<BusinessCategory | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sectors, setSectors] = useState<SectorInfo[]>(() => {
    try {
      const cached = sessionStorage.getItem("nexq_cache_sectors");
      return cached ? (JSON.parse(cached) as SectorInfo[]) : [];
    } catch {
      return [];
    }
  });
  const [openOnly, setOpenOnly] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [businesses, setBusinesses] = useState<BusinessSummary[]>(() => {
    try {
      const cached = sessionStorage.getItem("nexq_cache_discover_15__0");
      return cached ? (JSON.parse(cached) as BusinessSummary[]) : [];
    } catch {
      return [];
    }
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mapFocus, setMapFocus] = useState<{ lat: number; lng: number } | null>(null);
  const [loading, setLoading] = useState<boolean>(() => {
    try {
      return !sessionStorage.getItem("nexq_cache_discover_15__0");
    } catch {
      return true;
    }
  });
  const [joiningQueueId, setJoiningQueueId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [alreadyInQueue, setAlreadyInQueue] = useState(false);

  const loadDiscover = async () => {
    const cacheKey = `nexq_cache_discover_${radiusKm}_${category}_${openOnly ? 1 : 0}`;
    let hasCached = false;
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as BusinessSummary[];
        setBusinesses(parsed);
        if (parsed.length > 0 && !selectedId) {
          setSelectedId(parsed[0].business_id);
        }
        hasCached = true;
      }
    } catch {
      // ignore storage errors
    }
    if (!hasCached) setLoading(true);
    setError(null);
    try {
      const data = await api.discover({
        lat: center.lat,
        lng: center.lng,
        radius_km: radiusKm,
        category,
        open_only: openOnly,
      });
      setBusinesses(data.businesses);
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify(data.businesses));
      } catch {
        // ignore quota errors
      }
      if (data.businesses.length > 0 && !selectedId) {
        setSelectedId(data.businesses[0].business_id);
      }
    } catch (err) {
      if (!hasCached) {
        setError(
          err instanceof ApiError
            ? err.message
            : "We couldn't reach the discovery service. Check your connection and try again."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void api
      .getSectors()
      .then((res) => {
        setSectors(res.sectors);
        try {
          sessionStorage.setItem("nexq_cache_sectors", JSON.stringify(res.sectors));
        } catch {
          // ignore storage errors
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    void loadDiscover();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [radiusKm, category, openOnly]);

  const orderedChips = useMemo(() => {
    const byCode = new Map(sectors.map((s) => [s.sector_code, s]));
    const pinned: SectorInfo[] = [];
    for (const item of QUICK_CATEGORY_LABELS) {
      const found = byCode.get(item.key);
      if (found) {
        pinned.push({ ...found, display_name: item.fallbackLabel });
        byCode.delete(item.key);
      }
    }
    const rest = Array.from(byCode.values()).filter((s) => s.venue_count > 0 || s.is_custom);
    return [...pinned, ...rest];
  }, [sectors]);

  const filteredBusinesses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return businesses;
    return businesses.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.address.toLowerCase().includes(q) ||
        b.queues.some((qu) => qu.service_type.toLowerCase().includes(q))
    );
  }, [businesses, searchQuery]);

  const handleQuickJoin = async (biz: BusinessSummary) => {
    const primaryQueue =
      biz.queues.find((q) => !q.is_gatekeeper_paused) ?? biz.queues[0];
    if (!primaryQueue) {
      navigate(`/store/${biz.business_id}`);
      return;
    }
    if (!token || !user) {
      navigate("/login", { state: { from: `/store/${biz.business_id}` } });
      return;
    }
    if (user.role !== "CUSTOMER") {
      setAlreadyInQueue(false);
      setActionError(t("errors.FORBIDDEN"));
      return;
    }
    setJoiningQueueId(primaryQueue.queue_id);
    setActionError(null);
    setAlreadyInQueue(false);
    try {
      const res = await api.joinQueue(token, primaryQueue.queue_id, false);
      onJoinedQueue(res.ticket, res.qr_pass);
    } catch (err) {
      setAlreadyInQueue(err instanceof ApiError && err.code === "ALREADY_IN_QUEUE");
      setActionError(translateApiError(t, err));
    } finally {
      setJoiningQueueId(null);
    }
  };

  const renderVenueList = () => {
    if (loading) {
      return (
        <>
          <VenueCardSkeleton />
          <VenueCardSkeleton />
          <VenueCardSkeleton />
        </>
      );
    }

    if (error) {
      return (
        <ErrorState
          title="Unable to load nearby venues"
          message={error}
          onRetry={() => void loadDiscover()}
        />
      );
    }

    if (filteredBusinesses.length === 0) {
      return (
        <EmptyState
          icon={<MapPin size={26} />}
          title="No venues found nearby"
          description={
            searchQuery
              ? `No stores match "${searchQuery}" within ${radiusKm} km.`
              : `No stores are available within ${radiusKm} km for this filter.`
          }
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setCategory("");
                setOpenOnly(false);
                setRadiusKm(30);
              }}
            >
              Reset Filters &amp; Expand to 30 km
            </Button>
          }
        />
      );
    }

    return filteredBusinesses.map((b) => {
      const primaryQueue = b.queues[0];
      const allPaused = b.queues.length > 0 && b.queues.every((q) => q.is_gatekeeper_paused);
      const isColdStart =
        primaryQueue?.prediction_source === "cold_start_heuristic" ||
        primaryQueue?.ml_mode === "COLD_START";
      const isSelected = selectedId === b.business_id;

      return (
        <article
          key={b.business_id}
          className={`venue-item ${isSelected ? "selected" : ""}`}
          onClick={() => {
            setSelectedId(b.business_id);
            setMapFocus({ lat: b.lat, lng: b.lng });
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.25 }}>{b.name}</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
                {b.category} · {b.distance_km} km · ★ {b.reputation_score.toFixed(1)}
              </div>
            </div>
            <CrowdPill pin={b.crowd_pin} compact />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 700 }}>
              <Clock size={14} color="var(--primary)" /> ~{b.est_wait_mins} min
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--text-muted)" }}>
              <Users size={14} /> {b.waiting_count} {t("discover.waiting")}
            </span>
            {isColdStart ? (
              <Badge variant="amber">Estimated (new venue)</Badge>
            ) : (
              primaryQueue && (
                <Badge variant="blue">
                  <Sparkles size={11} /> ML Live
                </Badge>
              )
            )}
            {allPaused && (
              <Badge variant="red">
                <PauseCircle size={11} /> Paused
              </Badge>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Button
              variant="primary"
              size="sm"
              disabled={allPaused || !primaryQueue || joiningQueueId === primaryQueue?.queue_id}
              onClick={(e) => {
                e.stopPropagation();
                void handleQuickJoin(b);
              }}
            >
              <Zap size={14} />
              {joiningQueueId === primaryQueue?.queue_id ? "Joining…" : "Join Queue"}
            </Button>
            <Link
              to={`/store/${b.business_id}`}
              onClick={(e) => e.stopPropagation()}
              style={{ display: "flex" }}
            >
              <Button variant="secondary" size="sm" fullWidth>
                <Store size={14} /> View Store
              </Button>
            </Link>
          </div>
        </article>
      );
    });
  };

  return (
    <div className="discover-viewport">
      {/* Full-viewport Leaflet Map */}
      <div className="discover-map-canvas">
        <MapContainer center={[center.lat, center.lng]} zoom={12} scrollWheelZoom zoomControl={false}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapViewportSync focus={mapFocus} />
          <Circle
            center={[center.lat, center.lng]}
            radius={radiusKm * 1000}
            pathOptions={{ color: "#2563eb", fillColor: "#3b82f6", fillOpacity: 0.06, weight: 1.5 }}
          />
          {filteredBusinesses.map((b) => (
            <Marker
              key={b.business_id}
              position={[b.lat, b.lng]}
              icon={createCrowdIcon(b.crowd_pin, b.waiting_count)}
              eventHandlers={{
                click: () => {
                  setSelectedId(b.business_id);
                  setSheetExpanded(true);
                },
              }}
            >
              <Popup>
                <div style={{ minWidth: 190, color: "#0f172a" }}>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>{b.name}</div>
                  <div style={{ fontSize: 12, color: "#475569", margin: "4px 0" }}>
                    {b.category} · {b.distance_km} km · ★ {b.reputation_score.toFixed(1)}
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                    {b.waiting_count} waiting · ~{b.est_wait_mins} min
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="ui-btn ui-btn-primary ui-btn-sm"
                      style={{ flex: 1, minHeight: 34, fontSize: 12 }}
                      onClick={() => void handleQuickJoin(b)}
                    >
                      Join
                    </button>
                    <Link
                      to={`/store/${b.business_id}`}
                      className="ui-btn ui-btn-secondary ui-btn-sm"
                      style={{ flex: 1, minHeight: 34, fontSize: 12, color: "#0f172a", background: "#f1f5f9" }}
                    >
                      Details
                    </Link>
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>

      {/* Floating Search Bar + Category Filter Chips */}
      <div className="discover-floating-top">
        <div className="discover-search-row">
          <div className="discover-search-box">
            <Search size={18} color="var(--text-muted)" />
            <input
              type="search"
              placeholder="Search clinics, banks, salons, services…"
              aria-label="Search nearby venues"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="icon-btn"
                style={{ minWidth: 34, minHeight: 34, border: "none", background: "transparent" }}
                aria-label="Clear search"
                onClick={() => setSearchQuery("")}
              >
                <X size={16} />
              </button>
            )}
          </div>
          <Button
            variant={showFilters ? "primary" : "secondary"}
            style={{
              minHeight: 48,
              boxShadow: "var(--shadow-md)",
              background: showFilters ? undefined : "var(--surface-glass)",
            }}
            aria-label="Toggle map filters"
            onClick={() => setShowFilters((p) => !p)}
          >
            <SlidersHorizontal size={18} />
          </Button>
        </div>

        {showFilters && (
          <div className="discover-filter-popover">
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600 }}>
              {t("discover.radius")}:
              <select
                className="select"
                style={{ width: 98, minHeight: 40, padding: "6px 10px" }}
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
              >
                <option value={5}>5 km</option>
                <option value={15}>15 km</option>
                <option value={30}>30 km</option>
              </select>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, cursor: "pointer", minHeight: 40 }}>
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              {t("discover.openOnly")}
            </label>
          </div>
        )}

        <div className="discover-chips-scroll" role="group" aria-label="Category filters">
          <button
            type="button"
            className={`filter-chip ${category === "" ? "active" : ""}`}
            onClick={() => setCategory("")}
          >
            All ({businesses.length})
          </button>
          {orderedChips.map((s) => (
            <button
              key={s.sector_code}
              type="button"
              className={`filter-chip ${category === s.sector_code ? "active" : ""}`}
              onClick={() => setCategory(category === s.sector_code ? "" : s.sector_code)}
            >
              {s.display_name}
            </button>
          ))}
        </div>

        {actionError && (
          <div style={{ pointerEvents: "auto", maxWidth: 520, display: "grid", gap: 8 }}>
            <ErrorState
              title="Queue join"
              message={actionError}
              onRetry={() => {
                setActionError(null);
                setAlreadyInQueue(false);
              }}
            />
            {alreadyInQueue && (
              <Link to="/ticket/active">
                <Button variant="primary" size="sm">
                  View My Active Ticket
                </Button>
              </Link>
            )}
          </div>
        )}
      </div>

      {/* Desktop Left Side Panel */}
      <aside className="discover-side-panel" aria-label="Nearby venues list">
        <div className="discover-panel-header">
          <div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>
              {loading ? "Finding venues…" : `${filteredBusinesses.length} Nearby Venues`}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Within {radiusKm} km {openOnly ? "· Open now" : ""}
            </div>
          </div>
          <Badge variant="neutral">
            <Star size={12} fill="#f59e0b" color="#f59e0b" /> Live
          </Badge>
        </div>
        <div className="discover-panel-list">{renderVenueList()}</div>
      </aside>

      {/* Desktop Floating Crowd Legend */}
      <div className="crowd-legend-pill">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span className="crowd-dot crowd-dot-green" /> Low (≤5, &lt;15m)
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span className="crowd-dot crowd-dot-amber" /> Moderate (6–15)
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span className="crowd-dot crowd-dot-red" /> Busy (&gt;15 / &gt;35m)
        </span>
      </div>

      {/* Mobile Collapsible Bottom Sheet */}
      <BottomSheet
        expanded={sheetExpanded}
        onToggle={() => setSheetExpanded((p) => !p)}
        summary={
          loading
            ? "Finding nearby venues…"
            : `${filteredBusinesses.length} nearby venues · ${radiusKm} km`
        }
      >
        {renderVenueList()}
      </BottomSheet>
    </div>
  );
}
