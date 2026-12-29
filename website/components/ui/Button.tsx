"use client";
import React from "react";
import { useLanguage, translateLabel } from "@/lib/i18n-context";
import { Loader2 } from "lucide-react";
import { ButtonVariant, ButtonSize } from "@/types/ui";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = "primary",
  size = "md",
  isLoading = false,
  disabled = false,
  icon,
  children,
  className = "",
  style,
  ...props
}) => {
  const { language } = useLanguage();
  // Primary-action labels follow the chosen language on every page:
  // only exact known labels translate (see LABEL_UR), anything else
  // renders exactly as the page wrote it.
  const translateChildren = (node: React.ReactNode): React.ReactNode => {
    if (typeof node === "string") return translateLabel(node, language);
    if (Array.isArray(node)) return node.map((c, i) =>
      typeof c === "string" ? translateLabel(c, language) : c);
    return node;
  };
  const variantClass = `btn-${variant}`;
  const sizeClass = size === "sm" ? "btn-sm" : size === "lg" ? "btn-lg" : "";

  return (
    <button
      className={`btn ${variantClass} ${sizeClass} ${className}`.trim()}
      disabled={disabled || isLoading}
      style={{
        opacity: disabled || isLoading ? 0.7 : 1,
        cursor: disabled || isLoading ? "not-allowed" : "pointer",
        ...style,
      }}
      {...props}
    >
      {isLoading ? (
        <Loader2 size={16} className="spin-animate" />
      ) : icon ? (
        <span style={{ display: "inline-flex", alignItems: "center" }}>{icon}</span>
      ) : null}
      {translateChildren(children)}
    </button>
  );
};
