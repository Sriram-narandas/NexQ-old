import { useNavigate } from "react-router-dom";
import { DiscoverMap } from "../components/DiscoverMap";
import { CustomerLayout } from "../components/layout/CustomerLayout";
import { useAuth } from "../context/AuthContext";

export function DiscoverPage() {
  const navigate = useNavigate();
  const { token, user, registerJoinedTicket } = useAuth();

  return (
    <CustomerLayout flush>
      <DiscoverMap
        token={token}
        user={user}
        onRequireAuth={() => navigate("/login", { state: { from: "/" } })}
        onJoinedQueue={(ticket, qrPass) => {
          registerJoinedTicket(ticket, qrPass);
          navigate(`/ticket/${ticket.ticket_id}`);
        }}
      />
    </CustomerLayout>
  );
}
