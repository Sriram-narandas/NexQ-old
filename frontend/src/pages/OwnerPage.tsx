import { OwnerDashboard } from "../components/OwnerDashboard";
import { RoleGuard } from "../components/layout/RoleGuard";
import { WorkspaceLayout } from "../components/layout/WorkspaceLayout";
import { useAuth } from "../context/AuthContext";

export function OwnerPage() {
  const { token } = useAuth();

  return (
    <RoleGuard allowedRoles={["OWNER"]}>
      <WorkspaceLayout title="Owner Dashboard">
        {token && <OwnerDashboard token={token} />}
      </WorkspaceLayout>
    </RoleGuard>
  );
}
