"use client";

import React from "react";
import { Card } from "@/components/ui/Card";
import { formatCurrency } from "@/lib/formatters";
import {
  TrendingDown,
  TrendingUp,
  Calendar,
  Wallet,
  DollarSign,
  Scale,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

interface ExpenseSummaryCardsProps {
  totalExpenses: number;
  thisMonthExpenses: number;
  totalRevenue: number;
  netRevenue: number;
  filteredCount: number;
}

export const ExpenseSummaryCards: React.FC<ExpenseSummaryCardsProps> = ({
  totalExpenses,
  thisMonthExpenses,
  totalRevenue,
  netRevenue,
  filteredCount,
}) => {
  const { tl } = useLanguage();
  const isNetPositive = netRevenue >= 0;

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: "1rem",
        marginBottom: "1.25rem",
      }}
    >
      {/* 1. Total Filtered Expenses */}
      <Card>
        <div style={{ padding: "1.15rem 1.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>{tl("Total Expenses (")}{filteredCount})
            </span>
            <div
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "#FEE2E2",
                color: "#DC2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <TrendingDown size={17} />
            </div>
          </div>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#DC2626", letterSpacing: "-0.02em" }}>
            {formatCurrency(totalExpenses)}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
            {tl("Recorded in selected period")} </div>
        </div>
      </Card>

      {/* 2. This Month's Expenses */}
      <Card>
        <div style={{ padding: "1.15rem 1.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
              {tl("This Month's Expenses")} </span>
            <div
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "#FEF3C7",
                color: "#D97706",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Calendar size={17} />
            </div>
          </div>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#D97706", letterSpacing: "-0.02em" }}>
            {formatCurrency(thisMonthExpenses)}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
            {tl("Current calendar month")} </div>
        </div>
      </Card>

      {/* 3. Total Fee Revenue */}
      <Card>
        <div style={{ padding: "1.15rem 1.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
              {tl("Fee Revenue Collected")} </span>
            <div
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "#DCFCE7",
                color: "#16A34A",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <TrendingUp size={17} />
            </div>
          </div>
          <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "#16A34A", letterSpacing: "-0.02em" }}>
            {formatCurrency(totalRevenue)}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
            {tl("Total non-reversed collections")} </div>
        </div>
      </Card>

      {/* 4. Net Revenue (Revenue - Expenses) */}
      <Card>
        <div style={{ padding: "1.15rem 1.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
              {tl("Net School Revenue")} </span>
            <div
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: isNetPositive ? "rgba(37, 99, 235, 0.1)" : "#FEE2E2",
                color: isNetPositive ? "var(--color-primary)" : "#DC2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Scale size={17} />
            </div>
          </div>
          <div
            style={{
              fontSize: "1.45rem",
              fontWeight: 800,
              color: isNetPositive ? "var(--color-primary)" : "#DC2626",
              letterSpacing: "-0.02em",
            }}
          >
            {formatCurrency(netRevenue)}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>{tl("Revenue (")}{formatCurrency(totalRevenue)}{tl(") - Expenses (")}{formatCurrency(totalExpenses)})
          </div>
        </div>
      </Card>
    </div>
  );
};
