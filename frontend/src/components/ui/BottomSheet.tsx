import type { ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export interface BottomSheetProps {
  expanded: boolean;
  onToggle: () => void;
  summary: ReactNode;
  children: ReactNode;
  collapsedHeight?: string;
  expandedHeight?: string;
}

export function BottomSheet({
  expanded,
  onToggle,
  summary,
  children,
  collapsedHeight = "156px",
  expandedHeight = "72%",
}: BottomSheetProps) {
  return (
    <section
      className="bottom-sheet-wrapper"
      style={{ height: expanded ? expandedHeight : collapsedHeight }}
      aria-label="Nearby venues"
    >
      <button
        type="button"
        className="bottom-sheet-handle"
        onClick={onToggle}
        aria-expanded={expanded}
      >
        <span className="bottom-sheet-grabber" />
        <div
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            fontSize: 13,
            fontWeight: 700,
          }}
        >
          <span>{summary}</span>
          {expanded ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
        </div>
      </button>
      <div className="bottom-sheet-content">{children}</div>
    </section>
  );
}
