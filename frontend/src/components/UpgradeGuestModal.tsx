import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { UserPlus, X } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { AuthResponse, UserProfile } from "../types";

interface UpgradeGuestModalProps {
  token: string;
  user: UserProfile;
  onUpgraded: (auth: AuthResponse) => void;
  onClose: () => void;
}

export function UpgradeGuestModal({
  token,
  user,
  onUpgraded,
  onClose,
}: UpgradeGuestModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(user.name === "Walk-In Guest" ? "" : user.name);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const auth = await api.upgradeGuest(token, { name, phone, email, password });
      onUpgraded(auth);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save account.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <span className="badge badge-blue">
            <UserPlus size={13} /> {t("auth.saveGuestAccount")}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 0 }}>
          Convert your temporary Guest session into a permanent NexQ account. Your active ticket, QR passes, and {user.loyalty_points ?? 0} loyalty points stay intact.
        </p>

        {error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div>}

        <form onSubmit={handleSubmit} style={{ display: "grid", gap: 10 }}>
          <input
            className="input"
            required
            minLength={2}
            placeholder={t("auth.name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className="input"
            required
            minLength={6}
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
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Later
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Save Permanent Account
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
