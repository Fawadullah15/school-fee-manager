"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { RecentPaymentsTable } from "@/components/dashboard/RecentPaymentsTable";
import { DemoWelcomeChecklist } from "@/components/dashboard/DemoWelcomeChecklist";


import { Button } from "@/components/ui/Button";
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
    { value: "this_month", label: t("thisMonth") },
    { value: "this_year", label: t("thisAcademicYear") },
  ];

  return (
    <AppShell>
      <div className="dashboard-stack">
        
        {/* Dashboard Header Bar */}
        <div className="card page-header-card dashboard-header">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <h1 style={{ fontSize: "clamp(1.4rem, 2.4vw, 1.85rem)", fontWeight: 800, letterSpacing: "-0.03em" }}>
                {t("feeDashboard")}
              </h1>
            </div>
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

        <DemoWelcomeChecklist />

        {/* ── 8 Summary Metric Cards (2 Rows of 4 Cards) ── */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.1rem" }}>
          
          {/* Row 1: Student Base, Expected Fees, Collected, Remaining */}
          <div className="stat-grid">
            
            {/* Card 1: Total Students */}
            <MetricCard
              title={language === "ur" ? t("totalStudents") : (summaryData?.total_students?.label || t("totalStudents"))}
              value={summaryData?.total_students.formatted_value || "0"}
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
              icon={<Clock size={19} />}
              iconBg="var(--pastel-amber-bg)"
              iconColor="var(--pastel-amber-text)"
              isLoading={isLoading}
              error={globalError}
              onRetry={() => fetchDashboard(period)}
            />

          </div>

        </div>

        {/* ── Fee Status Distribution & Recent Payments ── */}

        <div className="dashboard-split">
          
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

