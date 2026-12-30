import { useEffect, useRef, useState } from "react";
import type { QueueEventEnvelope } from "../types";

export type ConnectionStatus = "live" | "reconnecting" | "offline";
export type StreamMode = "ws" | "polling" | "idle";

export interface QueueStreamOptions {
  /** Called on tab visibility restore or browser `online` event so state stays fresh. */
  onRefresh?: () => void;
  /** Polling interval in ms when WebSocket fails repeatedly (default 8000 ms). */
  pollIntervalMs?: number;
}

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

export function useQueueStream(
  queueId: string | null | undefined,
  onEvent: (evt: QueueEventEnvelope) => void,
  options: QueueStreamOptions = {}
): { connected: boolean; status: ConnectionStatus; mode: StreamMode } {
  const [status, setStatus] = useState<ConnectionStatus>("offline");
  const [mode, setMode] = useState<StreamMode>("idle");
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;
  const refreshRef = useRef(options.onRefresh);
  refreshRef.current = options.onRefresh;
  const pollMs = options.pollIntervalMs ?? 8000;

  useEffect(() => {
    if (!queueId) {
      setStatus("offline");
      setMode("idle");
      return;
    }

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let pollTimer: number | null = null;
    let attempt = 0;

    const clearReconnect = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const stopPing = () => {
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const stopPolling = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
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

    const scheduleReconnect = () => {
      if (disposed) return;
      clearReconnect();
      const delay = BACKOFF_STEPS_MS[Math.min(attempt, BACKOFF_STEPS_MS.length - 1)];
      attempt += 1;
      if (attempt >= POLL_FALLBACK_AFTER_FAILURES) {
        startPolling();
      }
      setStatus(navigator.onLine ? "reconnecting" : "offline");
      reconnectTimer = window.setTimeout(connect, delay);
    };

    const connect = () => {
      if (disposed) return;
      if (!navigator.onLine) {
        setStatus("offline");
        return;
      }
      clearReconnect();
      if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
        return;
      }

      setStatus("reconnecting");
      try {
        socket = new WebSocket(buildWsUrl(queueId));
      } catch {
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        if (disposed) return;
        attempt = 0;
        stopPolling();
        setStatus("live");
        setMode("ws");
        refreshRef.current?.();
        pingTimer = window.setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send("ping");
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as QueueEventEnvelope;
          if (parsed.event !== "pong") {
            callbackRef.current(parsed);
          }
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        stopPing();
        socket = null;
        if (disposed) {
          setStatus("offline");
          setMode("idle");
          return;
        }
        scheduleReconnect();
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && !disposed) {
        refreshRef.current?.();
        attempt = 0;
        connect();
      }
    };

    const handleOnline = () => {
      if (disposed) return;
      refreshRef.current?.();
      attempt = 0;
      connect();
    };

    const handleOffline = () => {
      if (disposed) return;
      clearReconnect();
      stopPing();
      setStatus("offline");
      socket?.close();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    connect();

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearReconnect();
      stopPing();
      stopPolling();
      setStatus("offline");
      setMode("idle");
      socket?.close();
    };
  }, [queueId, pollMs]);

  return { connected: status === "live", status, mode };
}
