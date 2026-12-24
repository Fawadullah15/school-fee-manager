"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FeeStatusBreakdown } from "@/components/dashboard/FeeStatusBreakdown";
import { RecentPaymentsTable } from "@/components/dashboard/RecentPaymentsTable";

import { Select } from "@/components/ui/Select";

import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { getDashboardSummary } from "@/lib/api";
import { DashboardSummaryData, PeriodFilter } from "@/types/dashboard";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import {
  Users,
  CreditCard,
  AlertCircle,
  TrendingUp,
  RefreshCw,
  ShieldCheck,
  FileText,
  Clock,
  Percent,
  ShieldAlert,
  Receipt,
} from "lucide-react";

export default function DashboardPage() {
  const [period, setPeriod] = useState<PeriodFilter>("this_month");
  const [summaryData, setSummaryData] = useState<DashboardSummaryData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const { isAuthenticated } = useAuth();
  const { t, language } = useLanguage();
  const { error: toastError } = useToast();

  const fetchDashboard = useCallback(
    async (selectedPeriod: PeriodFilter = period) => {
      if (!isAuthenticated) {
        setIsLoading(false);
        return;
      }
      try {
        setIsLoading(true);
        setGlobalError(null);
        const data = await getDashboardSummary(selectedPeriod);
        setSummaryData(data);
      } catch (err: any) {
        console.error("Dashboard fetch error:", err);
        setGlobalError(err?.message || "Unable to load dashboard data. Please try again.");
        toastError("Dashboard Sync Error", "Could not fetch current fee metrics from backend.");
      } finally {
        setIsLoading(false);
      }
    },
    [period, isAuthenticated, toastError]
  );

  useEffect(() => {
    if (isAuthenticated) {
      fetchDashboard(period);
    }
  }, [fetchDashboard, period, isAuthenticated]);

  const handlePeriodChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newPeriod = e.target.value as PeriodFilter;
    setPeriod(newPeriod);
  };

  return (
    <AppShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        
        {/* Dashboard Header Bar */}
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "1.25rem 1.5rem",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            boxShadow: "var(--shadow-xs)",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
              <h1 style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--color-text)", letterSpacing: "-0.01em" }}>
                {t("feeDashboard")}
              </h1>
              <Badge variant="success" icon={<ShieldCheck size={12} />}>
                {t("schoolActive")}
              </Badge>
            </div>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
              {t("dashboardOverview")}
            </p>
          </div>

          {/* Period Filter & Controls */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            
            {/* Period Dropdown */}
            <div style={{ width: "175px" }}>
              <Select
                value={period}
                onChange={handlePeriodChange}
                options={[
                  { value: "this_month", label: t("thisMonth") },
                  { value: "last_month", label: t("lastMonth") },
                  { value: "this_year", label: t("thisAcademicYear") },
                  { value: "all_time", label: t("allTime") },
                  { value: "today", label: t("today") },
                  { value: "this_week", label: t("thisWeek") },
                ]}
              />
            </div>

            {/* Refresh Button */}
            <Button
              variant="outline"
              size="md"
              icon={<RefreshCw size={14} className={isLoading ? "spin-animate" : ""} />}
              onClick={() => fetchDashboard(period)}
              disabled={isLoading}
              title="Refresh dashboard metrics"
              aria-label={t("refresh")}
            >
              {t("refresh")}
            </Button>

          </div>
        </div>

        {/* ── 8 Summary Metric Cards (2 Rows of 4 Cards) ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          
          {/* Row 1: Student Base, Expected Fees, Collected, Remaining */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "1rem" }}>
            
            {/* Card 1: Total Students */}
            <MetricCard
              title={language === "ur" ? t("totalStudents") : (summaryData?.total_students?.label || t("totalStudents"))}
              value={summaryData?.total_students.formatted_value || "0"}
              subtitle={summaryData?.total_students.period_label || t("activeStudents")}
              trend={summaryData?.total_students.trend_label}
              icon={<Users size={20} />}
              iconBg="var(--color-secondary)"
              iconColor="var(--color-primary)"
              accentBorderColor="var(--color-primary)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 2: Expected Fees */}
            <MetricCard
              title={language === "ur" ? t("expectedFees") : (summaryData?.expected_fees?.label || t("expectedFees"))}
              value={summaryData?.expected_fees?.formatted_value || "Rs. 0"}
              subtitle={summaryData?.expected_fees?.period_label || summaryData?.period_display_name}
              trend={summaryData?.expected_fees?.trend_label}
              icon={<FileText size={20} />}
              iconBg="#E0F2FE"
              iconColor="#0284C7"
              accentBorderColor="#0284C7"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 3: Collected */}
            <MetricCard
              title={language === "ur" ? t("collected") : (summaryData?.collected?.label || t("collected"))}
              value={summaryData?.collected?.formatted_value || "Rs. 0"}
              subtitle={summaryData?.collected?.period_label || summaryData?.period_display_name}
              trend={summaryData?.collected?.trend_label}
              icon={<CreditCard size={20} />}
              iconBg="var(--color-success-light)"
              iconColor="var(--color-success)"
              accentBorderColor="var(--color-success)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 4: Remaining */}
            <MetricCard
              title={language === "ur" ? t("remaining") : (summaryData?.remaining?.label || t("remaining"))}
              value={summaryData?.remaining?.formatted_value || "Rs. 0"}
              subtitle={summaryData?.remaining?.period_label || t("outstandingDues")}
              trend={summaryData?.remaining?.trend_label}
              icon={<Clock size={20} />}
              iconBg="#FEF3C7"
              iconColor="#D97706"
              accentBorderColor="#D97706"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

          </div>

          {/* Row 2: Penalties, Concessions, Expenses, Net Revenue */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "1rem" }}>
            
            {/* Card 5: Penalties */}
            <MetricCard
              title={language === "ur" ? t("penalties") : (summaryData?.penalties?.label || t("penalties"))}
              value={summaryData?.penalties?.formatted_value || "Rs. 0"}
              subtitle={summaryData?.penalties?.period_label || t("lateFees")}
              trend={summaryData?.penalties?.trend_label}
              icon={<ShieldAlert size={20} />}
              iconBg="var(--color-error-light)"
              iconColor="var(--color-error)"
              accentBorderColor="var(--color-error)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 6: Concessions */}
            <MetricCard
              title={language === "ur" ? t("concessions") : (summaryData?.concessions?.label || t("concessions"))}
              value={summaryData?.concessions?.formatted_value || "Rs. 0"}
              subtitle={summaryData?.concessions?.period_label || t("feeDiscounts")}
              trend={summaryData?.concessions?.trend_label}
              icon={<Percent size={20} />}
              iconBg="#F3E8FF"
              iconColor="#9333EA"
              accentBorderColor="#9333EA"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 7: Expenses */}
            <MetricCard
              title={language === "ur" ? t("expenses") : (summaryData?.expenses?.label || t("expenses"))}
              value={summaryData?.expenses?.formatted_value || "Rs. 0"}
              subtitle={summaryData?.expenses?.period_label || summaryData?.period_display_name}
              trend={summaryData?.expenses?.trend_label}
              icon={<Receipt size={20} />}
              iconBg="#FCE7F3"
              iconColor="#DB2777"
              accentBorderColor="#DB2777"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 8: Net Revenue */}
            <MetricCard
              title={language === "ur" ? t("netRevenue") : (summaryData?.net_revenue?.label || t("netRevenue"))}
              value={summaryData?.net_revenue?.formatted_value || "Rs. 0"}
              subtitle={summaryData?.net_revenue?.period_label || t("collectedMinusExpenses")}
              trend={summaryData?.net_revenue?.trend_label}
              icon={<TrendingUp size={20} />}
              iconBg="#D1FAE5"
              iconColor="#047857"
              accentBorderColor="#047857"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

          </div>

        </div>

        {/* ── Fee Status Distribution & Recent Payments ── */}

        <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: "1.25rem", alignItems: "stretch" }}>
          
          {/* Fee Status Breakdown */}
          <FeeStatusBreakdown
            feeStatus={summaryData?.fee_status}
            isLoading={isLoading}
            error={globalError}
            onRetry={() => fetchDashboard(period)}
          />

          {/* Recent Payments Section */}
          <RecentPaymentsTable
            payments={summaryData?.recent_payments}
            isLoading={isLoading}
            error={globalError}
            onRetry={() => fetchDashboard(period)}
          />

        </div>

      </div>
    </AppShell>
  );
}

