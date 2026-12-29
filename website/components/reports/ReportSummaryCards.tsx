"use client";

import React from "react";
import { ReportSummaryMetrics } from "@/types/reports";
import { Skeleton } from "@/components/ui/LoadingState";
import { DollarSign, CreditCard, TrendingUp, Layers, Percent } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface ReportSummaryCardsProps {
  metrics: ReportSummaryMetrics | null;
  isLoading?: boolean;
}

export const ReportSummaryCards: React.FC<ReportSummaryCardsProps> = ({
  metrics,
  isLoading = false,
}) => {
  const { tl } = useLanguage();
  if (isLoading) {
    return (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            style={{
              padding: "1.25rem",
              backgroundColor: "#FFFFFF",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-border)",
            }}
          >
            <Skeleton width="40%" height="16px" />
            <div style={{ marginTop: "0.75rem" }}>
              <Skeleton width="70%" height="28px" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (!metrics) return null;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
      {/* 1. Total Collected */}
      <div
        style={{
          padding: "1.25rem",
          backgroundColor: "#FFFFFF",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
          boxShadow: "var(--shadow-xs)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
            {tl("Total Collections")} </span>
          <div
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "var(--radius-xs)",
              backgroundColor: "#F0FDF4",
              color: "#16A34A",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DollarSign size={16} />
          </div>
        </div>
        <div style={{ marginTop: "0.5rem" }}>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#16A34A", letterSpacing: "-0.02em" }}>
            {metrics.formatted_total_collected}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>{tl("Actual money collected in")}{' '}{metrics.period_label}
          </div>
        </div>
      </div>

      {/* 2. Number of Payments */}
      <div
        style={{
          padding: "1.25rem",
          backgroundColor: "#FFFFFF",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
          boxShadow: "var(--shadow-xs)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
            {tl("Recorded Receipts")} </span>
          <div
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "var(--radius-xs)",
              backgroundColor: "var(--color-secondary)",
              color: "var(--color-primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <CreditCard size={16} />
          </div>
        </div>
        <div style={{ marginTop: "0.5rem" }}>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "var(--color-text)", letterSpacing: "-0.02em" }}>
            {metrics.total_payments_count} <span style={{ fontSize: "0.875rem", fontWeight: 500, color: "var(--color-text-secondary)" }}>{tl("payments")}</span>
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
            {tl("Valid transactions (excluding reversals)")} </div>
        </div>
      </div>

      {/* 3. Average Payment */}
      <div
        style={{
          padding: "1.25rem",
          backgroundColor: "#FFFFFF",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
          boxShadow: "var(--shadow-xs)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
            {tl("Average Transaction")} </span>
          <div
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "var(--radius-xs)",
              backgroundColor: "#F1F5F9",
              color: "#475569",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <TrendingUp size={16} />
          </div>
        </div>
        <div style={{ marginTop: "0.5rem" }}>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "var(--color-text)", letterSpacing: "-0.02em" }}>
            {metrics.formatted_average_payment}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
            {tl("Average collected per voucher receipt")} </div>
        </div>
      </div>

      {/* 4. Collection Rate % */}
      <div
        style={{
          padding: "1.25rem",
          backgroundColor: "#FFFFFF",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
          boxShadow: "var(--shadow-xs)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
            {tl("Collection Efficiency")} </span>
          <div
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "var(--radius-xs)",
              backgroundColor: "#FFFBEB",
              color: "#D97706",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Percent size={16} />
          </div>
        </div>
        <div style={{ marginTop: "0.5rem" }}>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#D97706", letterSpacing: "-0.02em" }}>
            {metrics.collection_rate_percentage}%
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
            {tl("Billed:")} {metrics.formatted_total_fees_generated}
          </div>
        </div>
      </div>
    </div>
  );
};
