import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  CalendarClock,
  Clock,
  MapPin,
  PauseCircle,
  Sparkles,
  Star,
  Users,
  Zap,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { PriorityPassCheckoutModal } from "../components/PriorityPassCheckoutModal";
import { CustomerLayout } from "../components/layout/CustomerLayout";
import { translateApiError } from "../i18n/errorCodes";
import {
  Badge,
  Button,
  Card,
  CrowdPill,
  EmptyState,
  ErrorState,
  Modal,
  Skeleton,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import type {
  BusinessReview,
  BusinessSummary,
  QueueInfo,
  SlotAvailability,
} from "../types";

export function StoreDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { token, user, registerJoinedTicket, registerBookedAppointment } = useAuth();

  const [business, setBusiness] = useState<BusinessSummary | null>(null);
  const [queues, setQueues] = useState<QueueInfo[]>([]);
  const [reviews, setReviews] = useState<BusinessReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [alreadyInQueue, setAlreadyInQueue] = useState(false);
  const [priorityPass, setPriorityPass] = useState(false);
  const [checkoutQueue, setCheckoutQueue] = useState<QueueInfo | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // Appointment modal state
  const [slotQueue, setSlotQueue] = useState<QueueInfo | null>(null);
  const [slotDate, setSlotDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [slotPeriod, setSlotPeriod] = useState<"MORNING" | "AFTERNOON">("MORNING");
  const [slotPriority, setSlotPriority] = useState(false);
  const [slotsData, setSlotsData] = useState<SlotAvailability | null>(null);

  const loadStore = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getBusinessDetail(id);
      setBusiness(res.business);
      setQueues(res.queues);
      setReviews(res.recent_reviews);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Couldn't load store details. Check your connection and retry."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!slotQueue) return;
    void api
      .getQueueSlots(slotQueue.queue_id, slotDate)
      .then(setSlotsData)
      .catch(() => setSlotsData(null));
  }, [slotQueue, slotDate]);

  const performJoin = async (queue: QueueInfo, usePriority: boolean, rethrow = false) => {
    if (!token || !user) {
      navigate("/login", { state: { from: `/store/${id ?? ""}` } });
      return;
    }
    if (user.role !== "CUSTOMER") {
      const msg = t("errors.FORBIDDEN");
      setActionError(msg);
      if (rethrow) throw new Error(msg);
      return;
    }
    setActionBusy(true);
    setActionError(null);
    setAlreadyInQueue(false);
    try {
      const res = await api.joinQueue(token, queue.queue_id, usePriority);
      registerJoinedTicket(res.ticket, res.qr_pass);
      navigate(`/ticket/${res.ticket.ticket_id}`);
    } catch (err) {
      const msg = translateApiError(t, err);
      setAlreadyInQueue(err instanceof ApiError && err.code === "ALREADY_IN_QUEUE");
      setActionError(msg);
      if (rethrow) throw new Error(msg);
    } finally {
      setActionBusy(false);
    }
  };

  const handleJoin = async (queue: QueueInfo) => {
    if (!token || !user) {
      navigate("/login", { state: { from: `/store/${id ?? ""}` } });
      return;
    }
    if (priorityPass) {
      setCheckoutQueue(queue);
      return;
    }
    await performJoin(queue, false);
  };

  const handleBookSlot = async () => {
    if (!slotQueue) return;
    if (!token || !user) {
      navigate("/login", { state: { from: `/store/${id ?? ""}` } });
      return;
    }
    if (user.role !== "CUSTOMER") {
      setActionError("Sign in with a Customer account to book advance appointments.");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await api.bookAppointment(token, {
        queue_id: slotQueue.queue_id,
        slot_date: slotDate,
        slot_period: slotPeriod,
        is_priority_pass: slotPriority,
      });
      setSlotQueue(null);
      registerBookedAppointment(res.appointment, res.qr_pass);
      navigate("/ticket/active");
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Failed to book appointment slot.");
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <CustomerLayout>
      <div style={{ maxWidth: 920, margin: "0 auto", display: "grid", gap: 18 }}>
        <div>
          <Link to="/">
            <Button variant="ghost" size="sm">
              <ArrowLeft size={16} /> Back to Discover Map
            </Button>
          </Link>
        </div>

        {loading && (
          <div style={{ display: "grid", gap: 16 }}>
            <Skeleton height={130} />
            <Skeleton height={140} />
            <Skeleton height={140} />
          </div>
        )}

        {!loading && error && (
          <ErrorState
            title="Store not available"
            message={error}
            onRetry={() => void loadStore()}
          />
        )}

        {!loading && !error && !business && (
          <Card>
            <EmptyState
              icon={<MapPin size={26} />}
              title="Store not found"
              description="This venue may have been removed or the link is incorrect."
              action={
                <Link to="/">
                  <Button variant="primary">Browse Nearby Venues</Button>
                </Link>
              }
            />
          </Card>
        )}

        {!loading && !error && business && (
          <>
            <Card elevated>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                    <Badge variant="blue">{business.category}</Badge>
                    <CrowdPill pin={business.crowd_pin} />
                    <Badge variant={business.is_open ? "green" : "red"}>
                      {business.is_open ? "Open Now" : "Closed"}
                    </Badge>
                  </div>
                  <h1 style={{ margin: 0, fontSize: "clamp(22px, 4vw, 28px)", fontWeight: 800 }}>
                    {business.name}
                  </h1>
                  <div style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 4, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <MapPin size={15} /> {business.address} · {business.operating_hours}
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 800, fontSize: 20 }}>
                    <Star size={18} fill="#f59e0b" color="#f59e0b" />
                    {business.reputation_score.toFixed(1)}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {business.total_ratings} reviews
                  </div>
                </div>
              </div>
            </Card>

            {actionError && (
              <div style={{ display: "grid", gap: 8 }}>
                <ErrorState
                  title="Queue join"
                  message={actionError}
                  onRetry={() => {
                    setActionError(null);
                    setAlreadyInQueue(false);
                  }}
                />
                {alreadyInQueue && (
                  <div>
                    <Link to="/ticket/active">
                      <Button variant="primary" size="sm">
                        View My Active Ticket
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Priority Pass Toggle */}
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "12px 16px",
                minHeight: 50,
                borderRadius: "var(--radius-md)",
                background: priorityPass ? "var(--purple-soft)" : "var(--surface)",
                border: priorityPass
                  ? "1px solid var(--purple-border)"
                  : "1px solid var(--border)",
                fontSize: 14,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={priorityPass}
                onChange={(e) => setPriorityPass(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              <Zap size={17} color="var(--purple)" />
              {t("discover.priorityPass")}
            </label>

            {/* Services & Queues */}
            <div style={{ display: "grid", gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Queues &amp; Appointments</h2>
              {queues.length === 0 ? (
                <Card>
                  <EmptyState
                    icon={<Clock size={24} />}
                    title="No active queues"
                    description="This venue hasn't opened any queue desks yet."
                  />
                </Card>
              ) : (
                queues.map((q) => (
                  <Card key={q.queue_id} style={{ display: "grid", gap: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontSize: 17, fontWeight: 700 }}>
                          #{q.queue_number} · {q.service_type}
                        </div>
                        <div style={{ display: "flex", gap: 12, marginTop: 6, flexWrap: "wrap", fontSize: 13, color: "var(--text-secondary)" }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <Users size={14} /> {q.waiting_count} {t("discover.waiting")}
                          </span>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 700 }}>
                            <Clock size={14} color="var(--primary)" /> ~{q.est_wait_mins} {t("discover.mins")}
                          </span>
                          <span>{q.active_counters} {t("discover.counters")}</span>
                        </div>
                      </div>
                      <CrowdPill pin={q.crowd_pin} />
                    </div>

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      {q.prediction_source === "cold_start_heuristic" || q.ml_mode === "COLD_START" ? (
                        <Badge variant="amber">Estimated (new venue)</Badge>
                      ) : (
                        <Badge variant="blue">
                          <Sparkles size={12} /> ML Model: {q.ml_algorithm}
                        </Badge>
                      )}
                      {q.is_gatekeeper_paused && (
                        <Badge variant="red">
                          <PauseCircle size={12} /> {t("discover.gatekeeperPaused")}
                        </Badge>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <Button
                        variant="primary"
                        size="lg"
                        disabled={actionBusy || q.is_gatekeeper_paused}
                        onClick={() => void handleJoin(q)}
                      >
                        <Zap size={16} /> Join Queue Now
                      </Button>
                      <Button
                        variant="secondary"
                        size="lg"
                        disabled={actionBusy}
                        onClick={() => setSlotQueue(q)}
                      >
                        <CalendarClock size={16} /> {t("discover.bookSlot")}
                      </Button>
                    </div>
                  </Card>
                ))
              )}
            </div>

            {/* Recent Reviews */}
            <Card>
              <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>
                {t("discover.recentReviews")} ({reviews.length})
              </h3>
              {reviews.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  No visitor reviews submitted yet.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {reviews.slice(0, 6).map((rv) => (
                    <div
                      key={rv.log_id}
                      style={{
                        padding: 12,
                        borderRadius: "var(--radius-sm)",
                        background: "var(--surface-alt)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 13 }}>
                        <span>{rv.customer_name}</span>
                        <span style={{ color: "#f59e0b" }}>{"★".repeat(rv.star_rating)}</span>
                      </div>
                      {rv.comment && (
                        <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
                          {rv.comment}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </>
        )}

        {/* Advance Appointment Slot Booking Modal */}
        <Modal
          open={Boolean(slotQueue)}
          title={t("discover.bookSlot")}
          onClose={() => setSlotQueue(null)}
        >
          <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--text-muted)" }}>
            {business?.name} — <strong>{slotQueue?.service_type}</strong>
          </p>
          <div style={{ display: "grid", gap: 14 }}>
            <div>
              <label className="field-label">Date</label>
              <input
                type="date"
                className="input"
                value={slotDate}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setSlotDate(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {(["MORNING", "AFTERNOON"] as const).map((period) => {
                const info = slotsData?.slots[period];
                return (
                  <Button
                    key={period}
                    variant={slotPeriod === period ? "primary" : "secondary"}
                    style={{ flexDirection: "column", minHeight: 64, padding: 10 }}
                    onClick={() => setSlotPeriod(period)}
                  >
                    <span>{period === "MORNING" ? "Morning (09:30)" : "Afternoon (14:30)"}</span>
                    <span style={{ fontSize: 11, opacity: 0.88 }}>
                      {info ? `${info.remaining}/${info.capacity} open` : "Checking…"}
                    </span>
                  </Button>
                );
              })}
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, minHeight: 44 }}>
              <input
                type="checkbox"
                checked={slotPriority}
                onChange={(e) => setSlotPriority(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              <Zap size={15} color="var(--purple)" /> {t("discover.priorityPass")}
            </label>

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <Button variant="secondary" onClick={() => setSlotQueue(null)}>
                Cancel
              </Button>
              <Button variant="primary" disabled={actionBusy} onClick={() => void handleBookSlot()}>
                {actionBusy ? "Booking…" : "Confirm Slot & QR"}
              </Button>
            </div>
          </div>
        </Modal>

        {/* Priority Pass Demo / Sandbox Checkout Modal */}
        <PriorityPassCheckoutModal
          open={Boolean(checkoutQueue)}
          businessName={business?.name ?? ""}
          serviceType={checkoutQueue?.service_type ?? ""}
          onClose={() => setCheckoutQueue(null)}
          onConfirm={async () => {
            if (checkoutQueue) {
              await performJoin(checkoutQueue, true, true);
            }
          }}
        />
      </div>
    </CustomerLayout>
  );
}
