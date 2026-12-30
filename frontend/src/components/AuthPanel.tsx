import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { LogIn, ShieldCheck, UserCheck, UserPlus, Users } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { AuthResponse, UiLanguage } from "../types";
import { Button, Card, ErrorState } from "./ui";

interface AuthPanelProps {
  onSuccess: (auth: AuthResponse) => void;
}

export function AuthPanel({ onSuccess }: AuthPanelProps) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await api.login(email, password);
        onSuccess(res);
      } else {
        const lang = (i18n.language as UiLanguage) || "EN";
        const res = await api.register({
          name,
          email,
          phone,
          password,
          role: "CUSTOMER",
          language: lang,
        });
        onSuccess(res);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Authentication failed. Check your credentials and try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (demoEmail: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(demoEmail, "Password123!");
      onSuccess(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Demo sign-in failed. Verify the backend server is running."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGuestStart = async () => {
    setError(null);
    setLoading(true);
    try {
      const lang = (i18n.language as UiLanguage) || "EN";
      const res = await api.createGuest({ name: "Walk-In Guest", language: lang });
      onSuccess(res);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Couldn't start a guest session. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 480, margin: "16px auto", width: "100%" }}>
      <Card elevated padding="lg">
        <div style={{ marginBottom: 20 }}>
          <div className="brand-badge" style={{ marginBottom: 14 }}>
            NQ
          </div>
          <h1 style={{ margin: "0 0 6px", fontSize: 24, fontWeight: 800 }}>
            {t("auth.welcome")}
          </h1>
          <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 14 }}>
            {t("auth.subtitle")}
          </p>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 18 }}>
          <Button
            variant={mode === "login" ? "primary" : "secondary"}
            onClick={() => {
              setMode("login");
              setError(null);
            }}
          >
            <LogIn size={16} /> {t("auth.loginTab")}
          </Button>
          <Button
            variant={mode === "register" ? "primary" : "secondary"}
            onClick={() => {
              setMode("register");
              setError(null);
            }}
          >
            <UserPlus size={16} /> Sign Up
          </Button>
        </div>

        {error && (
          <div style={{ marginBottom: 14 }}>
            <ErrorState
              title="Couldn't sign in"
              message={error}
              onRetry={() => setError(null)}
            />
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "grid", gap: 14 }}>
          {mode === "register" && (
            <>
              <div>
                <label className="field-label">{t("auth.name")}</label>
                <input
                  className="input"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                />
              </div>
              <div>
                <label className="field-label">{t("auth.phone")}</label>
                <input
                  className="input"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919800001122"
                />
              </div>
            </>
          )}

          <div>
            <label className="field-label">{t("auth.email")}</label>
            <input
              className="input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="customer@nexq.app"
            />
          </div>

          <div>
            <label className="field-label">{t("auth.password")}</label>
            <input
              className="input"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password123!"
            />
          </div>

          <Button type="submit" variant="primary" size="lg" fullWidth disabled={loading}>
            {loading
              ? "Please wait…"
              : mode === "login"
                ? t("auth.submitLogin")
                : t("auth.submitRegister")}
          </Button>

          <Button
            type="button"
            variant="secondary"
            fullWidth
            disabled={loading}
            onClick={() => void handleGuestStart()}
          >
            <UserCheck size={16} /> {t("auth.continueGuest")}
          </Button>
        </form>

        <div
          style={{
            marginTop: 22,
            paddingTop: 18,
            borderTop: "1px solid var(--border)",
          }}
        >
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: "var(--text-muted)",
              marginBottom: 10,
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <ShieldCheck size={14} /> {t("auth.demoAccounts")} (Password123!)
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            <Button
              variant="secondary"
              fullWidth
              disabled={loading}
              onClick={() => void quickLogin("customer@nexq.app")}
            >
              <Users size={15} /> {t("auth.demoCustomer")}
            </Button>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <Button
                variant="secondary"
                disabled={loading}
                onClick={() => void quickLogin("staff@nexq.app")}
              >
                Staff Demo
              </Button>
              <Button
                variant="secondary"
                disabled={loading}
                onClick={() => void quickLogin("owner@nexq.app")}
              >
                Owner Demo
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
