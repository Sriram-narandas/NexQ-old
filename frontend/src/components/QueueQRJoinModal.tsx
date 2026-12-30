import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  Clock,
  LogIn,
  PauseCircle,
  QrCode,
  UserCheck,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type {
  AuthResponse,
  PublicQueueInfo,
  QRPass,
  TicketInfo,
  UiLanguage,
  UserProfile,
} from "../types";

interface QueueQRJoinModalProps {
  queueId: string;
  token: string | null;
  user: UserProfile | null;
  onAuthAndJoined: (auth: AuthResponse, ticket: TicketInfo, qrPass: QRPass) => Promise<void>;
  onAuthOnly: (auth: AuthResponse) => Promise<void>;
  onJoinedExisting: (ticket: TicketInfo, qrPass: QRPass) => void;
  onLogoutForSwitch: () => void;
  onClose: () => void;
}

type GuestChoiceTab = "guest" | "register" | "login";

export function QueueQRJoinModal({
  queueId,
  token,
  user,
  onAuthAndJoined,
  onAuthOnly,
  onJoinedExisting,
  onLogoutForSwitch,
  onClose,
}: QueueQRJoinModalProps) {
  const { t, i18n } = useTranslation();
  const [queueInfo, setQueueInfo] = useState<PublicQueueInfo | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(true);
  const [choice, setChoice] = useState<GuestChoiceTab>("guest");
  const [priorityPass, setPriorityPass] = useState(false);

  const [guestName, setGuestName] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoadingQueue(true);
    setError(null);
    void api
      .getPublicQueue(queueId)
      .then((res) => setQueueInfo(res.queue))
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : "Could not load scanned queue.");
      })
      .finally(() => setLoadingQueue(false));
  }, [queueId]);

  const lang = ((i18n.language as UiLanguage) || "EN");

  const joinWithAuth = async (auth: AuthResponse) => {
    const joined = await api.joinQueue(auth.access_token, queueId, priorityPass);
    await onAuthAndJoined(auth, joined.ticket, joined.qr_pass);
  };

  const handleGuestAndJoin = async () => {
    setBusy(true);
    setError(null);
    try {
      const auth = await api.createGuest({
        name: guestName.trim() || "Walk-In Guest",
        language: lang,
      });
      if (queueInfo?.is_gatekeeper_paused) {
        await onAuthOnly(auth);
        onClose();
        return;
      }
      await joinWithAuth(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to join queue as guest.");
    } finally {
      setBusy(false);
    }
  };

  const handleGuestBrowseOnly = async () => {
    setBusy(true);
    setError(null);
    try {
      const auth = await api.createGuest({
        name: guestName.trim() || "Walk-In Guest",
        language: lang,
      });
      await onAuthOnly(auth);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to start guest session.");
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterAndJoin = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const auth = await api.register({
        name,
        email,
        phone,
        password,
        role: "CUSTOMER",
        language: lang,
      });
      await joinWithAuth(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Registration or join failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleLoginAndJoin = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const auth = await api.login(email, password);
      if (auth.user.role === "CUSTOMER") {
        await joinWithAuth(auth);
      } else {
        await onAuthOnly(auth);
        onClose();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleJoinCurrentUser = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const joined = await api.joinQueue(token, queueId, priorityPass);
      onJoinedExisting(joined.ticket, joined.qr_pass);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to join queue.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 520, maxHeight: "92vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <span className="badge badge-blue">
            <QrCode size={13} /> {t("qrJoin.title")}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        {loadingQueue ? (
          <div style={{ padding: 20, color: "var(--text-muted)" }}>Loading scanned queue details...</div>
        ) : queueInfo ? (
          <div style={{ display: "grid", gap: 14 }}>
            {/* Scanned Queue Summary */}
            <div style={{ padding: 14, borderRadius: 12, background: "var(--surface-alt)", border: "1px solid var(--border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div>
                  <span className="badge badge-slate" style={{ marginBottom: 4 }}>{queueInfo.category}</span>
                  <h3 style={{ margin: "2px 0" }}>{queueInfo.business_name}</h3>
                  <div style={{ fontWeight: 700, color: "var(--primary-dark)", fontSize: 15 }}>
                    #{queueInfo.queue_number} · {queueInfo.service_type}
                  </div>
                </div>
                <span
                  className={`badge ${
                    queueInfo.crowd_pin === "GREEN"
                      ? "badge-green"
                      : queueInfo.crowd_pin === "AMBER"
                        ? "badge-amber"
                        : "badge-red"
                  }`}
                >
                  {queueInfo.crowd_pin}
                </span>
              </div>

              <div style={{ display: "flex", gap: 12, marginTop: 8, fontSize: 12, color: "var(--text-muted)", flexWrap: "wrap" }}>
                <span><Users size={12} /> {queueInfo.waiting_count} {t("discover.waiting")}</span>
                <span><Clock size={12} /> ~{queueInfo.est_wait_mins} {t("discover.mins")}</span>
                <span>{queueInfo.active_counters} {t("discover.counters")}</span>
              </div>

              {queueInfo.is_gatekeeper_paused && (
                <div className="alert alert-warn" style={{ marginTop: 10 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <PauseCircle size={15} /> {t("discover.gatekeeperPaused")}
                  </span>
                </div>
              )}
            </div>

            {error && <div className="alert alert-error">{error}</div>}

            {/* Priority Pass Toggle */}
            {!queueInfo.is_gatekeeper_paused && (!user || user.role === "CUSTOMER") && (
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "9px 12px",
                  borderRadius: 10,
                  background: priorityPass ? "var(--purple-soft)" : "var(--surface-alt)",
                  border: priorityPass ? "1px solid #d8b4fe" : "1px solid var(--border)",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={priorityPass}
                  onChange={(e) => setPriorityPass(e.target.checked)}
                />
                <Zap size={15} color="#7c3aed" /> {t("discover.priorityPass")}
              </label>
            )}

            {/* Case 1: Already logged in as Customer or Guest */}
            {user && user.role === "CUSTOMER" && (
              <div style={{ display: "grid", gap: 10 }}>
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  Signed in as <strong>{user.name}</strong>{" "}
                  {user.is_guest && <span className="badge badge-amber">GUEST</span>}
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || queueInfo.is_gatekeeper_paused}
                  onClick={() => void handleJoinCurrentUser()}
                >
                  {t("qrJoin.joinNow")}
                </button>
              </div>
            )}

            {/* Case 2: Logged in as Staff or Owner */}
            {user && user.role !== "CUSTOMER" && (
              <div style={{ display: "grid", gap: 10 }}>
                <div className="alert alert-warn">
                  You are currently signed in as {user.role}. Switch to a Customer or Guest account to join this queue.
                </div>
                <button type="button" className="btn btn-secondary" onClick={onLogoutForSwitch}>
                  Sign Out &amp; Continue as Guest / Customer
                </button>
              </div>
            )}

            {/* Case 3: New Walk-In Visitor (Not Signed In Yet) */}
            {!user && (
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-muted)" }}>
                  {t("qrJoin.subtitle")}
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${choice === "guest" ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setChoice("guest")}
                  >
                    <UserCheck size={14} /> Guest
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${choice === "register" ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setChoice("register")}
                  >
                    <UserPlus size={14} /> {t("auth.registerTab")}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${choice === "login" ? "btn-primary" : "btn-secondary"}`}
                    onClick={() => setChoice("login")}
                  >
                    <LogIn size={14} /> {t("auth.loginTab")}
                  </button>
                </div>

                {choice === "guest" && (
                  <div style={{ display: "grid", gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>Your Name (Optional)</label>
                      <input
                        className="input"
                        placeholder="Walk-In Guest"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                      />
                    </div>
                    {!queueInfo.is_gatekeeper_paused && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy}
                        onClick={() => void handleGuestAndJoin()}
                      >
                        {t("qrJoin.useGuestJoin")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => void handleGuestBrowseOnly()}
                    >
                      {t("qrJoin.browseAsGuest")}
                    </button>
                  </div>
                )}

                {choice === "register" && (
                  <form onSubmit={handleRegisterAndJoin} style={{ display: "grid", gap: 10 }}>
                    <input
                      className="input"
                      required
                      placeholder={t("auth.name")}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                    <input
                      className="input"
                      required
                      placeholder={t("auth.phone")}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                    <input
                      className="input"
                      type="email"
                      required
                      placeholder={t("auth.email")}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <input
                      className="input"
                      type="password"
                      required
                      minLength={8}
                      placeholder={t("auth.password")}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary" disabled={busy || queueInfo.is_gatekeeper_paused}>
                      {t("qrJoin.createAndJoin")}
                    </button>
                  </form>
                )}

                {choice === "login" && (
                  <form onSubmit={handleLoginAndJoin} style={{ display: "grid", gap: 10 }}>
                    <input
                      className="input"
                      type="email"
                      required
                      placeholder={t("auth.email")}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <input
                      className="input"
                      type="password"
                      required
                      minLength={8}
                      placeholder={t("auth.password")}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary" disabled={busy || queueInfo.is_gatekeeper_paused}>
                      {t("qrJoin.loginAndJoin")}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="alert alert-error">{error ?? "Queue not found."}</div>
        )}
      </div>
    </div>
  );
}
