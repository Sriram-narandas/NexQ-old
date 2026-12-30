import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { QRCodeSVG } from "qrcode.react";
import {
  BellOff,
  BellRing,
  CheckCircle2,
  Copy,
  LogOut,
  MapPin,
  Star,
  Ticket,
  Volume2,
  Zap,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type { ConnectionStatus } from "../hooks/useQueueStream";
import type { AppointmentInfo, TicketInfo } from "../types";
import { playTurnChime } from "../utils/audioChime";
import { Badge, Button, Card, ConnectionBadge, EmptyState, ErrorState, Modal } from "./ui";

interface LiveTicketPanelProps {
  token: string;
  tickets: TicketInfo[];
  appointments: AppointmentInfo[];
  selectedTicketId?: string;
  wsStatus: ConnectionStatus;
  chimesEnabled: boolean;
  onToggleChimes: (enabled: boolean) => void;
  feedbackTicket: TicketInfo | null;
  onDismissFeedback: () => void;
  onRefresh: () => Promise<void>;
  onOpenFeedback: (ticket: TicketInfo) => void;
}

export function LiveTicketPanel({
  token,
  tickets,
  appointments,
  selectedTicketId,
  wsStatus,
  chimesEnabled,
  onToggleChimes,
  feedbackTicket,
  onDismissFeedback,
  onRefresh,
  onOpenFeedback,
}: LiveTicketPanelProps) {
  const { t } = useTranslation();
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  // Confirmation modal state
  const [confirmLeaveTicket, setConfirmLeaveTicket] = useState<TicketInfo | null>(null);
  const [confirmCancelAppt, setConfirmCancelAppt] = useState<AppointmentInfo | null>(null);

  const activeTicket =
    (selectedTicketId && selectedTicketId !== "active"
      ? tickets.find((tk) => tk.ticket_id === selectedTicketId)
      : undefined) ??
    tickets.find((tk) => tk.status === "CALLED" || tk.status === "WAITING") ??
    tickets[0] ??
    null;

  useEffect(() => {
    setRating(5);
    setComment("");
  }, [feedbackTicket?.ticket_id]);

  const handleCopy = async (qrToken: string) => {
    await navigator.clipboard.writeText(qrToken).catch(() => {});
    setCopiedToken(qrToken);
    window.setTimeout(() => setCopiedToken(null), 1800);
  };

  const handleConfirmLeave = async () => {
    if (!confirmLeaveTicket) return;
    setBusy(true);
    setError(null);
    try {
      await api.leaveTicket(token, confirmLeaveTicket.ticket_id);
      setConfirmLeaveTicket(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to leave queue right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancelAppt = async () => {
    if (!confirmCancelAppt) return;
    setBusy(true);
    setError(null);
    try {
      await api.cancelAppointment(token, confirmCancelAppt.appointment_id);
      setConfirmCancelAppt(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to cancel appointment.");
    } finally {
      setBusy(false);
    }
  };

  const handleFeedbackSubmit = async () => {
    if (!feedbackTicket) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.submitFeedback(token, {
        ticket_id: feedbackTicket.ticket_id,
        star_rating: rating,
        comment,
      });
      setFeedbackSuccess(
        `Thanks for reviewing! +${res.points_awarded} loyalty pts credited (rating now ★ ${res.business_reputation_score.toFixed(1)}).`
      );
      onDismissFeedback();
      await onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't submit your review. Please retry.");
    } finally {
      setBusy(false);
    }
  };

  const statusBadgeVariant = (status: TicketInfo["status"]) => {
    if (status === "CALLED") return "green" as const;
    if (status === "WAITING") return "amber" as const;
    if (status === "COMPLETED") return "blue" as const;
    return "neutral" as const;
  };

  return (
    <div style={{ display: "grid", gap: 20 }}>
      {error && (
        <ErrorState
          title="Ticket action failed"
          message={error}
          onRetry={() => {
            setError(null);
            void onRefresh();
          }}
        />
      )}

      {feedbackSuccess && (
        <div className="alert alert-success">
          <span>{feedbackSuccess}</span>
          <Button variant="secondary" size="sm" onClick={() => setFeedbackSuccess(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {!activeTicket ? (
        <Card elevated padding="lg">
          <EmptyState
            icon={<Ticket size={28} />}
            title="No active queue ticket"
            description={t("ticket.noActive")}
            action={
              <Link to="/">
                <Button variant="primary" size="lg">
                  <MapPin size={18} /> Explore Nearby Venues
                </Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <section className="boarding-pass" aria-label="Digital queue boarding pass">
          <div className="boarding-pass-grid">
            {/* Left: Boarding Pass Primary Details */}
            <div className="boarding-pass-main">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <ConnectionBadge status={wsStatus} />
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {activeTicket.is_priority_pass && (
                    <Badge variant="purple">
                      <Zap size={12} /> Priority Pass
                    </Badge>
                  )}
                  <Badge variant={statusBadgeVariant(activeTicket.status)}>
                    {activeTicket.status}
                  </Badge>
                </div>
              </div>

              <div>
                <div className="kpi-label">{t("ticket.activeTicket")}</div>
                <div className="ticket-token-hero mono">{activeTicket.ticket_id}</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 6 }}>
                  {activeTicket.business_name}
                </div>
                <div style={{ fontSize: 14, color: "var(--text-muted)" }}>
                  {activeTicket.service_type}
                </div>
              </div>

              {activeTicket.status === "WAITING" && activeTicket.position_in_line <= 2 && (
                <div className="alert alert-warn">
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <BellRing size={18} /> {t("ticket.turnApproachingBanner")}
                  </span>
                </div>
              )}

              {activeTicket.status === "CALLED" && (
                <div className="alert alert-success">
                  <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700 }}>
                    <BellRing size={18} /> {t("ticket.counterAssigned")}:{" "}
                    {activeTicket.counter_label ?? `Counter #${activeTicket.counter_id ?? 1}`}
                  </span>
                </div>
              )}

              {/* Prioritized KPI Metrics */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    padding: 14,
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-alt)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div className="kpi-label">{t("ticket.estWait")}</div>
                  <div className="kpi-value" style={{ fontSize: 32 }}>
                    {activeTicket.status === "WAITING" ? `${activeTicket.est_wait_mins}m` : "Now"}
                  </div>
                </div>
                <div
                  style={{
                    padding: 14,
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-alt)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div className="kpi-label">People Ahead</div>
                  <div className="kpi-value" style={{ fontSize: 32 }}>
                    {activeTicket.status === "WAITING"
                      ? Math.max(0, activeTicket.position_in_line - 1)
                      : 0}
                  </div>
                  {activeTicket.status === "WAITING" && (
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                      Position #{activeTicket.position_in_line} in line
                    </div>
                  )}
                </div>
              </div>

              {/* Chime Toggle + Actions */}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Button
                  variant={chimesEnabled ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => onToggleChimes(!chimesEnabled)}
                >
                  {chimesEnabled ? <BellRing size={15} /> : <BellOff size={15} />}
                  Chime: {chimesEnabled ? "On" : "Muted"}
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => playTurnChime("approaching")}
                >
                  <Volume2 size={15} /> Test Alert
                </Button>

                {activeTicket.status === "WAITING" && (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={busy}
                    onClick={() => setConfirmLeaveTicket(activeTicket)}
                  >
                    <LogOut size={15} /> {t("ticket.leaveQueue")}
                  </Button>
                )}

                {activeTicket.status === "COMPLETED" && !activeTicket.submitted_rating && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => onOpenFeedback(activeTicket)}
                  >
                    <Star size={15} /> {t("ticket.rateVisit")}
                  </Button>
                )}
              </div>
            </div>

            {/* Right: Single-Use Cryptographic QR Stub */}
            <div className="boarding-pass-qr">
              <div style={{ fontWeight: 800, fontSize: 14 }}>Single-Use Check-In QR</div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", maxWidth: 240 }}>
                HMAC-SHA256 signed pass · Show at counter upon arrival (+10 pts)
              </div>

              {activeTicket.qr_pass ? (
                <>
                  <div
                    className="qr-frame"
                    style={{ opacity: activeTicket.qr_pass.is_used ? 0.45 : 1 }}
                  >
                    <QRCodeSVG value={activeTicket.qr_pass.qr_token} size={172} level="M" />
                  </div>

                  {activeTicket.arrived_verified || activeTicket.qr_pass.is_used ? (
                    <Badge variant="green">
                      <CheckCircle2 size={13} /> {t("ticket.qrVerified")}
                    </Badge>
                  ) : (
                    <Badge variant="blue">{t("ticket.qrPending")}</Badge>
                  )}

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleCopy(activeTicket.qr_pass!.qr_token)}
                  >
                    <Copy size={14} />
                    {copiedToken === activeTicket.qr_pass.qr_token
                      ? t("ticket.copied")
                      : t("ticket.copyToken")}
                  </Button>
                </>
              ) : (
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  No QR pass attached to this ticket.
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Recent Tickets */}
      {tickets.length > 1 && (
        <Card>
          <h4 style={{ margin: "0 0 12px", fontSize: 15 }}>Recent Tickets</h4>
          <div style={{ display: "grid", gap: 8 }}>
            {tickets.slice(0, 6).map((tk) => (
              <div
                key={tk.ticket_id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 12px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--surface-alt)",
                  border: "1px solid var(--border)",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                <Link to={`/ticket/${tk.ticket_id}`} style={{ minWidth: 0 }}>
                  <span className="mono" style={{ fontWeight: 700, marginRight: 8 }}>
                    {tk.ticket_id}
                  </span>
                  <span style={{ fontSize: 13 }}>
                    {tk.business_name} · {tk.service_type}
                  </span>
                </Link>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Badge variant={statusBadgeVariant(tk.status)}>{tk.status}</Badge>
                  {tk.status === "COMPLETED" && !tk.submitted_rating && (
                    <Button variant="primary" size="sm" onClick={() => onOpenFeedback(tk)}>
                      <Star size={13} /> Rate
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Advance Appointments */}
      <Card>
        <h4 style={{ margin: "0 0 12px", fontSize: 15 }}>{t("ticket.appointmentsTitle")}</h4>
        {appointments.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
            No advance appointments booked yet. Open a store page to reserve a morning or afternoon slot.
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {appointments.map((ap) => (
              <div
                key={ap.appointment_id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: 12,
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--surface-alt)",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{ap.business_name}</div>
                  <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                    {ap.service_type} · {ap.slot_date} ({ap.slot_period})
                    {ap.is_priority_pass && " · Priority Pass"}
                  </div>
                  <div style={{ marginTop: 6 }}>
                    <Badge variant={ap.status === "CHECKED_IN" ? "green" : "blue"}>
                      {ap.status}
                    </Badge>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {ap.qr_pass && ap.status === "BOOKED" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleCopy(ap.qr_pass!.qr_token)}
                    >
                      <Copy size={14} />
                      {copiedToken === ap.qr_pass.qr_token ? t("ticket.copied") : "Copy QR"}
                    </Button>
                  )}
                  {ap.status === "BOOKED" && (
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      onClick={() => setConfirmCancelAppt(ap)}
                    >
                      {t("ticket.cancelAppointment")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Confirm Leave Queue Modal */}
      <Modal
        open={Boolean(confirmLeaveTicket)}
        title="Leave this queue?"
        onClose={() => setConfirmLeaveTicket(null)}
        maxWidth={420}
      >
        <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--text-secondary)" }}>
          You will lose position <strong>#{confirmLeaveTicket?.position_in_line}</strong> for ticket{" "}
          <strong className="mono">{confirmLeaveTicket?.ticket_id}</strong> at{" "}
          <strong>{confirmLeaveTicket?.business_name}</strong>. This cannot be undone.
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
          <Button variant="secondary" onClick={() => setConfirmLeaveTicket(null)}>
            Stay in Queue
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void handleConfirmLeave()}>
            {busy ? "Leaving…" : "Yes, Leave Queue"}
          </Button>
        </div>
      </Modal>

      {/* Confirm Cancel Appointment Modal */}
      <Modal
        open={Boolean(confirmCancelAppt)}
        title="Cancel appointment slot?"
        onClose={() => setConfirmCancelAppt(null)}
        maxWidth={420}
      >
        <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--text-secondary)" }}>
          Cancel your <strong>{confirmCancelAppt?.slot_period}</strong> slot on{" "}
          <strong>{confirmCancelAppt?.slot_date}</strong> at{" "}
          <strong>{confirmCancelAppt?.business_name}</strong>?
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, flexWrap: "wrap" }}>
          <Button variant="secondary" onClick={() => setConfirmCancelAppt(null)}>
            Keep Slot
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void handleConfirmCancelAppt()}>
            {busy ? "Canceling…" : "Yes, Cancel Slot"}
          </Button>
        </div>
      </Modal>

      {/* Post-Visit 5-Star Feedback Modal */}
      <Modal
        open={Boolean(feedbackTicket)}
        title={t("ticket.rateVisit")}
        onClose={onDismissFeedback}
        maxWidth={460}
      >
        <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--text-muted)" }}>
          {feedbackTicket?.business_name} ·{" "}
          <span className="mono">{feedbackTicket?.ticket_id}</span>
        </p>
        <div style={{ display: "flex", gap: 8, marginBottom: 14, justifyContent: "center" }}>
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              className="icon-btn"
              style={{ minWidth: 50, minHeight: 50 }}
              aria-label={`Rate ${star} stars`}
              onClick={() => setRating(star)}
            >
              <Star
                size={24}
                fill={star <= rating ? "#f59e0b" : "none"}
                color={star <= rating ? "#f59e0b" : "var(--text-muted)"}
              />
            </button>
          ))}
        </div>
        <textarea
          className="textarea"
          rows={3}
          placeholder={t("ticket.commentPlaceholder")}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
          <Button variant="secondary" onClick={onDismissFeedback}>
            Later
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void handleFeedbackSubmit()}>
            {busy ? "Submitting…" : t("ticket.submitRating")}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
