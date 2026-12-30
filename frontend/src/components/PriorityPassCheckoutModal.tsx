import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Copy, CreditCard, ShieldCheck, Zap } from "lucide-react";
import { Badge, Button, Modal } from "./ui";

interface PriorityPassCheckoutModalProps {
  open: boolean;
  businessName: string;
  serviceType: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export function PriorityPassCheckoutModal({
  open,
  businessName,
  serviceType,
  onConfirm,
  onClose,
}: PriorityPassCheckoutModalProps) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handlePaySandbox = async () => {
    setBusy(true);
    setCheckoutError(null);
    try {
      await onConfirm();
      const code = `SBX-${Date.now().toString(36).toUpperCase()}`;
      setReceiptId(code);
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : t("errors.HTTP_ERROR")
      );
    } finally {
      setBusy(false);
    }
  };

  const resetAndClose = () => {
    setReceiptId(null);
    setCheckoutError(null);
    onClose();
  };

  return (
    <Modal open={open} title={t("priority.title")} onClose={resetAndClose} maxWidth={460}>
      <div style={{ display: "grid", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Badge variant="amber">
            <ShieldCheck size={12} /> {t("priority.sandboxBadge")}
          </Badge>
          <Badge variant="purple">
            <Zap size={12} /> {t("priority.fastTrack")}
          </Badge>
        </div>

        <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
          {t("priority.disclaimer")}
        </p>

        <div
          style={{
            padding: 14,
            borderRadius: "var(--radius-md)",
            background: "var(--surface-alt)",
            border: "1px solid var(--border)",
            display: "grid",
            gap: 8,
            fontSize: 14,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "var(--text-muted)" }}>{t("priority.venue")}</span>
            <strong>{businessName}</strong>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "var(--text-muted)" }}>{t("priority.service")}</span>
            <strong>{serviceType}</strong>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, borderTop: "1px dashed var(--border-strong)" }}>
            <span style={{ fontWeight: 700 }}>{t("priority.feeLabel")}</span>
            <span className="mono" style={{ fontWeight: 800, color: "var(--primary-text)" }}>
              $0.00 (Demo)
            </span>
          </div>
        </div>

        {checkoutError && (
          <div className="alert alert-error" role="alert">
            <span>{checkoutError}</span>
          </div>
        )}

        {receiptId ? (
          <div className="alert alert-success" style={{ flexDirection: "column", alignItems: "stretch" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 800 }}>
              <CheckCircle2 size={18} /> {t("priority.receiptTitle")}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
              <span className="mono">{receiptId}</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  void navigator.clipboard.writeText(receiptId).catch(() => {});
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                }}
              >
                <Copy size={13} /> {copied ? t("ticket.copied") : t("common.copy")}
              </Button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Button variant="secondary" onClick={resetAndClose}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void handlePaySandbox()}
            >
              <CreditCard size={16} />
              {busy ? t("common.loading") : t("priority.confirmBtn")}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
