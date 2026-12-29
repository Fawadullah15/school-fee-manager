"use client";
import React from "react";
import { useLanguage, translateLabel } from "@/lib/i18n-context";
import { FolderOpen } from "lucide-react";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = "",
  style,
}) => {
  const { language } = useLanguage();
  return (
    <div
      className={`empty-state ${className}`.trim()}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "3rem 1.5rem",
        textAlign: "center",
        backgroundColor: "#FFFFFF",
        borderRadius: "var(--radius-lg)",
        border: "1px dashed var(--color-border-hover)",
        ...style,
      }}
    >
      <div
        style={{
          width: "58px",
          height: "58px",
          borderRadius: "var(--radius-full)",
          backgroundColor: "var(--pastel-blue-bg)",
          color: "var(--pastel-blue-text)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: "1rem",
        }}
      >
        {icon || <FolderOpen size={24} />}
      </div>
      <h4 style={{ fontSize: "1rem", fontWeight: 800, letterSpacing: "-0.01em", color: "var(--color-text)", marginBottom: "0.25rem" }}>
        {translateLabel(title, language)}
      </h4>
      {description && (
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "420px", marginBottom: action ? "1.25rem" : 0 }}>
          {translateLabel(description, language)}
        </p>
      )}
      {action && <div>{action}</div>}
    </div>
  );
};
