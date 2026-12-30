import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import {
  BellOff,
  BellRing,
  CheckCircle2,
  Copy,
  LogIn,
  LogOut,
  Printer,
  Ticket,
  Volume2,
  Zap,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { LiveTicketPanel } from "../components/LiveTicketPanel";
import { PushAlertBanner } from "../components/PushAlertBanner";
import { CustomerLayout } from "../components/layout/CustomerLayout";
import {
  Badge,
  Button,
  Card,
  ConnectionBadge,
  EmptyState,
  ErrorState,
  Modal,
  Skeleton,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useQueueStream } from "../hooks/useQueueStream";
import type { QRPass, QueueEventEnvelope, TicketInfo } from "../types";
import { playTurnChime } from "../utils/audioChime";
import {
  getGuestTicket,
  getLatestGuestTicket,
  removeGuestTicket,
  updateGuestTicketState,
} from "../utils/guestTickets";

export function LiveTicketPage() {
  const { id } = useParams<{ id?: string }>();
  const {
    token,
    user,
    authLoading,
    tickets,
    appointments,
    wsStatus,
    chimesEnabled,
    setChimesEnabled,
    feedbackTicket,
    setFeedbackTicket,
    refreshCustomerState,
  } = useAuth();

  // Guest single-ticket scoped session fallback when NOT signed in as a full CUSTOMER
  const isFullCustomer = Boolean(token && user && user.role === "CUSTOMER");
  const storedGuest =
    !isFullCustomer
      ? id && id !== "active"
        ? getGuestTicket(id)
        : getLatestGuestTicket()
      : null;

  const [guestTicket, setGuestTicket] = useState<TicketInfo | null>(
    storedGuest?.ticket ?? null
  );
  const [guestQr, setGuestQr] = useState<QRPass | null>(storedGuest?.qr_pass ?? null);
  const [guestToken, setGuestToken] = useState<string | null>(storedGuest?.ticket_token ?? null);
  const [guestLoading, setGuestLoading] = useState(Boolean(storedGuest));
  const [guestError, setGuestError] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Sync guest ticket & scoped token whenever the URL :id param changes
  useEffect(() => {
    if (isFullCustomer) return;
    const latest =
      id && id !== "active" ? getGuestTicket(id) : getLatestGuestTicket();
    setGuestTicket(latest?.ticket ?? null);
    setGuestQr(latest?.qr_pass ?? null);
    setGuestToken(latest?.ticket_token ?? null);
    setGuestLoading(Boolean(latest));
    setGuestError(null);
  }, [id, isFullCustomer]);

  const fetchGuestTicket = useCallback(async () => {
    if (!storedGuest || isFullCustomer) return;
    try {
      const res = await api.getTicketByToken(
        storedGuest.ticket.ticket_id,
        storedGuest.ticket_token
      );
      setGuestTicket(res.ticket);
      setGuestQr(res.qr_pass ?? storedGuest.qr_pass);
      updateGuestTicketState(res.ticket.ticket_id, res.ticket, res.qr_pass);
      setGuestError(null);
    } catch (err) {
      setGuestError(
        err instanceof ApiError
          ? err.message
          : "Unable to refresh your walk-in ticket. Check your connection."
      );
    } finally {
      setGuestLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedGuest?.ticket.ticket_id, storedGuest?.ticket_token, isFullCustomer]);

  useEffect(() => {
    if (!isFullCustomer && storedGuest) {
      void fetchGuestTicket();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFullCustomer, storedGuest?.ticket.ticket_id]);

  const handleGuestEvent = useCallback(
    (evt: QueueEventEnvelope) => {
      if (!guestTicket) return;
      if (evt.event === "ticket_called" && evt.data.ticket_id === guestTicket.ticket_id) {
        if (chimesEnabled) playTurnChime("called");
      } else if (
        evt.event === "turn_approaching" &&
        evt.data.ticket_id === guestTicket.ticket_id
      ) {
        if (chimesEnabled) playTurnChime("approaching");
      }
      void fetchGuestTicket();
    },
    [guestTicket, chimesEnabled, fetchGuestTicket]
  );

  const { status: guestWsStatus } = useQueueStream(
    !isFullCustomer ? guestTicket?.queue_id ?? null : null,
    handleGuestEvent,
    { onRefresh: () => void fetchGuestTicket() }
  );

  const handleGuestLeave = async () => {
    if (!guestTicket || !guestToken) return;
    setLeaveBusy(true);
    try {
      await api.leaveTicketByToken(guestTicket.ticket_id, guestToken);
      removeGuestTicket(guestTicket.ticket_id);
      setConfirmLeave(false);
      await fetchGuestTicket();
    } catch (err) {
      setGuestError(err instanceof ApiError ? err.message : "Could not cancel ticket.");
    } finally {
      setLeaveBusy(false);
    }
  };

  return (
    <CustomerLayout>
      {authLoading ? (
        <div style={{ maxWidth: 820, margin: "0 auto", display: "grid", gap: 16 }}>
          <Skeleton height={260} />
          <Skeleton height={120} />
        </div>
      ) : isFullCustomer && token ? (
        <div style={{ display: "grid", gap: 16 }}>
          <PushAlertBanner />
          <LiveTicketPanel
            token={token}
            tickets={tickets}
            appointments={appointments}
            selectedTicketId={id}
            wsStatus={wsStatus}
            chimesEnabled={chimesEnabled}
            onToggleChimes={setChimesEnabled}
            feedbackTicket={feedbackTicket}
            onDismissFeedback={() => setFeedbackTicket(null)}
            onOpenFeedback={(tk) => setFeedbackTicket(tk)}
            onRefresh={() => refreshCustomerState()}
          />
        </div>
      ) : guestTicket && guestToken ? (
        <div style={{ display: "grid", gap: 16, maxWidth: 820, margin: "0 auto" }}>
          <PushAlertBanner />
          {guestError && (
            <ErrorState
              title="Ticket refresh failed"
              message={guestError}
              onRetry={() => void fetchGuestTicket()}
            />
          )}

          {guestLoading ? (
            <Skeleton height={280} />
          ) : (
            <section className="boarding-pass print-ticket-card" aria-label="Walk-in digital boarding pass">
              <div className="boarding-pass-grid">
                <div className="boarding-pass-main">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <ConnectionBadge status={guestWsStatus} />
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Badge variant="amber">Walk-In Guest</Badge>
                      {guestTicket.is_priority_pass && (
                        <Badge variant="purple">
                          <Zap size={12} /> Priority Pass
                        </Badge>
                      )}
                      <Badge
                        variant={
                          guestTicket.status === "CALLED"
                            ? "green"
                            : guestTicket.status === "WAITING"
                              ? "amber"
                              : "neutral"
                        }
                      >
                        {guestTicket.status}
                      </Badge>
                    </div>
                  </div>

                  <div>
                    <div className="kpi-label">Active Walk-In Ticket</div>
                    <div className="ticket-token-hero mono">{guestTicket.ticket_id}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, marginTop: 6 }}>
                      {guestTicket.business_name}
                    </div>
                    <div style={{ fontSize: 14, color: "var(--text-muted)" }}>
                      {guestTicket.service_type}
                    </div>
                  </div>

                  {guestTicket.status === "CALLED" && (
                    <div className="alert alert-success">
                      <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700 }}>
                        <BellRing size={18} /> Proceed to{" "}
                        {guestTicket.counter_label ?? `Counter #${guestTicket.counter_id ?? 1}`}
                      </span>
                    </div>
                  )}

                  {guestTicket.status === "WAITING" && guestTicket.position_in_line <= 2 && (
                    <div className="alert alert-warn">
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <BellRing size={18} /> Your turn is approaching! Head near the counter.
                      </span>
                    </div>
                  )}

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div style={{ padding: 14, borderRadius: "var(--radius-md)", background: "var(--surface-alt)", border: "1px solid var(--border)" }}>
                      <div className="kpi-label">Estimated Wait</div>
                      <div className="kpi-value" style={{ fontSize: 30 }}>
                        {guestTicket.status === "WAITING" ? `${guestTicket.est_wait_mins}m` : "Now"}
                      </div>
                    </div>
                    <div style={{ padding: 14, borderRadius: "var(--radius-md)", background: "var(--surface-alt)", border: "1px solid var(--border)" }}>
                      <div className="kpi-label">People Ahead</div>
                      <div className="kpi-value" style={{ fontSize: 30 }}>
                        {guestTicket.status === "WAITING"
                          ? Math.max(0, guestTicket.position_in_line - 1)
                          : 0}
                      </div>
                    </div>
                  </div>

                  <div className="no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Button
                      variant={chimesEnabled ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setChimesEnabled(!chimesEnabled)}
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
                    <Button variant="secondary" size="sm" onClick={() => window.print()}>
                      <Printer size={15} /> Print
                    </Button>
                    {guestTicket.status === "WAITING" && (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setConfirmLeave(true)}
                      >
                        <LogOut size={15} /> Leave Queue
                      </Button>
                    )}
                  </div>
                </div>

                <div className="boarding-pass-qr">
                  <div style={{ fontWeight: 800, fontSize: 14 }}>Single-Use Check-In QR</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", maxWidth: 240 }}>
                    Show at the counter scanner upon arrival
                  </div>
                  {guestQr ? (
                    <>
                      <div
                        className="qr-frame"
                        style={{ opacity: guestQr.is_used ? 0.45 : 1 }}
                      >
                        <QRCodeSVG value={guestQr.qr_token} size={172} level="M" />
                      </div>
                      {guestTicket.arrived_verified || guestQr.is_used ? (
                        <Badge variant="green">
                          <CheckCircle2 size={13} /> Arrival Verified
                        </Badge>
                      ) : (
                        <Badge variant="blue">Unused Single-Use Pass</Badge>
                      )}
                      <Button
                        className="no-print"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          void navigator.clipboard.writeText(guestQr.qr_token).catch(() => {});
                          setCopied(true);
                          window.setTimeout(() => setCopied(false), 1800);
                        }}
                      >
                        <Copy size={14} /> {copied ? "Copied!" : "Copy QR Token"}
                      </Button>
                    </>
                  ) : (
                    <div style={{ fontSize: 13, color: "var(--text-muted)" }}>No QR pass attached.</div>
                  )}
                </div>
              </div>
            </section>
          )}

          <div className="no-print alert alert-warn">
            <span>Want to save visits, streaks, and earn loyalty rewards?</span>
            <Link to="/login">
              <Button variant="primary" size="sm">
                <LogIn size={14} /> Sign In / Register
              </Button>
            </Link>
          </div>

          <Modal
            open={confirmLeave}
            title="Leave this queue?"
            onClose={() => setConfirmLeave(false)}
            maxWidth={420}
          >
            <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--text-secondary)" }}>
              Cancel walk-in ticket <strong className="mono">{guestTicket.ticket_id}</strong> at{" "}
              <strong>{guestTicket.business_name}</strong>?
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button variant="secondary" onClick={() => setConfirmLeave(false)}>
                Stay in Queue
              </Button>
              <Button variant="danger" disabled={leaveBusy} onClick={() => void handleGuestLeave()}>
                {leaveBusy ? "Leaving…" : "Yes, Leave Queue"}
              </Button>
            </div>
          </Modal>
        </div>
      ) : (
        <div style={{ maxWidth: 520, margin: "24px auto" }}>
          <Card elevated padding="lg">
            <EmptyState
              icon={<Ticket size={28} />}
              title="No active ticket on this device"
              description="Scan a store's walk-in QR poster or sign in to view your digital boarding pass, live wait time, and check-in QR."
              action={
                <Link to="/login" state={{ from: `/ticket/${id ?? "active"}` }}>
                  <Button variant="primary" size="lg">
                    <LogIn size={16} /> Sign In / Sign Up
                  </Button>
                </Link>
              }
            />
          </Card>
        </div>
      )}
    </CustomerLayout>
  );
}
