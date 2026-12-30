import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Ban, CheckCircle2, ShieldCheck } from "lucide-react";
import { api, ApiError } from "../api/client";
import { WorkspaceLayout } from "../components/layout/WorkspaceLayout";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { translateApiError } from "../i18n/errorCodes";
import type { AdminBusinessRow } from "../types";
import { Link } from "react-router-dom";

export function AdminPage() {
  const { t } = useTranslation();
  const { token, user, authLoading } = useAuth();
  const [businesses, setBusinesses] = useState<AdminBusinessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminListBusinesses(token);
      setBusinesses(res.businesses);
    } catch (err) {
      setError(translateApiError(t, err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!authLoading) {
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, authLoading]);

  const handleModerate = async (
    businessId: string,
    approval_status: "APPROVED" | "PENDING" | "SUSPENDED",
    is_verified?: boolean
  ) => {
    if (!token) return;
    setBusyId(businessId);
    setError(null);
    try {
      await api.adminUpdateBusinessStatus(token, businessId, {
        approval_status,
        is_verified,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? translateApiError(t, err) : t("errors.HTTP_ERROR"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WorkspaceLayout title={t("admin.title")}>
      {!token || !user ? (
        <Card elevated padding="lg" style={{ maxWidth: 480, margin: "24px auto" }}>
          <EmptyState
            icon={<ShieldCheck size={28} />}
            title={t("admin.signInTitle")}
            description={t("admin.signInDesc")}
            action={
              <Link to="/login" state={{ from: "/admin" }}>
                <Button variant="primary">{t("nav.signIn")}</Button>
              </Link>
            }
          />
        </Card>
      ) : loading ? (
        <div style={{ display: "grid", gap: 12 }}>
          <Skeleton height={60} />
          <Skeleton height={240} />
        </div>
      ) : error ? (
        <ErrorState
          title={t("admin.accessTitle")}
          message={error}
          onRetry={() => void load()}
        />
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          <Card>
            <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>{t("admin.heading")}</h2>
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
              {t("admin.subheading")}
            </p>
          </Card>

          <Card padding="none">
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t("admin.colStore")}</th>
                    <th>{t("admin.colOwner")}</th>
                    <th>{t("admin.colStatus")}</th>
                    <th>{t("admin.colActions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {businesses.map((b) => (
                    <tr key={b.business_id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{b.name}</div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          {b.category} · {b.queue_count} queues
                        </div>
                      </td>
                      <td>
                        <div>{b.owner_name}</div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          {b.owner_email}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <Badge
                            variant={
                              b.approval_status === "APPROVED"
                                ? "green"
                                : b.approval_status === "PENDING"
                                  ? "amber"
                                  : "red"
                            }
                          >
                            {b.approval_status}
                          </Badge>
                          {b.is_verified && <Badge variant="blue">{t("admin.verified")}</Badge>}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <Button
                            size="sm"
                            variant="success"
                            disabled={busyId === b.business_id || (b.approval_status === "APPROVED" && b.is_verified)}
                            onClick={() => void handleModerate(b.business_id, "APPROVED", true)}
                          >
                            <CheckCircle2 size={14} /> {t("admin.approveVerify")}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busyId === b.business_id || b.approval_status === "SUSPENDED"}
                            onClick={() => void handleModerate(b.business_id, "SUSPENDED", false)}
                          >
                            <Ban size={14} /> {t("admin.suspend")}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </WorkspaceLayout>
  );
}
