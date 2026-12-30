import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, LogOut, Ticket, User } from "lucide-react";
import { AuthPanel } from "../components/AuthPanel";
import { CustomerLayout } from "../components/layout/CustomerLayout";
import { Badge, Button, Card, LanguageSwitcher, ThemeToggle } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import type { AuthResponse } from "../types";

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, activeTicket, handleAuthSuccess, logout, switchLanguage } = useAuth();
  const from = (location.state as { from?: string } | null)?.from;

  const onSuccess = async (auth: AuthResponse) => {
    const loggedIn = await handleAuthSuccess(auth);
    if (loggedIn.role === "OWNER") {
      navigate(from === "/staff" ? "/staff" : "/owner", { replace: true });
    } else if (loggedIn.role === "STAFF") {
      navigate("/staff", { replace: true });
    } else {
      navigate(from && !from.startsWith("/staff") && !from.startsWith("/owner") ? from : "/", {
        replace: true,
      });
    }
  };

  return (
    <CustomerLayout>
      {user ? (
        <div style={{ maxWidth: 480, margin: "20px auto" }}>
          <Card elevated padding="lg" style={{ display: "grid", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div className="empty-state-icon" style={{ width: 52, height: 52 }}>
                <User size={24} />
              </div>
              <div style={{ minWidth: 0 }}>
                <h2 style={{ margin: 0, fontSize: 20 }}>{user.name}</h2>
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>{user.email}</div>
                <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                  <Badge variant="blue">{user.role}</Badge>
                  {user.role === "CUSTOMER" && user.loyalty_points !== null && (
                    <Badge variant="purple">{user.loyalty_points} pts</Badge>
                  )}
                </div>
              </div>
            </div>

            {user.role === "CUSTOMER" && activeTicket && (
              <Link to={`/ticket/${activeTicket.ticket_id}`}>
                <Button variant="primary" fullWidth>
                  <Ticket size={16} /> View Active Ticket ({activeTicket.ticket_id})
                </Button>
              </Link>
            )}

            {user.role === "STAFF" && (
              <Link to="/staff">
                <Button variant="primary" fullWidth>
                  Open Staff Counter Portal <ArrowRight size={16} />
                </Button>
              </Link>
            )}

            {user.role === "OWNER" && (
              <Link to="/owner">
                <Button variant="primary" fullWidth>
                  Open Owner Dashboard <ArrowRight size={16} />
                </Button>
              </Link>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingTop: 14,
                borderTop: "1px solid var(--border)",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <LanguageSwitcher onChange={(lang) => void switchLanguage(lang)} />
              <ThemeToggle />
            </div>

            <Button
              variant="danger"
              fullWidth
              onClick={() => {
                logout();
                navigate("/login");
              }}
            >
              <LogOut size={16} /> Sign Out
            </Button>
          </Card>
        </div>
      ) : (
        <AuthPanel onSuccess={(auth) => void onSuccess(auth)} />
      )}
    </CustomerLayout>
  );
}
