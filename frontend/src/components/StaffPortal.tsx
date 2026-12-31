import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Html5Qrcode } from "html5-qrcode";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertTriangle,
  BellRing,
  Camera,
  CheckCircle2,
  Copy,
  Megaphone,
  PauseCircle,
  PlayCircle,
  QrCode,
  SkipForward,
  UserCheck,
  Zap,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { translateApiError } from "../i18n/errorCodes";
import type { CounterStatus, StaffWorkspace } from "../types";
import { playCheckInTone, playTurnChime } from "../utils/audioChime";
import { buildStoreJoinUrl, QueueQRPosterModal } from "./QueueQRPosterModal";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from "./ui";

interface StaffPortalProps {
  token: string;
  businessId?: string;
}

type QrOutcomeKind = "valid" | "replay" | "expired" | "wrong_store" | "invalid";

interface QrFeedback {
  kind: QrOutcomeKind;
  headline: string;
  detail: string;
}

export function StaffPortal({ token, businessId }: StaffPortalProps) {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useState<StaffWorkspace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recallNotice, setRecallNotice] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState("");
  const [qrResult, setQrResult] = useState<QrFeedback | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [posterQueue, setPosterQueue] = useState<StaffWorkspace["queues"][number] | null>(null);
  const [copiedQueueId, setCopiedQueueId] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const loadWorkspace = async () => {
    try {
      const ws = await api.staffWorkspace(token, businessId);
      setWorkspace(ws);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to load counter workspace. Check your connection and retry."
      );
    }
  };

  useEffect(() => {
    void loadWorkspace();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadWorkspace();
      }
    }, 5000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadWorkspace();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, businessId]);

  useEffect(() => {
    return () => {
      if (scannerRef.current?.isScanning) {
        void scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const verifyQrString = async (qrToken: string) => {
    if (!qrToken.trim()) return;
    setBusy(true);
    setQrResult(null);
    try {
      const res = await api.verifyQR(token, qrToken.trim());
      playCheckInTone("valid");
      setQrResult({
        kind: "valid",
        headline: t("staff.qrValid"),
        detail: `${res.customer_name} (${res.ticket_id ?? res.appointment_id}) · +${res.points_awarded} ${t("rewards.pts")} · ${t("rewards.streak")}: ${res.on_time_streak}`,
      });
      setManualToken("");
      await loadWorkspace();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "QR_REPLAY_DETECTED") {
          playCheckInTone("replay");
          setQrResult({
            kind: "replay",
            headline: t("staff.qrReplay"),
            detail: translateApiError(t, err),
          });
        } else if (err.code === "QR_EXPIRED") {
          playCheckInTone("expired");
          setQrResult({
            kind: "expired",
            headline: t("staff.qrExpired"),
            detail: translateApiError(t, err),
          });
        } else if (err.status === 403 || err.code === "FORBIDDEN") {
          playCheckInTone("wrong_store");
          setQrResult({
            kind: "wrong_store",
            headline: t("staff.qrWrongStore"),
            detail: translateApiError(t, err),
          });
        } else {
          playCheckInTone("invalid");
          setQrResult({
            kind: "invalid",
            headline: `${err.code}`,
            detail: translateApiError(t, err),
          });
        }
      } else {
        playCheckInTone("invalid");
        setQrResult({
          kind: "invalid",
          headline: t("errors.NETWORK_ERROR"),
          detail: t("errors.NETWORK_ERROR"),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const toggleCameraScanner = async () => {
    if (cameraActive) {
      if (scannerRef.current?.isScanning) {
        await scannerRef.current.stop().catch(() => {});
      }
      setCameraActive(false);
      return;
    }

    setError(null);
    try {
      const html5Qr = new Html5Qrcode("nexq-qr-reader");
      scannerRef.current = html5Qr;
      await html5Qr.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void verifyQrString(decodedText);
          void html5Qr.stop().catch(() => {});
          setCameraActive(false);
        },
        () => {}
      );
      setCameraActive(true);
    } catch {
      setError("Camera access is unavailable. Use the manual QR check-in box below.");
      setCameraActive(false);
    }
  };

  const handleCounterStatus = async (counterId: number, status: CounterStatus) => {
    setBusy(true);
    setError(null);
    try {
      await api.updateCounterStatus(token, counterId, status);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update counter status.");
    } finally {
      setBusy(false);
    }
  };

  const handleCounterAction = async (
    counterId: number,
    action: "call-next" | "complete" | "no-show"
  ) => {
    setBusy(true);
    setError(null);
    setRecallNotice(null);
    try {
      if (action === "call-next") {
        await api.callNext(token, counterId);
        playTurnChime("called");
      } else if (action === "complete") {
        await api.completeTicket(token, counterId);
      } else {
        await api.markNoShow(token, counterId);
      }
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Counter operation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRecall = (counterLabel: string, ticketId: string, customerName: string | null) => {
    playTurnChime("called");
    setRecallNotice(
      `Recalled ${ticketId}${customerName ? ` (${customerName})` : ""} to ${counterLabel}.`
    );
  };

  const handleGatekeeper = async (queueId: string, isPaused: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api.toggleGatekeeper(token, queueId, isPaused);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gatekeeper update failed.");
    } finally {
      setBusy(false);
    }
  };

  if (!workspace && !error) {
    return (
      <div style={{ display: "grid", gap: 16 }}>
        <Skeleton height={80} />
        <div className="grid-equal-2">
          <Skeleton height={280} />
          <Skeleton height={280} />
        </div>
      </div>
    );
  }

  if (!workspace && error) {
    return (
      <ErrorState
        title="Counter portal unavailable"
        message={error}
        onRetry={() => void loadWorkspace()}
      />
    );
  }

  if (!workspace) return null;

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {/* Focused Queue Header + Pause / Resume Queue */}
      <Card elevated>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <Badge variant="blue">{workspace.business.category}</Badge>
            <h2 style={{ margin: "6px 0 0", fontSize: 22 }}>{workspace.business.name}</h2>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {workspace.queues.map((q) => (
              <Button
                key={q.queue_id}
                size="lg"
                variant={q.is_gatekeeper_paused ? "success" : "amber"}
                disabled={busy}
                onClick={() => void handleGatekeeper(q.queue_id, !q.is_gatekeeper_paused)}
              >
                {q.is_gatekeeper_paused ? <PlayCircle size={18} /> : <PauseCircle size={18} />}
                {q.is_gatekeeper_paused ? "Resume Queue" : "Pause Queue"} (#{q.queue_number})
              </Button>
            ))}
          </div>
        </div>
      </Card>

      {error && (
        <ErrorState
          title="Counter action failed"
          message={error}
          onRetry={() => void loadWorkspace()}
        />
      )}

      {recallNotice && (
        <div className="alert alert-success">
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <BellRing size={18} /> {recallNotice}
          </span>
          <Button variant="secondary" size="sm" onClick={() => setRecallNotice(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {/* High-Contrast Oversized Counter Controls */}
      <div className="grid-equal-2">
        {workspace.counters.map((c) => {
          const hasTicket = Boolean(c.current_ticket_id);
          return (
            <Card key={c.counter_id} elevated style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 18 }}>{c.label}</strong>
                <div style={{ display: "flex", gap: 6 }}>
                  {(["ACTIVE", "IDLE", "CLOSED"] as const).map((st) => (
                    <Button
                      key={st}
                      size="sm"
                      variant={c.status === st ? "primary" : "secondary"}
                      disabled={busy || c.status === st}
                      onClick={() => void handleCounterStatus(c.counter_id, st)}
                    >
                      {st}
                    </Button>
                  ))}
                </div>
              </div>

              <div
                style={{
                  padding: 18,
                  borderRadius: "var(--radius-md)",
                  background: "var(--surface-alt)",
                  border: "1px solid var(--border)",
                  minHeight: 108,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                }}
              >
                {c.current_ticket_id ? (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="staff-hero-token mono">{c.current_ticket_id}</span>
                      {c.current_arrived_verified ? (
                        <Badge variant="green">QR Verified</Badge>
                      ) : (
                        <Badge variant="amber">Awaiting QR</Badge>
                      )}
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 600, marginTop: 6 }}>
                      {c.current_customer_name}
                      {c.current_is_priority_pass && " · Priority Pass"}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 15, color: "var(--text-muted)", fontWeight: 600 }}>
                    Ready for next customer
                  </div>
                )}
              </div>

              <div className="staff-actions-grid">
                <Button
                  size="xl"
                  variant="primary"
                  disabled={busy || c.status === "CLOSED" || hasTicket}
                  onClick={() => void handleCounterAction(c.counter_id, "call-next")}
                >
                  <Megaphone size={20} /> {t("staff.callNext")}
                </Button>
                <Button
                  size="xl"
                  variant="secondary"
                  disabled={busy || !hasTicket}
                  onClick={() =>
                    c.current_ticket_id &&
                    handleRecall(c.label, c.current_ticket_id, c.current_customer_name)
                  }
                >
                  <BellRing size={20} /> Recall
                </Button>
                <Button
                  size="xl"
                  variant="success"
                  disabled={busy || !hasTicket}
                  onClick={() => void handleCounterAction(c.counter_id, "complete")}
                >
                  <UserCheck size={20} /> Complete
                </Button>
                <Button
                  size="xl"
                  variant="danger"
                  disabled={busy || !hasTicket}
                  onClick={() => void handleCounterAction(c.counter_id, "no-show")}
                >
                  <SkipForward size={20} /> Skip / No-Show
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Live Waiting Feed + Compact Manual QR Check-In */}
      <div className="grid-2">
        <Card>
          <h4 style={{ margin: "0 0 12px", fontSize: 16 }}>
            {t("staff.waitingBoard")} ({workspace.waiting_tickets.length})
          </h4>
          {workspace.waiting_tickets.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 size={24} />}
              title="Queue is clear"
              description="No customers are currently waiting for a counter."
            />
          ) : (
            <div style={{ display: "grid", gap: 8, maxHeight: 340, overflowY: "auto" }}>
              {workspace.waiting_tickets.map((tk) => (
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
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <span className="mono" style={{ fontWeight: 800, marginRight: 8 }}>
                      #{tk.position_in_line} {tk.ticket_id}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{tk.customer_name}</span>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {tk.service_type}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {tk.is_priority_pass && (
                      <Badge variant="purple">
                        <Zap size={11} /> Priority
                      </Badge>
                    )}
                    {tk.arrived_verified && <Badge variant="green">QR OK</Badge>}
                    <Badge variant="neutral">~{tk.est_wait_mins}m</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h4 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 16 }}>
              <QrCode size={18} color="var(--primary)" /> QR Check-In
            </h4>
            <Button variant="secondary" size="sm" onClick={() => void toggleCameraScanner()}>
              <Camera size={15} /> {cameraActive ? "Stop Camera" : "Scan"}
            </Button>
          </div>

          <div
            id="nexq-qr-reader"
            style={{
              width: "100%",
              minHeight: cameraActive ? 220 : 0,
              borderRadius: "var(--radius-sm)",
              overflow: "hidden",
            }}
          />

          <input
            className="input mono"
            style={{ fontSize: 12 }}
            placeholder="Paste token (NEXQ.NQ-1-101…)"
            value={manualToken}
            onChange={(e) => setManualToken(e.target.value)}
            aria-label="Manual QR token"
          />

          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={busy || !manualToken.trim()}
            onClick={() => void verifyQrString(manualToken)}
          >
            Verify Arrival
          </Button>

          {qrResult && (
            <div
              role="status"
              aria-live="assertive"
              className={`alert ${
                qrResult.kind === "valid"
                  ? "alert-success"
                  : qrResult.kind === "expired"
                    ? "alert-warn"
                    : "alert-error"
              }`}
              style={{ padding: 14 }}
            >
              <span style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                {qrResult.kind === "valid" ? (
                  <CheckCircle2 size={22} style={{ flexShrink: 0 }} />
                ) : (
                  <AlertTriangle size={22} style={{ flexShrink: 0 }} />
                )}
                <span>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>{qrResult.headline}</div>
                  <div style={{ fontSize: 12, fontWeight: 500, marginTop: 2 }}>{qrResult.detail}</div>
                </span>
              </span>
            </div>
          )}
        </Card>
      </div>

      {/* Per-Queue Walk-In Join QR Posters */}
      <Card style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <h4 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8, fontSize: 16 }}>
            <QrCode size={18} color="var(--primary)" /> {t("qrJoin.posterTitle")}s
          </h4>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Walk-in customers scan with any phone camera to join via /join/{workspace.business.business_id.slice(0, 8)}…
          </span>
        </div>

        <div className="grid-3">
          {workspace.queues.map((q) => {
            const joinUrl = buildStoreJoinUrl(workspace.business.business_id, q.queue_id);
            return (
              <div
                key={q.queue_id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-md)",
                  padding: 12,
                  background: "var(--surface-alt)",
                  display: "flex",
                  gap: 12,
                  alignItems: "center",
                }}
              >
                <div style={{ background: "#fff", padding: 6, borderRadius: 8, border: "1px solid var(--border)", flexShrink: 0 }}>
                  <QRCodeSVG value={joinUrl} size={70} level="M" />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    #{q.queue_number} · {q.service_type}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
                    {q.waiting_count} waiting
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <Button variant="primary" size="sm" onClick={() => setPosterQueue(q)}>
                      <QrCode size={13} /> Poster / PNG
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
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {posterQueue && (
        <QueueQRPosterModal
          queueId={posterQueue.queue_id}
          queueNumber={posterQueue.queue_number}
          serviceType={posterQueue.service_type}
          businessId={workspace.business.business_id}
          businessName={workspace.business.name}
          businessCategory={workspace.business.category}
          onClose={() => setPosterQueue(null)}
        />
      )}
    </div>
  );
}
