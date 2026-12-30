import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  PauseCircle,
  Printer,
  QrCode,
  Users,
  Zap,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import {
  Badge,
  Button,
  Card,
  ColdStartBanner,
  CrowdPill,
  EmptyState,
  ErrorState,
  LanguageSwitcher,
  Skeleton,
  ThemeToggle,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import type { BusinessSummary, GuestJoinResponse, QueueInfo, UiLanguage } from "../types";
import { saveGuestTicket } from "../utils/guestTickets";

export function JoinStubPage() {
  const { storeId } = useParams<{ storeId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const { token, user, registerJoinedTicket, switchLanguage } = useAuth();

  const [business, setBusiness] = useState<BusinessSummary | null>(null);
  const [queues, setQueues] = useState<QueueInfo[]>([]);
  const [selectedQueueId, setSelectedQueueId] = useState<string>("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [priorityPass, setPriorityPass] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [issuedGuest, setIssuedGuest] = useState<GuestJoinResponse | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const preferredQueueParam = searchParams.get("queue");
  const preferredServiceParam = searchParams.get("service");

  const loadStore = async () => {
    if (!storeId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getBusinessDetail(storeId);
      setBusiness(res.business);
      setQueues(res.queues);

      let initial =
        res.queues.find((q) => q.queue_id === preferredQueueParam) ??
        (preferredServiceParam
          ? res.queues.find((q) =>
              q.service_type.toLowerCase().includes(preferredServiceParam.toLowerCase())
            )
          : undefined) ??
        res.queues.find((q) => !q.is_gatekeeper_paused) ??
        res.queues[0];

      if (initial) setSelectedQueueId(initial.queue_id);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Couldn't load this store's walk-in queue. Check the QR link and retry."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  const selectedQueue = queues.find((q) => q.queue_id === selectedQueueId) ?? null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedQueueId) return;

    setSubmitError(null);
    setSubmitBusy(true);
    try {
      // Signed-in CUSTOMER joins normally so points & streak credit directly to their account
      if (token && user?.role === "CUSTOMER") {
        const res = await api.joinQueue(token, selectedQueueId, priorityPass);
        registerJoinedTicket(res.ticket, res.qr_pass);
        navigate(`/ticket/${res.ticket.ticket_id}`);
        return;
      }

      if (!name.trim() && !phone.trim()) {
        setSubmitError("Enter your name or phone number to take a ticket.");
        return;
      }

      const lang = ((i18n.language as UiLanguage) || "EN");
      const res = await api.guestJoinQueue(selectedQueueId, {
        name: name.trim() || undefined,
        phone: phone.trim() || undefined,
        is_priority_pass: priorityPass,
        language: lang,
      });

      saveGuestTicket({
        ticket_token: res.ticket_token,
        ticket: res.ticket,
        qr_pass: res.qr_pass,
        saved_at: new Date().toISOString(),
      });
      setIssuedGuest(res);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError
          ? err.message
          : "Couldn't join this queue right now. Please try again."
      );
    } finally {
      setSubmitBusy(false);
    }
  };

  const trackUrl = issuedGuest
    ? `${window.location.origin}/ticket/${issuedGuest.ticket.ticket_id}`
    : "";

  return (
    <div className="app-shell">
      <header className="customer-topbar no-print">
        <Link to="/" className="brand-link">
          <div className="brand-badge">NQ</div>
          <div>
            <div className="brand-title">NexQ Walk-In</div>
            <div className="brand-sub">Scan · Enter Name · Track Live</div>
          </div>
        </Link>
        <div className="topbar-right">
          <div className="desktop-only">
            <LanguageSwitcher onChange={(lang) => void switchLanguage(lang)} />
          </div>
          <ThemeToggle />
        </div>
      </header>
      <ColdStartBanner />

      <main className="main-content" style={{ maxWidth: 580, paddingBottom: 36 }}>
        {loading && (
          <div style={{ display: "grid", gap: 14 }}>
            <Skeleton height={110} />
            <Skeleton height={300} />
          </div>
        )}

        {!loading && error && (
          <ErrorState
            title="Walk-in queue unavailable"
            message={error}
            onRetry={() => void loadStore()}
          />
        )}

        {!loading && !error && !business && (
          <Card>
            <EmptyState
              icon={<QrCode size={28} />}
              title="Store not found"
              description="The scanned QR link doesn't match an active NexQ venue."
              action={
                <Link to="/">
                  <Button variant="primary">Explore Nearby Venues</Button>
                </Link>
              }
            />
          </Card>
        )}

        {/* Post-Join Printable Ticket & Save-Link Prompt */}
        {!loading && !error && business && issuedGuest && (
          <Card elevated padding="lg" className="print-ticket-card" style={{ display: "grid", gap: 18, textAlign: "center" }}>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <Badge variant="green">
                <CheckCircle2 size={14} /> Ticket Issued — You&apos;re in Line!
              </Badge>
            </div>

            <div>
              <div className="kpi-label">{business.name}</div>
              <div className="ticket-token-hero mono" style={{ marginTop: 4 }}>
                {issuedGuest.ticket.ticket_id}
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, marginTop: 6 }}>
                {issuedGuest.ticket.service_type}
              </div>
              <div style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 4 }}>
                Position <strong>#{issuedGuest.ticket.position_in_line}</strong> · Est. wait{" "}
                <strong>~{issuedGuest.ticket.est_wait_mins} min</strong>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "center" }}>
              <div className="qr-frame">
                <QRCodeSVG value={issuedGuest.qr_pass.qr_token} size={184} level="M" />
              </div>
            </div>

            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Show this single-use QR pass at the counter scanner when called. Bookmark or copy the link below to return anytime on this device.
            </div>

            <div className="no-print" style={{ display: "grid", gap: 10 }}>
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={() => navigate(`/ticket/${issuedGuest.ticket.ticket_id}`)}
              >
                Track Live Queue <ArrowRight size={18} />
              </Button>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <Button
                  variant="secondary"
                  onClick={() => {
                    void navigator.clipboard.writeText(trackUrl).catch(() => {});
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 1800);
                  }}
                >
                  <Copy size={15} /> {copiedLink ? "Link Saved!" : "Copy Link"}
                </Button>
                <Button variant="secondary" onClick={() => window.print()}>
                  <Printer size={15} /> Print Ticket
                </Button>
              </div>
              <Link
                to="/login"
                style={{ fontSize: 13, color: "var(--primary-text)", fontWeight: 600, marginTop: 4 }}
              >
                Sign in later to earn loyalty points &amp; streak rewards →
              </Link>
            </div>
          </Card>
        )}

        {/* Frictionless Walk-In Join Form */}
        {!loading && !error && business && !issuedGuest && (
          <div style={{ display: "grid", gap: 16 }}>
            <Card elevated>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
                <Badge variant="blue">{business.category}</Badge>
                <CrowdPill pin={selectedQueue?.crowd_pin ?? business.crowd_pin ?? "GREEN"} />
              </div>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>{business.name}</h1>
              <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <MapPin size={14} /> {business.address} · {business.operating_hours}
              </div>
            </Card>

            <Card elevated padding="lg">
              <div style={{ marginBottom: 16 }}>
                <h2 style={{ margin: "0 0 4px", fontSize: 18 }}>Join Walk-In Queue</h2>
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
                  No account required — just enter your name or phone and pick a service.
                </p>
              </div>

              {submitError && (
                <div style={{ marginBottom: 14 }}>
                  <ErrorState
                    title="Couldn't join queue"
                    message={submitError}
                    onRetry={() => setSubmitError(null)}
                  />
                </div>
              )}

              <form onSubmit={handleSubmit} style={{ display: "grid", gap: 14 }}>
                {/* Service / Queue Picker */}
                <div>
                  <label className="field-label">Choose Service</label>
                  <div style={{ display: "grid", gap: 8 }}>
                    {queues.map((q) => {
                      const active = selectedQueueId === q.queue_id;
                      return (
                        <button
                          key={q.queue_id}
                          type="button"
                          onClick={() => setSelectedQueueId(q.queue_id)}
                          style={{
                            textAlign: "left",
                            padding: "12px 14px",
                            borderRadius: "var(--radius-sm)",
                            border: active
                              ? "2px solid var(--primary)"
                              : "1px solid var(--border)",
                            background: active ? "var(--primary-soft)" : "var(--surface-alt)",
                            cursor: "pointer",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 10,
                            minHeight: 58,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 14 }}>
                              #{q.queue_number} · {q.service_type}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", gap: 10, marginTop: 2 }}>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                <Users size={12} /> {q.waiting_count} waiting
                              </span>
                              <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                                <Clock size={12} /> ~{q.est_wait_mins} min
                              </span>
                            </div>
                          </div>
                          {q.is_gatekeeper_paused ? (
                            <Badge variant="red">
                              <PauseCircle size={12} /> Paused
                            </Badge>
                          ) : (
                            <CrowdPill pin={q.crowd_pin} compact />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Only ask Name / Phone for guests (signed-in customers join directly!) */}
                {(!token || user?.role !== "CUSTOMER") && (
                  <div style={{ display: "grid", gap: 12 }}>
                    <div>
                      <label className="field-label">Your Name (optional if phone entered)</label>
                      <input
                        className="input"
                        placeholder="e.g. Aarav"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="field-label">Phone Number (optional if name entered)</label>
                      <input
                        className="input"
                        type="tel"
                        placeholder="+91 98000 01122"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "10px 12px",
                    minHeight: 48,
                    borderRadius: "var(--radius-sm)",
                    background: priorityPass ? "var(--purple-soft)" : "var(--surface-alt)",
                    border: priorityPass
                      ? "1px solid var(--purple-border)"
                      : "1px solid var(--border)",
                    fontSize: 13,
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
                  <Zap size={15} color="var(--purple)" /> Priority Pass (Fast-Track)
                </label>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={
                    submitBusy || !selectedQueue || selectedQueue.is_gatekeeper_paused
                  }
                >
                  {submitBusy
                    ? "Issuing Ticket…"
                    : selectedQueue?.is_gatekeeper_paused
                      ? "Queue Temporarily Paused"
                      : "Get My Queue Ticket"}
                </Button>
              </form>

              <div
                style={{
                  marginTop: 16,
                  paddingTop: 14,
                  borderTop: "1px solid var(--border)",
                  textAlign: "center",
                  fontSize: 13,
                  color: "var(--text-muted)",
                }}
              >
                {user?.role === "CUSTOMER" ? (
                  <span>
                    Signed in as <strong>{user.name}</strong> — points &amp; streak will be tracked automatically.
                  </span>
                ) : (
                  <Link
                    to="/login"
                    state={{ from: `/join/${storeId ?? ""}` }}
                    style={{ color: "var(--primary-text)", fontWeight: 600 }}
                  >
                    Have an account? Sign in to earn loyalty points →
                  </Link>
                )}
              </div>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
