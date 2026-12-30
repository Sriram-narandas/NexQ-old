import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Download, ExternalLink, Printer, QrCode, X } from "lucide-react";

interface QueueQRPosterModalProps {
  queueId: string;
  queueNumber: number;
  serviceType: string;
  businessId?: string;
  businessName: string;
  businessCategory?: string;
  onClose: () => void;
}

/**
 * Generates the canonical walk-in QR deep link:
 *   /join/:storeId (plus optional ?queue=:queueId when generated for a specific queue)
 */
export function buildStoreJoinUrl(storeId: string, queueId?: string): string {
  const base = `${window.location.origin}/join/${storeId}`;
  return queueId ? `${base}?queue=${encodeURIComponent(queueId)}` : base;
}

/** Legacy helper preserved for any caller passing only queueId. */
export function buildQueueJoinUrl(queueId: string, storeId?: string): string {
  if (storeId) return buildStoreJoinUrl(storeId, queueId);
  return `${window.location.origin}/?join_queue=${queueId}`;
}

export function QueueQRPosterModal({
  queueId,
  queueNumber,
  serviceType,
  businessId,
  businessName,
  businessCategory,
  onClose,
}: QueueQRPosterModalProps) {
  const [includeQueueParam, setIncludeQueueParam] = useState(Boolean(queueId));
  const [copied, setCopied] = useState(false);

  const joinUrl = businessId
    ? buildStoreJoinUrl(businessId, includeQueueParam ? queueId : undefined)
    : buildQueueJoinUrl(queueId);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(joinUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadSvg = () => {
    const svg = document.getElementById(`nexq-queue-poster-svg-${queueId}`);
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = `nexq-store-poster-q${queueNumber}.svg`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = () => {
    const svg = document.getElementById(`nexq-queue-poster-svg-${queueId}`);
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 794; // A4 ratio standee
      canvas.height = 1123;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, canvas.width, 185);

      ctx.fillStyle = "#93c5fd";
      ctx.font = "bold 20px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        `NEXQ SMART QUEUE${businessCategory ? ` · ${businessCategory}` : ""}`,
        397,
        62
      );

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 40px Inter, sans-serif";
      ctx.fillText(businessName.slice(0, 32), 397, 118);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 22px Inter, sans-serif";
      ctx.fillText(
        includeQueueParam
          ? `Queue #${queueNumber} · ${serviceType.slice(0, 34)}`
          : "All Walk-In Services",
        397,
        158
      );

      ctx.drawImage(img, 187, 235, 420, 420);

      // 3-step visual instructions
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 28px Inter, sans-serif";
      ctx.fillText("1. Scan  →  2. Enter Name  →  3. Track Live", 397, 720);

      ctx.fillStyle = "#475569";
      ctx.font = "500 18px Inter, sans-serif";
      ctx.fillText(
        "No app download or account required to join the line",
        397,
        758
      );

      // Crowd status explainer row
      const pills = [
        { x: 147, color: "#16a34a", label: "GREEN: ≤5 & <15m" },
        { x: 397, color: "#d97706", label: "AMBER: 6–15 waiting" },
        { x: 647, color: "#dc2626", label: "RED: >15 / >35m" },
      ];
      pills.forEach((p) => {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x - 76, 845, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1e293b";
        ctx.font = "bold 16px Inter, sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(p.label, p.x - 60, 851);
      });

      ctx.textAlign = "center";
      ctx.fillStyle = "#64748b";
      ctx.font = "500 16px monospace";
      ctx.fillText(joinUrl.slice(0, 62), 397, 945);

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 20px Inter, sans-serif";
      ctx.fillText("Powered by NexQ — Discover · Navigate · Queue", 397, 1055);

      const pngUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `nexq-poster-${businessId ? "store" : `q${queueNumber}`}.png`;
      link.href = pngUrl;
      link.click();
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <div className="modal-backdrop print-poster-backdrop" onClick={onClose}>
      <div
        className="modal-card print-poster-sheet"
        style={{ maxWidth: 500, textAlign: "center" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="no-print"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <span className="badge badge-blue">
            <QrCode size={13} /> Printable Counter QR Poster
          </span>
          <button
            type="button"
            className="icon-btn"
            style={{ minWidth: 38, minHeight: 38 }}
            aria-label="Close poster modal"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        {/* Printable A4 Standee Content */}
        <div
          style={{
            border: "2px solid var(--border-strong)",
            borderRadius: 16,
            overflow: "hidden",
            background: "#ffffff",
            color: "#0f172a",
            marginBottom: 14,
          }}
        >
          <div style={{ background: "#0f172a", color: "#fff", padding: "18px 16px" }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "#93c5fd" }}>
              NEXQ WALK-IN QUEUE{businessCategory ? ` · ${businessCategory}` : ""}
            </div>
            <h3 style={{ margin: "6px 0 2px", fontSize: 22, fontWeight: 800 }}>
              {businessName}
            </h3>
            <div style={{ fontSize: 13, color: "#cbd5e1", fontWeight: 600 }}>
              {includeQueueParam
                ? `Queue #${queueNumber} · ${serviceType}`
                : "All Store Services"}
            </div>
          </div>

          <div style={{ padding: "20px 16px" }}>
            <div
              style={{
                display: "inline-block",
                padding: 12,
                background: "#fff",
                borderRadius: 12,
                border: "1px solid #cbd5e1",
              }}
            >
              <QRCodeSVG
                id={`nexq-queue-poster-svg-${queueId}`}
                value={joinUrl}
                size={210}
                level="M"
                includeMargin
              />
            </div>

            {/* 3-Step Visual Scan Instructions */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                gap: 8,
                marginTop: 16,
              }}
            >
              {[
                { num: "1", title: "Scan", sub: "Phone camera" },
                { num: "2", title: "Enter Name", sub: "No sign-up" },
                { num: "3", title: "Track Live", sub: "Chime alert" },
              ].map((step) => (
                <div
                  key={step.num}
                  style={{
                    padding: "8px 6px",
                    borderRadius: 10,
                    background: "#f1f5f9",
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <div
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      background: "#2563eb",
                      color: "#fff",
                      fontSize: 12,
                      fontWeight: 800,
                      display: "grid",
                      placeItems: "center",
                      margin: "0 auto 4px",
                    }}
                  >
                    {step.num}
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 800 }}>{step.title}</div>
                  <div style={{ fontSize: 10, color: "#475569" }}>{step.sub}</div>
                </div>
              ))}
            </div>

            {/* Crowd Status Explainer */}
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: 10,
                flexWrap: "wrap",
                marginTop: 14,
                fontSize: 11,
                fontWeight: 700,
                color: "#334155",
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#16a34a" }} />
                Green: ≤5 &amp; &lt;15m
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#d97706" }} />
                Amber: 6–15
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#dc2626" }} />
                Red: &gt;15 / &gt;35m
              </span>
            </div>

            <div
              className="mono"
              style={{
                fontSize: 10,
                color: "#475569",
                marginTop: 12,
                overflowWrap: "anywhere",
              }}
            >
              {joinUrl}
            </div>
          </div>
        </div>

        {businessId && (
          <label
            className="no-print"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              fontSize: 12,
              fontWeight: 600,
              marginBottom: 12,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={includeQueueParam}
              onChange={(e) => setIncludeQueueParam(e.target.checked)}
            />
            Pre-select Queue #{queueNumber} ({serviceType})
          </label>
        )}

        <div className="no-print" style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
            <Printer size={14} /> Print Poster
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadPng}>
            <Download size={14} /> PNG
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadSvg}>
            <Download size={14} /> SVG
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleCopy()}>
            <Copy size={14} /> {copied ? "Copied!" : "Copy Link"}
          </button>
          <a
            href={joinUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-secondary btn-sm"
            style={{ textDecoration: "none" }}
          >
            <ExternalLink size={14} /> Preview
          </a>
        </div>
      </div>
    </div>
  );
}
