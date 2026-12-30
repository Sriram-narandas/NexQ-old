import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { QRCodeSVG } from "qrcode.react";
import { Clock, Users, Volume2, VolumeX, Zap } from "lucide-react";
import { api, ApiError } from "../api/client";
import {
  Badge,
  Button,
  ColdStartBanner,
  ConnectionBadge,
  CrowdPill,
  EmptyState,
  ErrorState,
  Skeleton,
  ThemeToggle,
} from "../components/ui";
import { useMultiQueueStream } from "../hooks/useMultiQueueStream";
import type { QueueEventEnvelope, StoreTvBoard } from "../types";
import { playTurnChime, unlockAudio } from "../utils/audioChime";

export function TvDisplayStubPage() {
  const { storeId } = useParams<{ storeId: string }>();
  const { t } = useTranslation();
  const [board, setBoard] = useState<StoreTvBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
  );
  const lastServingKeyRef = useRef<string | null>(null);

  const loadBoard = useCallback(async () => {
    if (!storeId) return;
    try {
      const next = await api.getBusinessBoard(storeId);
      setBoard(next);
      setError(null);

      // Detect active token advancement and chime if user enabled sound
      const servingKey = next.now_serving.map((s) => s.ticket_id).join("|");
      if (
        lastServingKeyRef.current !== null &&
        servingKey &&
        servingKey !== lastServingKeyRef.current &&
        soundEnabled
      ) {
        playTurnChime("called");
      }
      lastServingKeyRef.current = servingKey;
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to load lobby display board. Retrying…"
      );
    } finally {
      setLoading(false);
    }
  }, [storeId, soundEnabled]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  useEffect(() => {
    const tick = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
      );
    }, 1000);
    return () => window.clearInterval(tick);
  }, []);

  // Gentle safety sync every 15s even alongside live WS
  useEffect(() => {
    const sync = window.setInterval(() => void loadBoard(), 15000);
    return () => window.clearInterval(sync);
  }, [loadBoard]);

  const allQueueIds = useMemo(
    () => board?.queues.map((q) => q.queue_id) ?? [],
    [board?.queues]
  );

  const handleWsEvent = useCallback(
    (evt: QueueEventEnvelope) => {
      if (evt.event === "ticket_called" && soundEnabled) {
        playTurnChime("called");
      }
      void loadBoard();
    },
    [soundEnabled, loadBoard]
  );

  const { status: wsStatus, mode: streamMode, liveCount } = useMultiQueueStream(
    allQueueIds,
    handleWsEvent,
    { onRefresh: () => void loadBoard(), pollIntervalMs: 6000 }
  );

  const handleToggleSound = async () => {
    if (!soundEnabled) {
      const ok = await unlockAudio();
      if (ok) {
        setSoundEnabled(true);
        playTurnChime("approaching");
      } else {
        setSoundEnabled(true);
      }
    } else {
      setSoundEnabled(false);
    }
  };

  const joinUrl = `${window.location.origin}/join/${storeId ?? ""}`;
  const primaryServing = board?.now_serving[0] ?? null;
  const secondaryServing = board?.now_serving.slice(1, 4) ?? [];
  const nextUp = board?.next_in_line.slice(0, 5) ?? [];
  const totalWaiting = board?.queues.reduce((sum, q) => sum + q.waiting_count, 0) ?? 0;
  const estWait = board?.queues[0]?.est_wait_mins ?? 0;
  const crowdPin = board?.queues[0]?.crowd_pin ?? "GREEN";

  return (
    <div className="tv-board-shell">
      <ColdStartBanner />

      {/* Header */}
      <header className="tv-board-header">
        <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
          <Link to="/" className="brand-badge" style={{ width: 48, height: 48, fontSize: 18 }}>
            NQ
          </Link>
          <div style={{ minWidth: 0 }}>
            <div className="tv-store-title">
              {board?.business.name ?? "Loading Lobby Board…"}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
              {board && <Badge variant="blue">{board.business.category}</Badge>}
              {board && <CrowdPill pin={crowdPin} compact />}
              <ConnectionBadge status={wsStatus} />
              {allQueueIds.length > 1 && liveCount > 0 && (
                <Badge variant="neutral">
                  {liveCount}/{allQueueIds.length} queues live
                </Badge>
              )}
              {streamMode === "polling" && (
                <Badge variant="amber">Polling Fallback</Badge>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
          <Button
            variant={soundEnabled ? "success" : "primary"}
            size="sm"
            onClick={() => void handleToggleSound()}
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            {soundEnabled ? t("tv.soundOn") : t("tv.enableSound")}
          </Button>
          <ThemeToggle />
          <div className="tv-clock mono">{clockText}</div>
        </div>
      </header>

      {/* Main Content */}
      {loading && (
        <div className="tv-board-grid" style={{ padding: 24 }}>
          <Skeleton height="100%" radius={20} />
          <Skeleton height="100%" radius={20} />
        </div>
      )}

      {!loading && error && !board && (
        <div style={{ padding: 32, maxWidth: 600, margin: "0 auto" }}>
          <ErrorState
            title="Lobby TV board unavailable"
            message={error}
            onRetry={() => void loadBoard()}
          />
        </div>
      )}

      {!loading && board && (
        <main className="tv-board-grid">
          {/* Left: Oversized NOW SERVING */}
          <section className="tv-panel tv-serving-panel">
            <div className="tv-section-label">{t("tv.nowServing")}</div>

            {primaryServing ? (
              <div className="tv-hero-serving">
                <div className="tv-hero-token mono">{primaryServing.ticket_id}</div>
                <div className="tv-hero-counter">{primaryServing.counter_label}</div>
                <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                  <Badge variant="blue">{primaryServing.service_type}</Badge>
                  {primaryServing.is_priority_pass && (
                    <Badge variant="purple">
                      <Zap size={14} /> Priority Pass
                    </Badge>
                  )}
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<Clock size={36} />}
                title="Waiting for next call"
                description="Counters will appear here as soon as staff calls the next ticket."
              />
            )}

            {secondaryServing.length > 0 && (
              <div className="tv-secondary-serving">
                {secondaryServing.map((item) => (
                  <div key={item.ticket_id} className="tv-mini-serving">
                    <span className="mono" style={{ fontSize: "clamp(20px, 2.2vw, 32px)", fontWeight: 800 }}>
                      {item.ticket_id}
                    </span>
                    <span style={{ fontSize: "clamp(13px, 1.3vw, 18px)", fontWeight: 700, color: "var(--text-secondary)" }}>
                      {item.counter_label}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="tv-stats-strip">
              <div className="tv-stat-box">
                <Users size={22} color="var(--primary)" />
                <div>
                  <div className="kpi-label">{t("tv.waiting")}</div>
                  <div className="tv-stat-value">{totalWaiting}</div>
                </div>
              </div>
              <div className="tv-stat-box">
                <Clock size={22} color="var(--crowd-amber-dot)" />
                <div>
                  <div className="kpi-label">Est. Wait</div>
                  <div className="tv-stat-value">~{estWait} min</div>
                </div>
              </div>
            </div>
          </section>

          {/* Right: NEXT IN LINE + Store Walk-In QR */}
          <aside className="tv-side-column">
            <section className="tv-panel" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
              <div className="tv-section-label">{t("tv.nextInLine")}</div>
              {nextUp.length === 0 ? (
                <div style={{ flex: 1, display: "grid", placeItems: "center", color: "var(--text-muted)", fontSize: 18, fontWeight: 600 }}>
                  Queue is currently clear
                </div>
              ) : (
                <div className="tv-next-list">
                  {nextUp.map((tk, idx) => (
                    <div key={tk.ticket_id} className="tv-next-row">
                      <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
                        <span className="tv-next-rank">{idx + 1}</span>
                        <div style={{ minWidth: 0 }}>
                          <div className="mono tv-next-token">{tk.ticket_id}</div>
                          <div style={{ fontSize: 13, color: "var(--text-muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {tk.service_type}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                        {tk.is_priority_pass && (
                          <Badge variant="purple">
                            <Zap size={12} />
                          </Badge>
                        )}
                        <span className="mono" style={{ fontSize: "clamp(14px, 1.3vw, 19px)", fontWeight: 700, color: "var(--text-secondary)" }}>
                          ~{tk.est_wait_mins}m
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Walk-In QR Card */}
            <section className="tv-panel tv-qr-card">
              <div className="qr-frame" style={{ padding: 10 }}>
                <QRCodeSVG value={joinUrl} size={116} level="M" />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: "clamp(15px, 1.4vw, 20px)", fontWeight: 800 }}>
                  {t("tv.scanToJoin")}
                </div>
                <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
                  No app or sign-up needed. Track your token live on your phone.
                </div>
                <div className="mono" style={{ fontSize: 11, color: "var(--primary-text)", marginTop: 6, overflowWrap: "anywhere" }}>
                  /join/{storeId?.slice(0, 12)}…
                </div>
              </div>
            </section>
          </aside>
        </main>
      )}
    </div>
  );
}
