import React from "react";
import { useLanguage } from "@/lib/i18n-context";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/LoadingState";
import { formatCurrency } from "@/lib/formatters";
import { FeeStatusBreakdownData } from "@/types/dashboard";
import { PieChart, CheckCircle2, AlertTriangle, AlertCircle, RefreshCw } from "lucide-react";

export interface FeeStatusBreakdownProps {
  feeStatus?: FeeStatusBreakdownData;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export const FeeStatusBreakdown: React.FC<FeeStatusBreakdownProps> = ({
  feeStatus,
  isLoading = false,
  error = null,
  onRetry,
}) => {
  const { t } = useLanguage();
  const paidPct = feeStatus?.paid_percentage || 0;
  const partialPct = feeStatus?.partial_percentage || 0;
  const unpaidPct = feeStatus?.unpaid_percentage || 0;
  const hasData = (feeStatus?.total_billed_amount || 0) > 0;

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <PieChart size={18} color="var(--color-primary)" />
            <span>{t("feeStatusDistribution")}</span>
          </div>
        }
        subtitle="Current billing cycle collection progress"
        action={
          error ? (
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
              <span>{t("retry")}</span>
            </button>
          ) : (
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
              Total: {formatCurrency(feeStatus?.total_billed_amount || 0)}
            </span>
          )
        }
      />
      <CardBody>
        {isLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <Skeleton width="100%" height="16px" borderRadius="8px" />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem" }}>
              <Skeleton height="50px" />
              <Skeleton height="50px" />
              <Skeleton height="50px" />
            </div>
          </div>
        ) : error ? (
          <div style={{ padding: "1.5rem", textAlign: "center", backgroundColor: "var(--color-error-light)", borderRadius: "var(--radius-sm)" }}>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-error)", marginBottom: "0.75rem" }}>
              Unable to load fee distribution metrics.
            </p>
            {onRetry && (
              <button
                onClick={onRetry}
                style={{
                  fontSize: "0.75rem",
                  color: "var(--color-primary)",
                  fontWeight: 600,
                }}
              >
                Try Again
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            
            {/* Horizontal Progress Bar */}
            <div
              style={{
                width: "100%",
                height: "16px",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                display: "flex",
                overflow: "hidden",
              }}
            >
              {hasData ? (
                <>
                  <div
                    style={{
                      width: `${paidPct}%`,
                      backgroundColor: "var(--color-success)",
                      transition: "width 0.4s ease",
                    }}
                    title={`Paid: ${paidPct}%`}
                  />
                  <div
                    style={{
                      width: `${partialPct}%`,
                      backgroundColor: "var(--color-warning)",
                      transition: "width 0.4s ease",
                    }}
                    title={`Partially Paid: ${partialPct}%`}
                  />
                  <div
                    style={{
                      width: `${unpaidPct}%`,
                      backgroundColor: "var(--color-error)",
                      transition: "width 0.4s ease",
                    }}
                    title={`Unpaid: ${unpaidPct}%`}
                  />
                </>
              ) : (
                <div
                  style={{
                    width: "100%",
                    backgroundColor: "var(--color-border)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "0.65rem",
                    color: "var(--color-text-muted)",
                  }}
                >
                  No billing cycle generated yet
                </div>
              )}
            </div>

            {/* 3 Status Detail Cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem" }}>
              
              {/* Paid */}
              <div
                style={{
                  padding: "0.75rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-success-light)",
                  border: "1px solid var(--color-success-border)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                  <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-success)", display: "flex", alignItems: "center", gap: "0.25rem" }}>
                    <CheckCircle2 size={12} />
                    <span>{t("paid")}</span>
                  </span>
                  <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--color-success)" }}>
                    {paidPct}%
                  </span>
                </div>
                <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {formatCurrency(feeStatus?.paid_amount || 0)}
                </div>
                <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {feeStatus?.paid_count || 0} students
                </div>
              </div>

              {/* Partial */}
              <div
                style={{
                  padding: "0.75rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-warning-light)",
                  border: "1px solid var(--color-warning-border)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                  <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-warning)", display: "flex", alignItems: "center", gap: "0.25rem" }}>
                    <AlertTriangle size={12} />
                    <span>{t("partial")}</span>
                  </span>
                  <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--color-warning)" }}>
                    {partialPct}%
                  </span>
                </div>
                <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {formatCurrency(feeStatus?.partial_amount || 0)}
                </div>
                <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {feeStatus?.partial_count || 0} students
                </div>
              </div>

              {/* Unpaid */}
              <div
                style={{
                  padding: "0.75rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-error-light)",
                  border: "1px solid var(--color-error-border)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                  <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-error)", display: "flex", alignItems: "center", gap: "0.25rem" }}>
                    <AlertCircle size={12} />
                    <span>{t("unpaid")}</span>
                  </span>
                  <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--color-error)" }}>
                    {unpaidPct}%
                  </span>
                </div>
                <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {formatCurrency(feeStatus?.unpaid_amount || 0)}
                </div>
                <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {feeStatus?.unpaid_count || 0} students
                </div>
              </div>

            </div>

          </div>
        )}
      </CardBody>
    </Card>
  );
};
