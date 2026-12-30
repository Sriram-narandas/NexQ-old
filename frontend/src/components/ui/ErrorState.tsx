import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "./Button";

export function ErrorState({
  title = "Couldn't load this view",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="alert alert-error" role="alert" style={{ padding: 14 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0, flex: 1 }}>
        <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700 }}>{title}</div>
          <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.92 }}>{message}</div>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RotateCcw size={14} /> Retry
        </Button>
      )}
    </div>
  );
}
