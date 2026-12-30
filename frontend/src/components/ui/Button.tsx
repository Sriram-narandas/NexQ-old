import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "success"
  | "amber";
export type ButtonSize = "sm" | "md" | "lg" | "xl";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
  type = "button",
  children,
  ...rest
}: ButtonProps) {
  const sizeClass = size === "md" ? "" : `ui-btn-${size}`;
  const fullClass = fullWidth ? "ui-btn-full" : "";
  return (
    <button
      type={type}
      className={`ui-btn ui-btn-${variant} ${sizeClass} ${fullClass} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
