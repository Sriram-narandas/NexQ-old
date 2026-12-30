import type { ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BarChart3, Building2, LogOut } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { Badge, Button, ColdStartBanner, LanguageSwitcher, ThemeToggle } from "../ui";

export function WorkspaceLayout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, logout, switchLanguage } = useAuth();
  const isOwner = user?.role === "OWNER";

  return (
    <div className="app-shell">
      <header className="workspace-topbar">
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
          <Link to={isOwner ? "/owner" : "/staff"} className="brand-link">
            <div className="brand-badge">NQ</div>
            <div style={{ minWidth: 0 }}>
              <div className="brand-title" style={{ fontSize: 16 }}>
                NexQ <span style={{ color: "var(--text-muted)", fontWeight: 600 }}>· {title}</span>
              </div>
              {user && (
                <div className="brand-sub">
                  {user.name} ({user.role})
                </div>
              )}
            </div>
          </Link>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {/* Role Switcher — OWNER only */}
          {isOwner && (
            <div
              className="lang-switcher"
              role="group"
              aria-label="Workspace role switcher"
            >
              <NavLink
                to="/staff"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
                style={{ minHeight: 38, padding: "0 10px", fontSize: 12 }}
              >
                <Building2 size={14} /> Staff
              </NavLink>
              <NavLink
                to="/owner"
                className={({ isActive }) =>
                  `nav-link ${isActive ? "active" : ""}`
                }
                style={{ minHeight: 38, padding: "0 10px", fontSize: 12 }}
              >
                <BarChart3 size={14} /> Owner
              </NavLink>
            </div>
          )}

          {!isOwner && user && <Badge variant="blue">Staff Counter</Badge>}

          <LanguageSwitcher onChange={(lang) => void switchLanguage(lang)} />
          <ThemeToggle />

          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              logout();
              navigate("/login");
            }}
          >
            <LogOut size={15} /> {t("nav.signOut")}
          </Button>
        </div>
      </header>

      <ColdStartBanner />

      <main className="main-content" style={{ paddingBottom: 32 }}>
        {children}
      </main>
    </div>
  );
}
