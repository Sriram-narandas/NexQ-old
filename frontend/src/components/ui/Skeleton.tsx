import type { CSSProperties } from "react";

export function Skeleton({
  width = "100%",
  height = 16,
  radius = 10,
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  style?: CSSProperties;
}) {
  return (
    <div
      className="skeleton"
      aria-hidden="true"
      style={{ width, height, borderRadius: radius, ...style }}
    />
  );
}

export function VenueCardSkeleton() {
  return (
    <div className="venue-item" aria-hidden="true">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
        <div style={{ flex: 1, display: "grid", gap: 6 }}>
          <Skeleton width="68%" height={16} />
          <Skeleton width="48%" height={12} />
        </div>
        <Skeleton width={76} height={24} radius={999} />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <Skeleton width="45%" height={44} />
        <Skeleton width="55%" height={44} />
      </div>
    </div>
  );
}
