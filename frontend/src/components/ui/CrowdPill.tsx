import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { CrowdPin } from "../../types";

export type BadgeVariant = "green" | "amber" | "red" | "blue" | "purple" | "neutral";

export function Badge({
  variant = "neutral",
  className = "",
  children,
}: {
  variant?: BadgeVariant;
  className?: string;
  children: ReactNode;
}) {
  return <span className={`ui-badge ui-badge-${variant} ${className}`.trim()}>{children}</span>;
}

export function CrowdPill({
  pin,
  compact = false,
}: {
  pin: CrowdPin;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const variant: BadgeVariant =
    pin === "GREEN" ? "green" : pin === "AMBER" ? "amber" : "red";
  const dotClass =
    pin === "GREEN" ? "crowd-dot-green" : pin === "AMBER" ? "crowd-dot-amber" : "crowd-dot-red";
  const label =
    pin === "GREEN"
      ? compact
        ? "Low"
        : t("discover.crowdGreen")
      : pin === "AMBER"
        ? compact
          ? "Moderate"
          : t("discover.crowdAmber")
        : compact
          ? "Busy"
          : t("discover.crowdRed");

  return (
    <Badge variant={variant}>
      <span className={`crowd-dot ${dotClass}`} />
      {label}
    </Badge>
  );
}
