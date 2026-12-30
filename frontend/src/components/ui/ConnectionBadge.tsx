import type { ConnectionStatus } from "../../hooks/useQueueStream";

export function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const label =
    status === "live"
      ? "Live"
      : status === "reconnecting"
        ? "Reconnecting…"
        : "Offline";

  return (
    <span className={`conn-badge conn-badge-${status}`} role="status" aria-live="polite">
      <span className="conn-dot" />
      {label}
    </span>
  );
}
