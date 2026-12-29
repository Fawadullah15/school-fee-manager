"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { FeeStatusBreakdown } from "@/components/dashboard/FeeStatusBreakdown";
import { RecentPaymentsTable } from "@/components/dashboard/RecentPaymentsTable";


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
  Wallet,
  CalendarCheck2,
  CalendarOff,
  UserPlus,
} from "lucide-react";

export default function DashboardPage() {
  const [period, setPeriod] = useState<PeriodFilter>("this_month");
  const [summaryData, setSummaryData] = useState<DashboardSummaryData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const { isAuthenticated } = useAuth();
  const { t, language , tl} = useLanguage();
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
        setGlobalError(err?.message || tl("Unable to load dashboard data. Please try again."));
        toastError(tl("Dashboard Sync Error"), tl("Could not fetch current fee metrics from backend."));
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

  const PERIODS: { value: PeriodFilter; label: string }[] = [
    { value: "today", label: t("today") },
    { value: "this_week", label: t("thisWeek") },
    { value: "this_month", label: t("thisMonth") },
    { value: "last_month", label: t("lastMonth") },
    { value: "this_year", label: t("thisAcademicYear") },
    { value: "all_time", label: t("allTime") },
  ];

  return (
    <AppShell>
      <div className="dashboard-stack">
        
        {/* Dashboard Header Bar */}
        <div className="card page-header-card dashboard-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
              <h1 style={{ fontSize: "clamp(1.4rem, 2.4vw, 1.85rem)", fontWeight: 800, letterSpacing: "-0.03em" }}>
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
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap", minWidth: 0 }}>
            
            {/* Period pill tabs (black active) */}
            <div className="pill-tabs" role="tablist" aria-label={tl("Period")}>
              {PERIODS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={period === opt.value}
                  className={`pill-tab${period === opt.value ? " active" : ""}`}
                  onClick={() => setPeriod(opt.value)}
                >
                  {tl(opt.label)}
                </button>
              ))}
            </div>

            {/* Refresh Button */}
            <Button
              variant="outline"
              size="md"
              icon={<RefreshCw size={14} className={isLoading ? "spin-animate" : ""} />}
              onClick={() => fetchDashboard(period)}
              disabled={isLoading}
              title={tl("Refresh dashboard metrics")}
              aria-label={t("refresh")}
            >
              {t("refresh")}
            </Button>

          </div>
        </div>

        {/* ── R3 Admin home: money + today strip (existing summary data,
            quick actions only — no new API, no route changes) ── */}
        <section className="card" style={{ padding: "1.1rem 1.25rem" }} aria-label={tl("Today at school")}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap", marginBottom: "0.9rem" }}>
            <h2 style={{ fontSize: "1.05rem" }}>
              {language === "ur" ? "آج اسکول میں" : tl("Today at school")}
            </h2>
            <span style={{ fontSize: "0.82rem", color: "var(--color-text-secondary)", fontWeight: 600 }}>
              {language === "ur" ? "جمع شدہ" : tl("Collected")}:{" "}
              <strong style={{ color: "var(--color-text)" }}>{summaryData?.collected?.formatted_value || tl("Rs. 0")}</strong>
              {" · "}
              {language === "ur" ? "بقایا" : tl("Remaining dues")}:{" "}
              <strong style={{ color: "var(--color-text)" }}>{summaryData?.remaining?.formatted_value || tl("Rs. 0")}</strong>
              {" · "}
              {language === "ur" ? "آج کی ادائیگیاں" : tl("Payments today")}:{" "}
              <strong style={{ color: "var(--color-text)" }}>
                {(summaryData?.recent_payments || []).filter(
                  (p) => p.date?.slice(0, 10) === new Date().toISOString().slice(0, 10),
                ).length}
              </strong>
            </span>
          </div>
          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
            <Link href="/fee-submission" className="btn btn-primary">
              <Wallet size={16} aria-hidden="true" />
              {language === "ur" ? "فیس وصول کریں" : tl("Collect fee")}
            </Link>
            <Link href="/attendance" className="btn btn-secondary">
              <CalendarCheck2 size={16} aria-hidden="true" />
              {language === "ur" ? "حاضری" : tl("Attendance")}
            </Link>
            <Link href="/leave" className="btn btn-secondary">
              <CalendarOff size={16} aria-hidden="true" />
              {language === "ur" ? "چھٹی کی درخواستیں" : tl("Leave requests")}
            </Link>
            <Link href="/admissions" className="btn btn-secondary">
              <UserPlus size={16} aria-hidden="true" />
              {language === "ur" ? "داخلے" : tl("Admissions")}
            </Link>
            <Link href="/dues" className="btn btn-outline">
              <Clock size={16} aria-hidden="true" />
              {language === "ur" ? "بقایاجات" : tl("Dues")}
            </Link>
          </div>
        </section>

        {/* ── 8 Summary Metric Cards (2 Rows of 4 Cards) ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.1rem" }}>
          
          {/* Row 1: Student Base, Expected Fees, Collected, Remaining */}
          <div className="stat-grid">
            
            {/* Card 1: Total Students */}
            <MetricCard
              title={language === "ur" ? t("totalStudents") : (summaryData?.total_students?.label || t("totalStudents"))}
              value={summaryData?.total_students.formatted_value || "0"}
              subtitle={summaryData?.total_students.period_label || t("activeStudents")}
              trend={summaryData?.total_students.trend_label}
              icon={<Users size={19} />}
              iconBg="var(--pastel-blue-bg)"
              iconColor="var(--pastel-blue-text)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 2: Expected Fees */}
            <MetricCard
              title={language === "ur" ? t("expectedFees") : (summaryData?.expected_fees?.label || t("expectedFees"))}
              value={summaryData?.expected_fees?.formatted_value || tl("Rs. 0")}
              subtitle={summaryData?.expected_fees?.period_label || summaryData?.period_display_name}
              trend={summaryData?.expected_fees?.trend_label}
              icon={<FileText size={19} />}
              iconBg="var(--pastel-lavender-bg)"
              iconColor="var(--pastel-lavender-text)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 3: Collected */}
            <MetricCard
              title={language === "ur" ? t("collected") : (summaryData?.collected?.label || t("collected"))}
              value={summaryData?.collected?.formatted_value || tl("Rs. 0")}
              subtitle={summaryData?.collected?.period_label || summaryData?.period_display_name}
              trend={summaryData?.collected?.trend_label}
              icon={<CreditCard size={19} />}
              iconBg="var(--pastel-green-bg)"
              iconColor="var(--pastel-green-text)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 4: Remaining */}
            <MetricCard
              title={language === "ur" ? t("remaining") : (summaryData?.remaining?.label || t("remaining"))}
              value={summaryData?.remaining?.formatted_value || tl("Rs. 0")}
              subtitle={summaryData?.remaining?.period_label || t("outstandingDues")}
              trend={summaryData?.remaining?.trend_label}
              icon={<Clock size={19} />}
              iconBg="var(--pastel-amber-bg)"
              iconColor="var(--pastel-amber-text)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

          </div>

          {/* Row 2: Penalties, Concessions, Expenses, Net Revenue */}
          <div className="stat-grid">
            
            {/* Card 5: Penalties */}
            <MetricCard
              title={language === "ur" ? t("penalties") : (summaryData?.penalties?.label || t("penalties"))}
              value={summaryData?.penalties?.formatted_value || tl("Rs. 0")}
              subtitle={summaryData?.penalties?.period_label || t("lateFees")}
              trend={summaryData?.penalties?.trend_label}
              icon={<ShieldAlert size={19} />}
              iconBg="var(--pastel-pink-bg)"
              iconColor="var(--pastel-pink-text)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 6: Concessions */}
            <MetricCard
              title={language === "ur" ? t("concessions") : (summaryData?.concessions?.label || t("concessions"))}
              value={summaryData?.concessions?.formatted_value || tl("Rs. 0")}
              subtitle={summaryData?.concessions?.period_label || t("feeDiscounts")}
              trend={summaryData?.concessions?.trend_label}
              icon={<Percent size={19} />}
              iconBg="var(--pastel-lavender-bg)"
              iconColor="var(--pastel-lavender-text)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 7: Expenses */}
            <MetricCard
              title={language === "ur" ? t("expenses") : (summaryData?.expenses?.label || t("expenses"))}
              value={summaryData?.expenses?.formatted_value || tl("Rs. 0")}
              subtitle={summaryData?.expenses?.period_label || summaryData?.period_display_name}
              trend={summaryData?.expenses?.trend_label}
              icon={<Receipt size={19} />}
              iconBg="var(--pastel-pink-bg)"
              iconColor="var(--pastel-pink-text)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

            {/* Card 8: Net Revenue */}
            <MetricCard
              title={language === "ur" ? t("netRevenue") : (summaryData?.net_revenue?.label || t("netRevenue"))}
              value={summaryData?.net_revenue?.formatted_value || tl("Rs. 0")}
              subtitle={summaryData?.net_revenue?.period_label || t("collectedMinusExpenses")}
              trend={summaryData?.net_revenue?.trend_label}
              icon={<TrendingUp size={19} />}
              iconBg="var(--pastel-mint-bg)"
              iconColor="var(--pastel-mint-text)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

          </div>

        </div>

        {/* ── Fee Status Distribution & Recent Payments ── */}

        <div className="dashboard-split">
          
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

