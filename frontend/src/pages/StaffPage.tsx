import { StaffPortal } from "../components/StaffPortal";
import { RoleGuard } from "../components/layout/RoleGuard";
import { WorkspaceLayout } from "../components/layout/WorkspaceLayout";
import { useAuth } from "../context/AuthContext";

export function StaffPage() {
  const { token } = useAuth();

  return (
    <RoleGuard allowedRoles={["STAFF", "OWNER"]}>
      <WorkspaceLayout title="Counter Portal">
        {token && <StaffPortal token={token} />}
      </WorkspaceLayout>
    </RoleGuard>
  );
}
