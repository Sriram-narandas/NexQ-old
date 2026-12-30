import type { ReactNode } from "react";

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon">{icon}</div>
      <div>
        <h3 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 700 }}>{title}</h3>
        <p style={{ margin: 0, fontSize: 14, color: "var(--text-muted)", maxWidth: 380 }}>
          {description}
        </p>
      </div>
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  );
}
