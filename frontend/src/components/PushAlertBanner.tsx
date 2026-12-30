import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bell, CheckCircle2, Smartphone } from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { Badge, Button, Card } from "./ui";

function isIosSafariNotStandalone(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  return isIos && !isStandalone;
}

export function PushAlertBanner() {
  const { t } = useTranslation();
  const { token } = useAuth();
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
    return Notification.permission;
  });
  const [vapidEnabled, setVapidEnabled] = useState<boolean | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const showIosHint = isIosSafariNotStandalone();

  useEffect(() => {
    void api
      .getPushConfig()
      .then((res) => setVapidEnabled(res.enabled))
      .catch(() => setVapidEnabled(false));
  }, []);

  const handleEnablePush = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setStatusNote(t("pwa.unsupported"));
      return;
    }
    setBusy(true);
    setStatusNote(null);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        setStatusNote(t("pwa.denied"));
        return;
      }

      if ("serviceWorker" in navigator && vapidEnabled) {
        const cfg = await api.getPushConfig();
        const reg = await navigator.serviceWorker.ready;
        if (cfg.vapid_public_key && reg.pushManager) {
          const sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: cfg.vapid_public_key,
          });
          const json = sub.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
            await api.subscribePush(token, {
              endpoint: json.endpoint,
              keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
              user_agent: navigator.userAgent,
            });
            setSubscribed(true);
            setStatusNote(t("pwa.subscribed"));
            return;
          }
        }
      }
      setSubscribed(true);
      setStatusNote(t("pwa.chimeFallback"));
    } catch {
      setStatusNote(t("pwa.chimeFallback"));
    } finally {
      setBusy(false);
    }
  };

  if (permission === "unsupported" && !showIosHint) return null;

  return (
    <Card padding="compact" style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          {subscribed || permission === "granted" ? (
            <CheckCircle2 size={18} color="var(--crowd-green-dot)" />
          ) : (
            <Bell size={18} color="var(--primary)" />
          )}
          <div style={{ fontSize: 13 }}>
            <strong>{t("pwa.title")}</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {vapidEnabled ? t("pwa.subtitleLive") : t("pwa.subtitleStub")}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {permission === "granted" || subscribed ? (
            <Badge variant="green">{t("pwa.enabled")}</Badge>
          ) : (
            <Button variant="primary" size="sm" disabled={busy} onClick={() => void handleEnablePush()}>
              {busy ? t("common.loading") : t("pwa.enableBtn")}
            </Button>
          )}
        </div>
      </div>

      {showIosHint && (
        <div
          className="alert alert-warn"
          style={{ fontSize: 12, padding: "8px 10px", justifyContent: "flex-start" }}
        >
          <Smartphone size={16} style={{ flexShrink: 0 }} />
          <span>{t("pwa.iosHint")}</span>
        </div>
      )}

      {statusNote && (
        <div style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 500 }}>
          {statusNote}
        </div>
      )}
    </Card>
  );
}
