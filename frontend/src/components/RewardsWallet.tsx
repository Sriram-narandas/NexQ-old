import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Award, Flame, Gift, Star, Ticket } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { RedemptionItem, RewardItem, TicketInfo } from "../types";
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton } from "./ui";

interface RewardsWalletProps {
  token: string;
  isGuest?: boolean;
  onUpgradeGuest?: () => void;
  completedTickets?: TicketInfo[];
  onOpenFeedback?: (ticket: TicketInfo) => void;
  onPointsChanged: () => Promise<void>;
}

const ALL_BADGES = [
  { name: "First Check-In", rule: "10+ pts" },
  { name: "Streak Starter", rule: "3+ streak" },
  { name: "Punctuality Pro", rule: "5+ streak" },
  { name: "Queue Champion", rule: "100+ pts" },
  { name: "VIP Regular", rule: "200+ pts" },
];

export function RewardsWallet({
  token,
  isGuest,
  onUpgradeGuest,
  completedTickets = [],
  onOpenFeedback,
  onPointsChanged,
}: RewardsWalletProps) {
  const { t } = useTranslation();
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [points, setPoints] = useState(0);
  const [streak, setStreak] = useState(0);
  const [badges, setBadges] = useState<string[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRewards = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getRewards(token);
      setRewards(res.rewards);
      if (res.customer_summary) {
        setPoints(res.customer_summary.loyalty_points);
        setStreak(res.customer_summary.on_time_streak);
        setBadges(res.customer_summary.badges);
        setRedemptions(res.customer_summary.redemptions);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Couldn't load your rewards wallet right now. Please retry."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRewards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleRedeem = async (reward: RewardItem) => {
    setBusyId(reward.reward_id);
    setError(null);
    setMessage(null);
    try {
      const res = await api.redeemReward(token, reward.reward_id);
      setMessage(
        `Redeemed ${reward.name}! Voucher code: ${res.redemption.voucher_code} (${res.remaining_points} pts left)`
      );
      await loadRewards();
      await onPointsChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Redemption failed. Please retry.");
    } finally {
      setBusyId(null);
    }
  };

  const pendingReviews = completedTickets.filter(
    (tk) => tk.status === "COMPLETED" && !tk.submitted_rating
  );

  if (loading) {
    return (
      <div style={{ display: "grid", gap: 16 }}>
        <div className="grid-3">
          <Skeleton height={92} />
          <Skeleton height={92} />
          <Skeleton height={92} />
        </div>
        <Skeleton height={160} />
        <Skeleton height={220} />
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {isGuest && onUpgradeGuest && (
        <div className="alert alert-warn">
          <span>{t("auth.guestBanner")}</span>
          <Button variant="primary" size="sm" onClick={onUpgradeGuest}>
            {t("auth.saveGuestAccount")}
          </Button>
        </div>
      )}

      {error && (
        <ErrorState
          title="Rewards unavailable"
          message={error}
          onRetry={() => void loadRewards()}
        />
      )}

      {message && (
        <div className="alert alert-success">
          <span>{message}</span>
          <Button variant="secondary" size="sm" onClick={() => setMessage(null)}>
            OK
          </Button>
        </div>
      )}

      <div className="grid-3">
        <Card>
          <div className="kpi-label">{t("rewards.pointsBalance")}</div>
          <div className="kpi-value" style={{ color: "var(--primary-text)" }}>
            {points}{" "}
            <span style={{ fontSize: 15, fontWeight: 600 }}>{t("rewards.pts")}</span>
          </div>
        </Card>
        <Card>
          <div className="kpi-label">{t("rewards.streak")}</div>
          <div
            className="kpi-value"
            style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--crowd-amber-dot)" }}
          >
            <Flame size={26} /> {streak}
          </div>
        </Card>
        <Card>
          <div className="kpi-label">{t("rewards.badges")}</div>
          <div className="kpi-value">
            {badges.length} / {ALL_BADGES.length}
          </div>
        </Card>
      </div>

      {/* Pending 5-Star Visit Feedback */}
      {pendingReviews.length > 0 && onOpenFeedback && (
        <Card>
          <h4 style={{ margin: "0 0 12px", display: "flex", alignItems: "center", gap: 8 }}>
            <Star size={18} color="#f59e0b" /> Rate Recent Visits (+10 pts each)
          </h4>
          <div style={{ display: "grid", gap: 8 }}>
            {pendingReviews.slice(0, 3).map((tk) => (
              <div
                key={tk.ticket_id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 12px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--surface-alt)",
                  border: "1px solid var(--border)",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                <div>
                  <span className="mono" style={{ fontWeight: 700, marginRight: 8 }}>
                    {tk.ticket_id}
                  </span>
                  <span style={{ fontSize: 13 }}>
                    {tk.business_name} · {tk.service_type}
                  </span>
                </div>
                <Button variant="primary" size="sm" onClick={() => onOpenFeedback(tk)}>
                  <Star size={14} /> Rate Visit
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Badges */}
      <Card>
        <h4 style={{ margin: "0 0 12px", display: "flex", alignItems: "center", gap: 6 }}>
          <Award size={18} color="var(--purple)" /> {t("rewards.badges")}
        </h4>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {ALL_BADGES.map((b) => {
            const unlocked = badges.includes(b.name);
            return (
              <div
                key={b.name}
                style={{
                  padding: "10px 14px",
                  borderRadius: "var(--radius-sm)",
                  border: unlocked
                    ? "1px solid var(--purple-border)"
                    : "1px dashed var(--border-strong)",
                  background: unlocked ? "var(--purple-soft)" : "var(--surface-alt)",
                  opacity: unlocked ? 1 : 0.7,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13 }}>{b.name}</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {unlocked ? "Unlocked" : `Goal: ${b.rule}`}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Rewards Catalog */}
      <Card>
        <h4 style={{ margin: "0 0 12px", display: "flex", alignItems: "center", gap: 6 }}>
          <Gift size={18} color="var(--primary)" /> {t("rewards.catalog")}
        </h4>
        {rewards.length === 0 ? (
          <EmptyState
            icon={<Gift size={24} />}
            title="No rewards available"
            description="Check back soon for new discounts, vouchers, and queue perks."
          />
        ) : (
          <div className="grid-3">
            {rewards.map((rw) => (
              <div
                key={rw.reward_id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-md)",
                  padding: 14,
                  background: "var(--surface-alt)",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <Badge variant="blue">{rw.type}</Badge>
                    <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                      {rw.points_required} {t("rewards.pts")}
                    </span>
                  </div>
                  <div style={{ fontWeight: 700, marginTop: 8 }}>{rw.name}</div>
                  {rw.business_name && (
                    <div style={{ fontSize: 12, color: "var(--primary-text)", fontWeight: 600 }}>
                      {rw.business_name}
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                    {rw.description}
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  fullWidth
                  disabled={busyId === rw.reward_id || points < rw.points_required}
                  onClick={() => void handleRedeem(rw)}
                >
                  {busyId === rw.reward_id ? "Redeeming…" : t("rewards.redeem")}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Redemption History */}
      {redemptions.length > 0 && (
        <Card>
          <h4 style={{ margin: "0 0 12px", display: "flex", alignItems: "center", gap: 6 }}>
            <Ticket size={18} color="var(--crowd-green-dot)" /> {t("rewards.redeemedHistory")}
          </h4>
          <div style={{ display: "grid", gap: 8 }}>
            {redemptions.map((rd) => (
              <div
                key={rd.redemption_id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "10px 12px",
                  background: "var(--surface-alt)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm)",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                <div>
                  <strong>{rd.reward_name}</strong>
                  <span style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: 8 }}>
                    -{rd.points_spent} {t("rewards.pts")}
                  </span>
                </div>
                <Badge variant="green" className="mono">
                  {rd.voucher_code}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
