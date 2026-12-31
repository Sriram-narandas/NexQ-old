import { Suspense, lazy } from "react";
import { Route, Routes } from "react-router-dom";
import { Skeleton } from "./components/ui";

// Keep landing route eager for instant first paint; lazy-load all secondary/heavy routes
import { DiscoverPage } from "./pages/DiscoverPage";

const StoreDetailPage = lazy(() =>
  import("./pages/StoreDetailPage").then((m) => ({ default: m.StoreDetailPage }))
);
const LiveTicketPage = lazy(() =>
  import("./pages/LiveTicketPage").then((m) => ({ default: m.LiveTicketPage }))
);
const RewardsPage = lazy(() =>
  import("./pages/RewardsPage").then((m) => ({ default: m.RewardsPage }))
);
const LoginPage = lazy(() =>
  import("./pages/LoginPage").then((m) => ({ default: m.LoginPage }))
);
const StaffPage = lazy(() =>
  import("./pages/StaffPage").then((m) => ({ default: m.StaffPage }))
);
const OwnerPage = lazy(() =>
  import("./pages/OwnerPage").then((m) => ({ default: m.OwnerPage }))
);
const AdminPage = lazy(() =>
  import("./pages/AdminPage").then((m) => ({ default: m.AdminPage }))
);
const JoinStubPage = lazy(() =>
  import("./pages/JoinStubPage").then((m) => ({ default: m.JoinStubPage }))
);
const TvDisplayStubPage = lazy(() =>
  import("./pages/TvDisplayStubPage").then((m) => ({ default: m.TvDisplayStubPage }))
);
const NotFoundPage = lazy(() =>
  import("./pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage }))
);

function RouteFallback() {
  return (
    <div style={{ maxWidth: 960, margin: "24px auto", padding: "0 16px", display: "grid", gap: 16 }}>
      <Skeleton height={56} />
      <Skeleton height={160} />
      <Skeleton height={220} />
    </div>
  );
}

export function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        {/* Customer Routes */}
        <Route path="/" element={<DiscoverPage />} />
        <Route path="/store/:id" element={<StoreDetailPage />} />
        <Route path="/ticket" element={<LiveTicketPage />} />
        <Route path="/ticket/:id" element={<LiveTicketPage />} />
        <Route path="/rewards" element={<RewardsPage />} />
        <Route path="/login" element={<LoginPage />} />

        {/* Staff, Owner & Admin Protected Workspaces */}
        <Route path="/staff" element={<StaffPage />} />
        <Route path="/owner" element={<OwnerPage />} />
        <Route path="/admin" element={<AdminPage />} />

        {/* Walk-In QR & Lobby TV Routes */}
        <Route path="/join/:storeId" element={<JoinStubPage />} />
        <Route path="/tv/:storeId" element={<TvDisplayStubPage />} />

        {/* Fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export default App;
