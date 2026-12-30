import { Route, Routes } from "react-router-dom";
import { AdminPage } from "./pages/AdminPage";
import { DiscoverPage } from "./pages/DiscoverPage";
import { JoinStubPage } from "./pages/JoinStubPage";
import { LiveTicketPage } from "./pages/LiveTicketPage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OwnerPage } from "./pages/OwnerPage";
import { RewardsPage } from "./pages/RewardsPage";
import { StaffPage } from "./pages/StaffPage";
import { StoreDetailPage } from "./pages/StoreDetailPage";
import { TvDisplayStubPage } from "./pages/TvDisplayStubPage";

export function App() {
  return (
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

      {/* Phase 2 Reserved Stub Routes */}
      <Route path="/join/:storeId" element={<JoinStubPage />} />
      <Route path="/tv/:storeId" element={<TvDisplayStubPage />} />

      {/* Fallback */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default App;
