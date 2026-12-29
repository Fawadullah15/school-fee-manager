"use client";

import React from "react";
import { useLanguage } from "@/lib/i18n-context";
import { DuesSummaryData } from "@/types/dues";
import { Skeleton } from "@/components/ui/LoadingState";
import { AlertCircle, Users, Clock, ArrowUpRight, CheckCircle2 } from "lucide-react";

export interface DuesMetricCardsProps {
  summary: DuesSummaryData | null;
  isLoading?: boolean;
}

export const DuesMetricCards: React.FC<DuesMetricCardsProps> = ({
  summary,
  isLoading = false,
}) => {
  const { t , tl} = useLanguage();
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

  if (!summary) return null;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1rem" }}>
      {/* 1. Total Outstanding */}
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
            {t("totalOutstandingDues")}
          </span>
          <div
            style={{
              width: "32px",
              height: "32px",
              borderRadius: "var(--radius-xs)",
              backgroundColor: "#FEF2F2",
              color: "#DC2626",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AlertCircle size={16} />
          </div>
        </div>
        <div style={{ marginTop: "0.5rem" }}>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#DC2626", letterSpacing: "-0.02em" }}>
            {summary.formatted_total_outstanding}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
            {tl("Reconciled across all active & inactive students")} </div>
        </div>
      </div>

      {/* 2. Students With Dues */}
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
            {t("studentsWithDues")}
          </span>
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
            <Users size={16} />
          </div>
        </div>
        <div style={{ marginTop: "0.5rem" }}>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "var(--color-text)", letterSpacing: "-0.02em" }}>
            {summary.students_with_dues_count} <span style={{ fontSize: "0.875rem", fontWeight: 500, color: "var(--color-text-secondary)" }}>{tl("students")}</span>
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
            {tl("Accounts with unpaid or partial balances")} </div>
        </div>
      </div>

      {/* 3. Current vs Prior Arrears */}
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
            {t("priorPeriodArrears")}
          </span>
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
            <ArrowUpRight size={16} />
          </div>
        </div>
        <div style={{ marginTop: "0.5rem" }}>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#D97706", letterSpacing: "-0.02em" }}>
            {summary.formatted_previous_period_arrears}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
            {tl("Current Month:")} {summary.formatted_current_period_outstanding}
          </div>
        </div>
      </div>

      {/* 4. Oldest Overdue Age */}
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
            {t("oldestUnpaidAge")}
          </span>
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
            <Clock size={16} />
          </div>
        </div>
        <div style={{ marginTop: "0.5rem" }}>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "var(--color-text)", letterSpacing: "-0.02em" }}>
            {summary.oldest_overdue_days} <span style={{ fontSize: "0.875rem", fontWeight: 500, color: "var(--color-text-secondary)" }}>{tl("days")}</span>
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
            {tl("From original monthly voucher due date")} </div>
        </div>
      </div>
    </div>
  );
};
