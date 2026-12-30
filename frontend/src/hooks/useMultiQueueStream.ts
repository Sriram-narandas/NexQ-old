import { useEffect, useRef, useState } from "react";
import type { QueueEventEnvelope } from "../types";
import type { ConnectionStatus, StreamMode } from "./useQueueStream";

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 15000];
const POLL_FALLBACK_AFTER_FAILURES = 3;

function buildWsUrl(queueId: string): string {
  const envWs = import.meta.env.VITE_WS_BASE_URL as string | undefined;
  if (envWs) {
    return `${envWs.replace(/\/+$/, "")}/api/v1/ws/queues/${queueId}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/api/v1/ws/queues/${queueId}`;
}

/**
 * Subscribe to WebSocket updates for ALL queues in a store simultaneously
 * (e.g., Lobby TV displays covering OPD + Diagnostics + Pharmacy desks).
 * Includes exponential backoff, visibilitychange/online sync, and polling fallback.
 */
export function useMultiQueueStream(
  queueIds: string[],
  onEvent: (evt: QueueEventEnvelope) => void,
  options: { onRefresh?: () => void; pollIntervalMs?: number } = {}
): { connected: boolean; status: ConnectionStatus; mode: StreamMode; liveCount: number } {
  const [status, setStatus] = useState<ConnectionStatus>("offline");
  const [mode, setMode] = useState<StreamMode>("idle");
  const [liveCount, setLiveCount] = useState(0);

  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;
  const refreshRef = useRef(options.onRefresh);
  refreshRef.current = options.onRefresh;
  const pollMs = options.pollIntervalMs ?? 6000;

  const key = [...queueIds].sort().join(",");

  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (ids.length === 0) {
      setStatus("offline");
      setMode("idle");
      setLiveCount(0);
      return;
    }

    let disposed = false;
    let pollTimer: number | null = null;
    const sockets = new Map<string, WebSocket | null>();
    const openSet = new Set<string>();
    const attempts = new Map<string, number>();
    const retryTimers = new Map<string, number>();
    const pingTimers = new Map<string, number>();

    const syncAggregate = () => {
      if (disposed) return;
      const live = openSet.size;
      setLiveCount(live);
      if (live > 0) {
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
        setStatus("live");
        setMode("ws");
      } else if (!navigator.onLine) {
        setStatus("offline");
      } else {
        setStatus("reconnecting");
      }
    };

    const startPolling = () => {
      if (pollTimer !== null || disposed) return;
      setMode("polling");
      refreshRef.current?.();
      pollTimer = window.setInterval(() => {
        if (!disposed && document.visibilityState === "visible") {
          refreshRef.current?.();
        }
      }, pollMs);
    };

    const connectOne = (qid: string) => {
      if (disposed || !navigator.onLine) {
        syncAggregate();
        return;
      }
      const prevTimer = retryTimers.get(qid);
      if (prevTimer !== undefined) {
        window.clearTimeout(prevTimer);
        retryTimers.delete(qid);
      }
      const existing = sockets.get(qid);
      if (
        existing &&
        (existing.readyState === WebSocket.CONNECTING || existing.readyState === WebSocket.OPEN)
      ) {
        return;
      }

      let ws: WebSocket;
      try {
        ws = new WebSocket(buildWsUrl(qid));
      } catch {
        scheduleOne(qid);
        return;
      }
      sockets.set(qid, ws);

      ws.onopen = () => {
        if (disposed) return;
        attempts.set(qid, 0);
        openSet.add(qid);
        syncAggregate();
        refreshRef.current?.();
        const pt = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 25000);
        pingTimers.set(qid, pt);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as QueueEventEnvelope;
          if (parsed.event !== "pong") {
            callbackRef.current(parsed);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        openSet.delete(qid);
        const pt = pingTimers.get(qid);
        if (pt !== undefined) {
          window.clearInterval(pt);
          pingTimers.delete(qid);
        }
        sockets.set(qid, null);
        if (!disposed) {
          scheduleOne(qid);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    const scheduleOne = (qid: string) => {
      if (disposed) return;
      const attempt = attempts.get(qid) ?? 0;
      const delay = BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)];
      attempts.set(qid, attempt + 1);
      if (openSet.size === 0 && attempt + 1 >= POLL_FALLBACK_AFTER_FAILURES) {
        startPolling();
      }
      syncAggregate();
      const rt = window.setTimeout(() => connectOne(qid), delay);
      retryTimers.set(qid, rt);
    };

    const handleWake = () => {
      if (disposed) return;
      refreshRef.current?.();
      ids.forEach((qid) => {
        attempts.set(qid, 0);
        connectOne(qid);
      });
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") handleWake();
    };

    const handleOffline = () => {
      if (disposed) return;
      retryTimers.forEach((rt) => window.clearTimeout(rt));
      retryTimers.clear();
      sockets.forEach((ws) => ws?.close());
      openSet.clear();
      syncAggregate();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleWake);
    window.addEventListener("offline", handleOffline);

    setStatus("reconnecting");
    ids.forEach(connectOne);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleWake);
      window.removeEventListener("offline", handleOffline);
      retryTimers.forEach((rt) => window.clearTimeout(rt));
      pingTimers.forEach((pt) => window.clearInterval(pt));
      if (pollTimer !== null) window.clearInterval(pollTimer);
      sockets.forEach((ws) => ws?.close());
      openSet.clear();
      setStatus("offline");
      setMode("idle");
      setLiveCount(0);
    };
  }, [key, pollMs]);

  return { connected: status === "live", status, mode, liveCount };
}
