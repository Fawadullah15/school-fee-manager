import React from "react";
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
      <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)" }}>{message}</p>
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
