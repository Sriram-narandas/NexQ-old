import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { QRCodeSVG } from "qrcode.react";
import {
  BarChart3,
  BrainCircuit,
  Building2,
  Clock,
  Copy,
  Layers,
  PlusCircle,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Star,
  Tags,
  Tv,
  Users,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type {
  OwnerDashboard as OwnerDashboardData,
  RetrainResult,
  SectorInfo,
} from "../types";
import { buildStoreJoinUrl, QueueQRPosterModal } from "./QueueQRPosterModal";
import { Badge, Button, Card, CrowdPill, EmptyState, ErrorState, Skeleton } from "./ui";

interface OwnerDashboardProps {
  token: string;
}

type OwnerTab =
  | "overview"
  | "services"
  | "staff"
  | "hours"
  | "ml"
  | "posters";

const OWNER_TABS: Array<{ id: OwnerTab; label: string; icon: typeof BarChart3 }> = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "services", label: "Services & Counters", icon: Layers },
  { id: "staff", label: "Staff Accounts", icon: Users },
  { id: "hours", label: "Hours & Thresholds", icon: Clock },
  { id: "ml", label: "ML Wait-Time Model", icon: BrainCircuit },
  { id: "posters", label: "QR Posters", icon: QrCode },
];

export function OwnerDashboard({ token }: OwnerDashboardProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<OwnerTab>("overview");
  const [data, setData] = useState<OwnerDashboardData | null>(null);
  const [sectors, setSectors] = useState<SectorInfo[]>([]);
  const [retrainingId, setRetrainingId] = useState<string | null>(null);
  const [lastRetrain, setLastRetrain] = useState<Record<string, RetrainResult>>({});
  const [posterQueue, setPosterQueue] = useState<{
    queue_id: string;
    queue_number: number;
    service_type: string;
    business_id: string;
    business_name: string;
    business_category?: string;
  } | null>(null);
  const [copiedQueueId, setCopiedQueueId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Operating hours & dynamic thresholds editing state
  const [editBizId, setEditBizId] = useState<string>("");
  const [editHours, setEditHours] = useState<string>("09:00 - 20:00");
  const [editIsOpen, setEditIsOpen] = useState<boolean>(true);
  const [editHolidayNote, setEditHolidayNote] = useState<string>("");
  const [savingSettings, setSavingSettings] = useState<boolean>(false);

  const handleSaveBusinessSettings = async (e: FormEvent) => {
    e.preventDefault();
    const targetId = editBizId || data?.businesses[0]?.business_id;
    if (!targetId) return;
    setSavingSettings(true);
    setError(null);
    setNotice(null);
    try {
      await api.updateBusinessSettings(token, targetId, {
        is_open: editIsOpen,
        operating_hours: editHours.trim(),
        holiday_note: editHolidayNote.trim(),
      });
      setNotice("Saved operating hours and store status.");
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save store settings.");
    } finally {
      setSavingSettings(false);
    }
  };

  // Dynamic Sector Builder state
  const [newSectorName, setNewSectorName] = useState("");
  const [newSectorMins, setNewSectorMins] = useState(6);
  const [savingSector, setSavingSector] = useState(false);

  // Dynamic Business & Queue Builder state
  const [showAddVenue, setShowAddVenue] = useState(false);
  const [bizName, setBizName] = useState("");
  const [bizSectorChoice, setBizSectorChoice] = useState("HOSPITAL");
  const [bizCustomSector, setBizCustomSector] = useState("");
  const [bizAddress, setBizAddress] = useState("Banjara Hills, Hyderabad");
  const [bizLat, setBizLat] = useState(17.3925);
  const [bizLng, setBizLng] = useState(78.484);
  const [bizHours, setBizHours] = useState("09:00 - 20:00");
  const [bizService, setBizService] = useState("General Walk-In Desk");
  const [bizDefaultMins, setBizDefaultMins] = useState(6);
  const [bizCounters, setBizCounters] = useState(2);
  const [savingBiz, setSavingBiz] = useState(false);

  const loadDashboard = async () => {
    try {
      const [dashRes, secRes] = await Promise.all([
        api.ownerDashboard(token),
        api.getSectors(),
      ]);
      setData(dashRes);
      setSectors(secRes.sectors);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to load owner analytics. Please retry."
      );
    }
  };

  useEffect(() => {
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleRetrain = async (queueId: string) => {
    setRetrainingId(queueId);
    setError(null);
    try {
      const res = await api.retrainQueueModel(token, queueId);
      setLastRetrain((prev) => ({ ...prev, [queueId]: res }));
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "ML retraining failed.");
    } finally {
      setRetrainingId(null);
    }
  };

  const handleCreateSector = async (e: FormEvent) => {
    e.preventDefault();
    if (!newSectorName.trim()) return;
    setSavingSector(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.createSector(token, {
        name: newSectorName.trim(),
        default_service_mins: newSectorMins,
      });
      setNotice(
        `Added sector "${res.sector.display_name}" (${res.sector.sector_code}). It is now live on Discover Map.`
      );
      setNewSectorName("");
      setBizSectorChoice(res.sector.sector_code);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create sector.");
    } finally {
      setSavingSector(false);
    }
  };

  const handleCreateBusiness = async (e: FormEvent) => {
    e.preventDefault();
    const sectorName =
      bizSectorChoice === "__CUSTOM__" ? bizCustomSector.trim() : bizSectorChoice;
    if (!sectorName) {
      setError("Please specify a sector name.");
      return;
    }
    setSavingBiz(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.createBusiness(token, {
        name: bizName,
        sector_name: sectorName,
        address: bizAddress,
        lat: bizLat,
        lng: bizLng,
        operating_hours: bizHours,
        service_type: bizService,
        default_service_mins: bizDefaultMins,
        num_counters: bizCounters,
      });
      setNotice(
        `Created venue "${res.business.name}" (${res.sector_code}) with Queue #${res.queue.queue_number}.`
      );
      setBizName("");
      setBizCustomSector("");
      setShowAddVenue(false);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create business.");
    } finally {
      setSavingBiz(false);
    }
  };

  if (!data && !error) {
    return (
      <div style={{ display: "grid", gap: 16 }}>
        <Skeleton height={54} />
        <div className="grid-4">
          <Skeleton height={92} />
          <Skeleton height={92} />
          <Skeleton height={92} />
          <Skeleton height={92} />
        </div>
        <Skeleton height={240} />
      </div>
    );
  }

  if (!data && error) {
    return (
      <ErrorState
        title="Owner dashboard unavailable"
        message={error}
        onRetry={() => void loadDashboard()}
      />
    );
  }

  if (!data) return null;

  const maxChartWait = Math.max(
    10,
    ...data.queues.map((q) => Math.max(q.rolling_avg_service_mins, q.waiting_count))
  );

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Sub-Tabs Navigation */}
      <div className="subtabs-scroll" role="tablist" aria-label="Owner dashboard sections">
        {OWNER_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`subtab-btn ${activeTab === id ? "active" : ""}`}
            onClick={() => setActiveTab(id)}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {error && (
        <ErrorState
          title="Action failed"
          message={error}
          onRetry={() => void loadDashboard()}
        />
      )}

      {notice && (
        <div className="alert alert-success">
          <span>{notice}</span>
          <Button variant="secondary" size="sm" onClick={() => setNotice(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {/* 1. OVERVIEW */}
      {activeTab === "overview" && (
        <div style={{ display: "grid", gap: 16 }}>
          <div className="grid-4">
            <Card>
              <div className="kpi-label">{t("owner.servedToday")}</div>
              <div className="kpi-value" style={{ color: "var(--crowd-green-dot)" }}>
                {data.metrics.served_today}
              </div>
            </Card>
            <Card>
              <div className="kpi-label">{t("owner.noShowsToday")}</div>
              <div className="kpi-value" style={{ color: "var(--crowd-red-dot)" }}>
                {data.metrics.no_shows_today}
              </div>
            </Card>
            <Card>
              <div className="kpi-label">{t("owner.activeWaiting")}</div>
              <div className="kpi-value" style={{ color: "var(--primary-text)" }}>
                {data.metrics.active_waiting}
              </div>
            </Card>
            <Card>
              <div className="kpi-label">{t("owner.avgWait")}</div>
              <div className="kpi-value">{data.metrics.avg_wait_mins}m</div>
            </Card>
          </div>

          <Card>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16 }}>Queue Wait-Time &amp; Waiting Traffic</h3>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Rolling avg service time (mins) vs. active waiting count across your queues
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, fontSize: 12, fontWeight: 600 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: "var(--primary)" }} />
                  Avg Service (m)
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, background: "var(--crowd-amber-dot)" }} />
                  Waiting
                </span>
              </div>
            </div>

            {data.queues.length === 0 ? (
              <EmptyState
                icon={<BarChart3 size={24} />}
                title="No queues to visualize yet"
                description="Add a venue in Services & Counters to begin tracking queue traffic."
              />
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {data.queues.slice(0, 8).map((q) => {
                  const waitPct = Math.min(100, (q.rolling_avg_service_mins / maxChartWait) * 100);
                  const waitCountPct = Math.min(100, (q.waiting_count / maxChartWait) * 100);
                  return (
                    <div key={q.queue_id} style={{ display: "grid", gap: 4 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                        <span style={{ fontWeight: 600 }}>
                          {q.business_name} · #{q.queue_number} {q.service_type}
                        </span>
                        <span className="mono" style={{ color: "var(--text-muted)", fontSize: 12 }}>
                          {q.rolling_avg_service_mins}m / {q.waiting_count} waiting
                        </span>
                      </div>
                      <div style={{ display: "grid", gap: 4 }}>
                        <div style={{ height: 8, background: "var(--surface-alt)", borderRadius: 999, overflow: "hidden" }}>
                          <div
                            style={{
                              width: `${Math.max(4, waitPct)}%`,
                              height: "100%",
                              background: "var(--primary)",
                              borderRadius: 999,
                            }}
                          />
                        </div>
                        <div style={{ height: 8, background: "var(--surface-alt)", borderRadius: 999, overflow: "hidden" }}>
                          <div
                            style={{
                              width: `${Math.max(q.waiting_count > 0 ? 4 : 0, waitCountPct)}%`,
                              height: "100%",
                              background: "var(--crowd-amber-dot)",
                              borderRadius: 999,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <div className="grid-equal-2">
            <Card>
              <h4 style={{ margin: "0 0 12px", display: "flex", alignItems: "center", gap: 6 }}>
                <Star size={16} color="#f59e0b" /> Recent Visitor Feedback
              </h4>
              {data.recent_reviews.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>No reviews yet.</div>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {data.recent_reviews.slice(0, 5).map((rv) => (
                    <div
                      key={rv.log_id}
                      style={{
                        padding: 10,
                        borderRadius: "var(--radius-sm)",
                        background: "var(--surface-alt)",
                        fontSize: 13,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, gap: 8 }}>
                        <span>{rv.customer_name} · {rv.business_name}</span>
                        <span style={{ color: "#f59e0b" }}>{"★".repeat(rv.star_rating)}</span>
                      </div>
                      {rv.comment && (
                        <div style={{ color: "var(--text-muted)", marginTop: 3 }}>{rv.comment}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <h4 style={{ margin: "0 0 12px", display: "flex", alignItems: "center", gap: 6 }}>
                <ShieldAlert size={16} color="var(--crowd-red-dot)" /> {t("owner.qrAudit")}
              </h4>
              {data.qr_rejections.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  No rejected or replay QR scans recorded.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 8 }}>
                  {data.qr_rejections.slice(0, 5).map((rej) => (
                    <div
                      key={rej.audit_id}
                      style={{
                        padding: 10,
                        borderRadius: "var(--radius-sm)",
                        background: "var(--crowd-red-bg)",
                        color: "var(--crowd-red-text)",
                        fontSize: 12,
                      }}
                    >
                      <div style={{ fontWeight: 700 }}>
                        {rej.outcome} {rej.ticket_id ? `(${rej.ticket_id})` : ""}
                      </div>
                      <div>{rej.reason}</div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* 2. SERVICES & COUNTERS */}
      {activeTab === "services" && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18 }}>Managed Venues &amp; Active Counters</h3>
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  {data.businesses.length} venues · {data.queues.length} queues · {data.metrics.active_counters} active counters
                </div>
              </div>
              <Button variant="primary" onClick={() => setShowAddVenue((prev) => !prev)}>
                <PlusCircle size={16} /> {showAddVenue ? "Close Form" : "Add Venue & Queue"}
              </Button>
            </div>
          </Card>

          {showAddVenue && (
            <form onSubmit={handleCreateBusiness}>
              <Card elevated style={{ display: "grid", gap: 14 }}>
                <h4 style={{ margin: 0 }}>Create New Venue, Queue &amp; Counters</h4>
                <div className="grid-3">
                  <div>
                    <label className="field-label">Venue Name</label>
                    <input
                      className="input"
                      required
                      placeholder="e.g. GreenGrid EV Hub"
                      value={bizName}
                      onChange={(e) => setBizName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Sector</label>
                    <select
                      className="select"
                      value={bizSectorChoice}
                      onChange={(e) => setBizSectorChoice(e.target.value)}
                    >
                      {sectors.map((s) => (
                        <option key={s.sector_code} value={s.sector_code}>
                          {s.display_name} ({s.sector_code})
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ New Custom Sector…</option>
                    </select>
                  </div>
                  {bizSectorChoice === "__CUSTOM__" ? (
                    <div>
                      <label className="field-label">Custom Sector Name</label>
                      <input
                        className="input"
                        required
                        placeholder="e.g. EV Charging Hub"
                        value={bizCustomSector}
                        onChange={(e) => setBizCustomSector(e.target.value)}
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="field-label">Operating Hours</label>
                      <input
                        className="input"
                        value={bizHours}
                        onChange={(e) => setBizHours(e.target.value)}
                      />
                    </div>
                  )}
                  <div>
                    <label className="field-label">Address</label>
                    <input
                      className="input"
                      required
                      value={bizAddress}
                      onChange={(e) => setBizAddress(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Latitude / Longitude</label>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <input
                        className="input"
                        type="number"
                        step="0.0001"
                        value={bizLat}
                        onChange={(e) => setBizLat(Number(e.target.value))}
                      />
                      <input
                        className="input"
                        type="number"
                        step="0.0001"
                        value={bizLng}
                        onChange={(e) => setBizLng(Number(e.target.value))}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="field-label">Initial Queue Service</label>
                    <input
                      className="input"
                      required
                      value={bizService}
                      onChange={(e) => setBizService(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Default Service (mins)</label>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={120}
                      step="0.5"
                      value={bizDefaultMins}
                      onChange={(e) => setBizDefaultMins(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className="field-label">Counters (1–10)</label>
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={10}
                      value={bizCounters}
                      onChange={(e) => setBizCounters(Number(e.target.value))}
                    />
                  </div>
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <Button variant="secondary" onClick={() => setShowAddVenue(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" disabled={savingBiz}>
                    {savingBiz ? "Creating…" : "Create Venue on Map"}
                  </Button>
                </div>
              </Card>
            </form>
          )}

          <Card>
            <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <Tags size={16} color="var(--primary)" /> Add Dynamic Sector ({sectors.length} active)
            </div>
            <form
              onSubmit={handleCreateSector}
              style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}
            >
              <input
                className="input"
                style={{ flex: 2, minWidth: 180 }}
                required
                placeholder="e.g. Blood Bank, Coworking, EV Charging…"
                value={newSectorName}
                onChange={(e) => setNewSectorName(e.target.value)}
              />
              <input
                className="input"
                type="number"
                min={1}
                max={120}
                step="0.5"
                style={{ width: 110 }}
                aria-label="Default service minutes"
                value={newSectorMins}
                onChange={(e) => setNewSectorMins(Number(e.target.value))}
              />
              <Button type="submit" variant="primary" disabled={savingSector}>
                <PlusCircle size={15} /> Add Sector
              </Button>
            </form>
          </Card>

          <Card padding="none">
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Venue</th>
                    <th>Queue / Service</th>
                    <th>Counters</th>
                    <th>Waiting</th>
                    <th>Avg Service</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.queues.map((q) => (
                    <tr key={q.queue_id}>
                      <td style={{ fontWeight: 600 }}>{q.business_name}</td>
                      <td>
                        #{q.queue_number} · {q.service_type}
                      </td>
                      <td>{q.active_counters}</td>
                      <td>{q.waiting_count}</td>
                      <td className="mono">{q.rolling_avg_service_mins}m</td>
                      <td>
                        <Badge variant={q.is_gatekeeper_paused ? "red" : "green"}>
                          {q.is_gatekeeper_paused ? "Paused" : "Open"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* 3. STAFF ACCOUNTS */}
      {activeTab === "staff" && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card>
            <EmptyState
              icon={<Users size={28} />}
              title="Staff Account Management"
              description="The backend API currently manages counter assignment through seeded STAFF accounts and the Staff Counter Portal. Dedicated staff CRUD endpoints are planned for the next backend release."
              action={
                <Link to="/staff">
                  <Button variant="primary">
                    <Building2 size={16} /> Open Staff Counter Portal
                  </Button>
                </Link>
              }
            />
          </Card>

          <div className="grid-3">
            <Card>
              <div className="kpi-label">Active Counters</div>
              <div className="kpi-value" style={{ color: "var(--primary-text)" }}>
                {data.metrics.active_counters}
              </div>
            </Card>
            <Card>
              <div className="kpi-label">Managed Venues</div>
              <div className="kpi-value">{data.businesses.length}</div>
            </Card>
            <Card>
              <div className="kpi-label">Demo Staff Login</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 700, marginTop: 10 }}>
                staff@nexq.app
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* 4. OPERATING HOURS & CROWD THRESHOLDS */}
      {activeTab === "hours" && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card>
            <h3 style={{ margin: "0 0 10px", fontSize: 17 }}>
              Crowd Pin Thresholds (Platform Invariant)
            </h3>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--text-muted)" }}>
              Read-only reference matching backend crowd pin rules across the Discover Map and Store pages.
            </p>
            <div className="grid-3">
              <div style={{ padding: 14, borderRadius: "var(--radius-sm)", background: "var(--surface-alt)", border: "1px solid var(--border)" }}>
                <CrowdPill pin="GREEN" />
                <div style={{ fontSize: 13, marginTop: 8, fontWeight: 600 }}>
                  ≤ 5 waiting AND &lt; 15 min est. wait
                </div>
              </div>
              <div style={{ padding: 14, borderRadius: "var(--radius-sm)", background: "var(--surface-alt)", border: "1px solid var(--border)" }}>
                <CrowdPill pin="AMBER" />
                <div style={{ fontSize: 13, marginTop: 8, fontWeight: 600 }}>
                  6–15 waiting OR 15–35 min est. wait
                </div>
              </div>
              <div style={{ padding: 14, borderRadius: "var(--radius-sm)", background: "var(--surface-alt)", border: "1px solid var(--border)" }}>
                <CrowdPill pin="RED" />
                <div style={{ fontSize: 13, marginTop: 8, fontWeight: 600 }}>
                  &gt; 15 waiting OR &gt; 35 min est. wait
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 17 }}>Update Operating Hours &amp; Status</h3>
              <Link to="/admin">
                <Button variant="secondary" size="sm">Open Admin Moderation</Button>
              </Link>
            </div>
            <form onSubmit={handleSaveBusinessSettings} className="grid-4" style={{ alignItems: "end" }}>
              <div>
                <label className="field-label">Venue</label>
                <select
                  className="select"
                  value={editBizId || data.businesses[0]?.business_id || ""}
                  onChange={(e) => {
                    const id = e.target.value;
                    setEditBizId(id);
                    const b = data.businesses.find((x) => x.business_id === id);
                    if (b) {
                      setEditHours(b.operating_hours);
                      setEditIsOpen(b.is_open);
                    }
                  }}
                >
                  {data.businesses.map((b) => (
                    <option key={b.business_id} value={b.business_id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">Operating Hours</label>
                <input
                  className="input"
                  value={editHours}
                  onChange={(e) => setEditHours(e.target.value)}
                  placeholder="09:00 - 20:00"
                />
              </div>
              <div>
                <label className="field-label">Holiday Note (optional)</label>
                <input
                  className="input"
                  value={editHolidayNote}
                  onChange={(e) => setEditHolidayNote(e.target.value)}
                  placeholder="e.g. Closed Sunday"
                />
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, minHeight: 44 }}>
                  <input
                    type="checkbox"
                    checked={editIsOpen}
                    onChange={(e) => setEditIsOpen(e.target.checked)}
                    style={{ width: 18, height: 18 }}
                  />
                  Open
                </label>
                <Button type="submit" variant="primary" size="sm" disabled={savingSettings}>
                  {savingSettings ? "Saving…" : "Save"}
                </Button>
              </div>
            </form>
          </Card>

          <Card padding="none">
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Venue</th>
                    <th>Category</th>
                    <th>Operating Hours</th>
                    <th>Status</th>
                    <th>Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {data.businesses.map((b) => (
                    <tr key={b.business_id}>
                      <td style={{ fontWeight: 600 }}>{b.name}</td>
                      <td>
                        <Badge variant="blue">{b.category}</Badge>
                      </td>
                      <td className="mono">{b.operating_hours}</td>
                      <td>
                        <Badge variant={b.is_open ? "green" : "red"}>
                          {b.is_open ? "Open" : "Closed"}
                        </Badge>
                      </td>
                      <td>
                        ★ {b.reputation_score.toFixed(1)} ({b.total_ratings})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* 5. ML WAIT-TIME MODEL */}
      {activeTab === "ml" && (
        <div style={{ display: "grid", gap: 14 }}>
          {data.queues.map((q) => {
            const rt = lastRetrain[q.queue_id];
            return (
              <Card key={q.queue_id} style={{ display: "grid", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "var(--primary-text)" }}>
                      {q.business_name}
                    </div>
                    <div style={{ fontSize: 17, fontWeight: 700 }}>
                      #{q.queue_number} · {q.service_type}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setPosterQueue({
                          queue_id: q.queue_id,
                          queue_number: q.queue_number,
                          service_type: q.service_type,
                          business_id: q.business_id,
                          business_name: q.business_name,
                          business_category: data.businesses.find(
                            (b) => b.business_id === q.business_id
                          )?.category,
                        })
                      }
                    >
                      <QrCode size={14} /> Walk-In Join QR
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={retrainingId === q.queue_id}
                      onClick={() => void handleRetrain(q.queue_id)}
                    >
                      <RefreshCw size={15} />
                      {retrainingId === q.queue_id ? t("owner.retraining") : t("owner.retrainBtn")}
                    </Button>
                  </div>
                </div>

                <div className="grid-4">
                  <div style={{ padding: 12, borderRadius: "var(--radius-sm)", background: "var(--surface-alt)" }}>
                    <div className="kpi-label">{t("owner.deployedModel")}</div>
                    <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                      <BrainCircuit size={15} color="var(--purple)" />
                      {q.ml_model.algorithm}
                    </div>
                  </div>
                  <div style={{ padding: 12, borderRadius: "var(--radius-sm)", background: "var(--surface-alt)" }}>
                    <div className="kpi-label">
                      {t("owner.mae")} / {t("owner.rmse")}
                    </div>
                    <div className="mono" style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>
                      {q.ml_model.mae !== null
                        ? `${q.ml_model.mae} / ${q.ml_model.rmse}`
                        : "Untrained"}
                    </div>
                  </div>
                  <div style={{ padding: 12, borderRadius: "var(--radius-sm)", background: "var(--surface-alt)" }}>
                    <div className="kpi-label">{t("owner.logs30d")}</div>
                    <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>
                      {q.logs_last_30_days} logs (S_roll: {q.rolling_avg_service_mins}m)
                    </div>
                  </div>
                  <div style={{ padding: 12, borderRadius: "var(--radius-sm)", background: "var(--surface-alt)" }}>
                    <div className="kpi-label">{t("owner.lastTrained")}</div>
                    <div style={{ fontWeight: 700, fontSize: 14, marginTop: 4 }}>
                      {q.ml_model.last_trained_date ?? "Cold Start"}
                    </div>
                  </div>
                </div>

                {rt && (
                  <div
                    className={`alert ${rt.deployed ? "alert-success" : "alert-warn"}`}
                    style={{ flexDirection: "column", alignItems: "flex-start" }}
                  >
                    <div style={{ fontWeight: 700 }}>{rt.reason}</div>
                    <div style={{ fontSize: 12 }}>
                      Samples: {rt.total_samples} (removed {rt.outliers_removed} outliers |z|&gt;3) ·
                      Split: {rt.trained_samples}/{rt.validation_samples} · Prev MAE:{" "}
                      {rt.previous_mae ?? "N/A"} → Candidate MAE: {rt.candidate_mae} (RMSE{" "}
                      {rt.candidate_rmse})
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                      {rt.candidates_evaluated.map((cand) => (
                        <Badge key={cand.algorithm} variant="neutral" className="mono">
                          {cand.algorithm}: MAE {cand.mae} / RMSE {cand.rmse}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* 6. QR POSTERS (Printable Counter Posters + Live Lobby TV Display link) */}
      {activeTab === "posters" && (
        <div style={{ display: "grid", gap: 16 }}>
          <Card>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18 }}>Printable Counter QR Posters</h3>
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  Encodes <code className="mono">/join/:storeId</code> with 3-step scan instructions, crowd legend, A4 print view, and PNG/SVG download.
                </div>
              </div>
              {data.businesses[0] && (
                <Link to={`/tv/${data.businesses[0].business_id}`} target="_blank">
                  <Button variant="primary" size="sm">
                    <Tv size={15} /> Open Lobby TV Display
                  </Button>
                </Link>
              )}
            </div>
          </Card>

          <div className="grid-3">
            {data.queues.map((q) => {
              const joinUrl = buildStoreJoinUrl(q.business_id, q.queue_id);
              const bizCategory = data.businesses.find(
                (b) => b.business_id === q.business_id
              )?.category;
              return (
                <Card key={q.queue_id} style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <div style={{ background: "#fff", padding: 6, borderRadius: 8, border: "1px solid var(--border)", flexShrink: 0 }}>
                    <QRCodeSVG value={joinUrl} size={74} level="M" />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--primary-text)" }}>
                      {q.business_name}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      #{q.queue_number} · {q.service_type}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
                      {q.waiting_count} waiting
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          setPosterQueue({
                            queue_id: q.queue_id,
                            queue_number: q.queue_number,
                            service_type: q.service_type,
                            business_id: q.business_id,
                            business_name: q.business_name,
                            business_category: bizCategory,
                          })
                        }
                      >
                        <QrCode size={13} /> Print / Download
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          void navigator.clipboard.writeText(joinUrl).catch(() => {});
                          setCopiedQueueId(q.queue_id);
                          window.setTimeout(() => setCopiedQueueId(null), 1500);
                        }}
                      >
                        <Copy size={13} /> {copiedQueueId === q.queue_id ? t("ticket.copied") : "Link"}
                      </Button>
                      <Link to={`/tv/${q.business_id}`} target="_blank">
                        <Button variant="ghost" size="sm">
                          <Tv size={13} /> TV
                        </Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {posterQueue && (
        <QueueQRPosterModal
          queueId={posterQueue.queue_id}
          queueNumber={posterQueue.queue_number}
          serviceType={posterQueue.service_type}
          businessId={posterQueue.business_id}
          businessName={posterQueue.business_name}
          businessCategory={posterQueue.business_category}
          onClose={() => setPosterQueue(null)}
        />
      )}
    </div>
  );
}
