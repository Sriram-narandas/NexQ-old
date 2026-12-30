import type { HTMLAttributes, ReactNode } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  padding?: "none" | "compact" | "md" | "lg";
  children: ReactNode;
}

export function Card({
  elevated = false,
  padding = "md",
  className = "",
  style,
  children,
  ...rest
}: CardProps) {
  const padClass =
    padding === "compact" ? "ui-card-compact" : padding === "lg" ? "ui-card-lg" : "";
  return (
    <div
      className={`ui-card ${elevated ? "ui-card-elevated" : ""} ${padClass} ${className}`.trim()}
      style={padding === "none" ? { padding: 0, ...style } : style}
      {...rest}
    >
      {children}
    </div>
  );
}
