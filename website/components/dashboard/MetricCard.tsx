import React from "react";
import { Card, CardBody } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/LoadingState";
import { RefreshCw, AlertCircle } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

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
  accentBorderColor: _accentBorderColor,
}) => {
  const { tl, language } = useLanguage();
  // Backend period labels arrive in English ("December 2026",
  // "Active Students"); in Urdu mode translate word by word so the
  // whole card follows the selected language.
  const localize = (text?: string | null) =>
    !text || language !== "ur" ? text
      : text.split(" ").map((w) => tl(w)).join(" ");
  return (
    <Card style={{ minWidth: 0 }}>
      <CardBody style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "0.875rem" }}>
          <div
            className="icon-badge"
            style={{ backgroundColor: iconBg, color: iconColor }}
            aria-hidden="true"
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
                fontWeight: 600,
                whiteSpace: "nowrap",
              }}
            >
              {localize(trend)}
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
              <span>{tl("Unavailable")}</span>
            </span>
            {onRetry && (
              <button
                onClick={onRetry}
                style={{
                  fontSize: "0.75rem",
                  color: "var(--color-ink)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.25rem",
                  fontWeight: 600,
                }}
              >
                <RefreshCw size={12} />
                <span>{tl("Retry")}</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="stat-number" style={{ marginTop: "0.3rem" }} title={value}>
              <bdi dir="ltr">{value}</bdi>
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
                title={localize(subtitle) || undefined}
              >
                {localize(subtitle)}
              </div>
            )}
          </>
        )}
      </CardBody>
    </Card>

  );
};
