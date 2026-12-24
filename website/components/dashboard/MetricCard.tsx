import React from "react";
import { Card, CardBody } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/LoadingState";
import { RefreshCw, AlertCircle } from "lucide-react";

export interface MetricCardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  iconBg?: string;
  iconColor?: string;
  trend?: string | null;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  accentBorderColor?: string;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  title,
  value,
  subtitle,
  icon,
  iconBg = "var(--color-secondary)",
  iconColor = "var(--color-primary)",
  trend,
  isLoading = false,
  error = null,
  onRetry,
  accentBorderColor,
}) => {
  return (
    <Card style={{ borderLeft: accentBorderColor ? `4px solid ${accentBorderColor}` : undefined, minWidth: 0 }}>
      <CardBody style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "0.875rem" }}>
          <div
            style={{
              width: "42px",
              height: "42px",
              borderRadius: "var(--radius-sm)",
              backgroundColor: iconBg,
              color: iconColor,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            {icon}
          </div>
          {trend && !isLoading && !error && (
            <span
              style={{
                fontSize: "0.7rem",
                padding: "0.2rem 0.5rem",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-surface)",
                color: "var(--color-text-secondary)",
                border: "1px solid var(--color-border)",
                fontWeight: 500,
                whiteSpace: "nowrap",
              }}
            >
              {trend}
            </span>
          )}
        </div>

        {/* Title */}
        <div
          style={{
            fontSize: "0.8125rem",
            color: "var(--color-text-secondary)",
            fontWeight: 500,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
          title={title}
        >
          {title}
        </div>

        {/* Value / Loading / Error */}
        {isLoading ? (
          <div style={{ marginTop: "0.5rem" }}>
            <Skeleton width="60%" height="1.75rem" />
            <Skeleton width="40%" height="0.875rem" style={{ marginTop: "0.35rem" }} />
          </div>
        ) : error ? (
          <div style={{ marginTop: "0.5rem", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: "0.75rem", color: "var(--color-error)", display: "flex", alignItems: "center", gap: "0.25rem" }}>
              <AlertCircle size={14} />
              <span>Unavailable</span>
            </span>
            {onRetry && (
              <button
                onClick={onRetry}
                style={{
                  fontSize: "0.75rem",
                  color: "var(--color-primary)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.25rem",
                  fontWeight: 600,
                }}
              >
                <RefreshCw size={12} />
                <span>Retry</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              style={{
                fontSize: "clamp(1.15rem, 1.4vw, 1.5rem)",
                fontWeight: 700,
                color: "var(--color-text)",
                letterSpacing: "-0.02em",
                marginTop: "0.25rem",
                lineHeight: 1.2,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
              title={value}
            >
              {value}
            </div>
            {subtitle && (
              <div
                style={{
                  fontSize: "0.75rem",
                  color: "var(--color-text-muted)",
                  marginTop: "0.25rem",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                title={subtitle}
              >
                {subtitle}
              </div>
            )}
          </>
        )}
      </CardBody>
    </Card>

  );
};
