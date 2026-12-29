"use client";
import React from "react";
import { useLanguage, translateLabel } from "@/lib/i18n-context";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "success" | "warning" | "error" | "info" | "neutral";
  children: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = "neutral",
  children,
  icon,
  className = "",
  style,
  ...props
}) => {
  const { language } = useLanguage();
  const trChildren = Array.isArray(children)
    ? children.map((c) => (typeof c === "string" ? translateLabel(c, language) : c))
    : typeof children === "string"
      ? translateLabel(children, language)
      : children;
  return (
    <span className={`badge badge-${variant} ${className}`.trim()} style={style} {...props}>
      {icon && <span style={{ display: "inline-flex", alignItems: "center" }}>{icon}</span>}
      {trChildren}
    </span>
  );
};

