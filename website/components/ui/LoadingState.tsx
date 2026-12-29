"use client";
import React from "react";
import { useLanguage, translateLabel } from "@/lib/i18n-context";
import { Loader2 } from "lucide-react";

export interface LoadingStateProps {
  message?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  message = "Loading...",
  className = "",
  style,
}) => {
  const { language } = useLanguage();
  return (
    <div
      className={`loading-state ${className}`.trim()}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "3rem 1.5rem",
        textAlign: "center",
        ...style,
      }}
    >
      <Loader2
        size={32}
        className="spin-animate"
        color="var(--color-primary)"
        style={{ marginBottom: "0.75rem" }}
      />
      <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)" }}>{translateLabel(message, language)}</p>
    </div>
  );
};

export const Skeleton: React.FC<{
  width?: string;
  height?: string;
  borderRadius?: string;
  style?: React.CSSProperties;
}> = ({ width = "100%", height = "1rem", borderRadius = "var(--radius-sm)", style }) => {
  return (
    <div
      className="skeleton-pulse"
      style={{
        width,
        height,
        borderRadius,
        backgroundColor: "var(--color-border)",
        ...style,
      }}
    />
  );
};

/** Rows placeholder for list/table pages (reserves height, prevents CLS). */
export const ListSkeleton: React.FC<{ rows?: number; label?: string }> = ({ rows = 5, label = "Loading list" }) => (
  <div role="status" aria-label={label} aria-busy="true"
    style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "0.75rem", minHeight: `${rows * 54}px` }}>
    <Skeleton height="36px" />
    {Array.from({ length: Math.max(1, rows - 1) }).map((_, i) => (
      <Skeleton key={i} height="42px" />
    ))}
  </div>
);

/** Stat-cards + list placeholder for dashboard-style pages. */
export const PageSkeleton: React.FC<{ cards?: number; rows?: number; label?: string }> = ({ cards = 4, rows = 4, label = "Loading page" }) => (
  <div role="status" aria-label={label} aria-busy="true" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))", gap: "1rem" }}>
      {Array.from({ length: cards }).map((_, i) => (
        <Skeleton key={i} height="96px" borderRadius="var(--radius-lg)" />
      ))}
    </div>
    <ListSkeleton rows={rows} label={label} />
  </div>
);
