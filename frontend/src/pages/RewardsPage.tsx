import { useState } from "react";
import { Link } from "react-router-dom";
import { Award, LogIn, Star } from "lucide-react";
import { api, ApiError } from "../api/client";
import { CustomerLayout } from "../components/layout/CustomerLayout";
import { RewardsWallet } from "../components/RewardsWallet";
import { UpgradeGuestModal } from "../components/UpgradeGuestModal";
import { Button, Card, EmptyState, ErrorState, Modal, Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import type { TicketInfo } from "../types";

export function RewardsPage() {
  const {
    token,
    user,
    authLoading,
    tickets,
    refreshCustomerState,
    handleAuthSuccess,
  } = useAuth();
  const [feedbackTicket, setFeedbackTicket] = useState<TicketInfo | null>(null);
  const [showUpgradeGuest, setShowUpgradeGuest] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleFeedbackSubmit = async () => {
    if (!token || !feedbackTicket) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.submitFeedback(token, {
        ticket_id: feedbackTicket.ticket_id,
        star_rating: rating,
        comment,
      });
      setSuccess(
        `Thanks! +${res.points_awarded} loyalty pts credited (rating now ★ ${res.business_reputation_score.toFixed(1)}).`
      );
      setFeedbackTicket(null);
      setComment("");
      setRating(5);
      await refreshCustomerState();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to submit feedback.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <CustomerLayout>
      {authLoading ? (
        <div style={{ display: "grid", gap: 16 }}>
          <Skeleton height={100} />
          <Skeleton height={220} />
        </div>
      ) : !token || !user || user.role !== "CUSTOMER" ? (
        <div style={{ maxWidth: 520, margin: "24px auto" }}>
          <Card elevated padding="lg">
            <EmptyState
              icon={<Award size={28} />}
              title="Unlock points, streaks & perks"
              description="Sign in with a customer account to track your on-time streak, collect badges, and redeem vouchers."
              action={
                <Link to="/login" state={{ from: "/rewards" }}>
                  <Button variant="primary" size="lg">
                    <LogIn size={16} /> Sign In / Sign Up
                  </Button>
                </Link>
              }
            />
          </Card>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          {success && (
            <div className="alert alert-success">
              <span>{success}</span>
              <Button variant="secondary" size="sm" onClick={() => setSuccess(null)}>
                OK
              </Button>
            </div>
          )}
          {error && (
            <ErrorState
              title="Feedback error"
              message={error}
              onRetry={() => setError(null)}
            />
          )}
          <RewardsWallet
            token={token}
            isGuest={Boolean(user.is_guest)}
            onUpgradeGuest={() => setShowUpgradeGuest(true)}
            completedTickets={tickets}
            onOpenFeedback={(tk) => {
              setRating(5);
              setComment("");
              setFeedbackTicket(tk);
            }}
            onPointsChanged={() => refreshCustomerState()}
          />
          {showUpgradeGuest && user.is_guest && (
            <UpgradeGuestModal
              token={token}
              user={user}
              onUpgraded={(auth) => {
                void handleAuthSuccess(auth).then(() => {
                  setSuccess("Guest session upgraded! Your points and vouchers are now saved permanently.");
                });
              }}
              onClose={() => setShowUpgradeGuest(false)}
            />
          )}
        </div>
      )}

      <Modal
        open={Boolean(feedbackTicket)}
        title="Rate Your Visit (+10 pts)"
        onClose={() => setFeedbackTicket(null)}
        maxWidth={460}
      >
        <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--text-muted)" }}>
          {feedbackTicket?.business_name} ·{" "}
          <span className="mono">{feedbackTicket?.ticket_id}</span>
        </p>
        <div style={{ display: "flex", gap: 8, marginBottom: 14, justifyContent: "center" }}>
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              className="icon-btn"
              style={{ minWidth: 50, minHeight: 50 }}
              aria-label={`Rate ${star} stars`}
              onClick={() => setRating(star)}
            >
              <Star
                size={24}
                fill={star <= rating ? "#f59e0b" : "none"}
                color={star <= rating ? "#f59e0b" : "var(--text-muted)"}
              />
            </button>
          ))}
        </div>
        <textarea
          className="textarea"
          rows={3}
          placeholder="How was your wait & counter experience?"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
          <Button variant="secondary" onClick={() => setFeedbackTicket(null)}>
            Later
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void handleFeedbackSubmit()}>
            {busy ? "Submitting…" : "Submit Review"}
          </Button>
        </div>
      </Modal>
    </CustomerLayout>
  );
}
