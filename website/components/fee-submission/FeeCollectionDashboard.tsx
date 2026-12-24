"use client";

import React, { useState, useEffect, useCallback, forwardRef, useImperativeHandle } from "react";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/LoadingState";
import { FeeCollectionDrilldownModal } from "@/components/fee-submission/FeeCollectionDrilldownModal";
import { getFeeCollectionDashboard, getAvailableClasses, getStudents } from "@/lib/api";
import { FeeCollectionDashboardMetrics } from "@/types/dashboard";
import {
  Coins,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Receipt,
  Users,
  CheckCircle2,
  Clock,
  RefreshCw,
  Calendar,
  Layers,
  ArrowUpRight,
  Filter,
  DollarSign,
  Tag,
  CreditCard,
} from "lucide-react";

export interface FeeCollectionDashboardRef {
  refresh: () => Promise<void>;
}

export interface FeeCollectionDashboardProps {
  onSelectStudentForPayment?: (studentId: number) => void;
}

const MONTHS = [
  { value: "1", label: "January" },
  { value: "2", label: "February" },
  { value: "3", label: "March" },
  { value: "4", label: "April" },
  { value: "5", label: "May" },
  { value: "6", label: "June" },
  { value: "7", label: "July" },
  { value: "8", label: "August" },
  { value: "9", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];

const YEARS = [
  { value: "2024", label: "2024" },
  { value: "2025", label: "2025" },
  { value: "2026", label: "2026" },
  { value: "2027", label: "2027" },
  { value: "2028", label: "2028" },
  { value: "2029", label: "2029" },
  { value: "2030", label: "2030" },
];

export const FeeCollectionDashboard = forwardRef<FeeCollectionDashboardRef, FeeCollectionDashboardProps>(
  (props, ref) => {
    const currentDate = new Date();
    const [selectedYear, setSelectedYear] = useState<number>(2026);
    const [selectedMonth, setSelectedMonth] = useState<number>(currentDate.getMonth() + 1);
    const [selectedClass, setSelectedClass] = useState<string>("All");
    const [selectedSection, setSelectedSection] = useState<string>("All");

    const [classList, setClassList] = useState<string[]>([]);
    const [sectionList, setSectionList] = useState<string[]>([]);

    const [metrics, setMetrics] = useState<FeeCollectionDashboardMetrics | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    // Drilldown State
    const [activeDrilldown, setActiveDrilldown] = useState<string | null>(null);

    // Load available classes & sections on mount
    useEffect(() => {
      getAvailableClasses()
        .then((cls) => setClassList(cls))
        .catch(() => {});

      getStudents({ page: 1, page_size: 500, status: "Active" })
        .then((res) => {
          const secSet = new Set<string>();
          res.items.forEach((s) => {
            if (s.section && s.section.trim()) secSet.add(s.section.trim());
          });
          setSectionList(Array.from(secSet).sort());
        })
        .catch(() => {});
    }, []);

    // Fetch Dashboard Metrics
    const fetchMetrics = useCallback(async () => {
      try {
        setIsLoading(true);
        setError(null);
        const res = await getFeeCollectionDashboard({
          year: selectedYear,
          month: selectedMonth,
          class_name: selectedClass,
          section: selectedSection,
        });
        setMetrics(res);
      } catch (err: any) {
        console.error("Failed to load fee collection metrics:", err);
        setError(err?.message || "Unable to load fee collection dashboard.");
      } finally {
        setIsLoading(false);
      }
    }, [selectedYear, selectedMonth, selectedClass, selectedSection]);

    useEffect(() => {
      fetchMetrics();
    }, [fetchMetrics]);

    // Expose refresh handle to parent
    useImperativeHandle(ref, () => ({
      refresh: fetchMetrics,
    }));

    return (
      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-md)",
          padding: "1.25rem",
          boxShadow: "var(--shadow-xs)",
          display: "flex",
          flexDirection: "column",
          gap: "1.25rem",
        }}
      >
        {/* Dashboard Top Header & Controls */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "1rem",
            borderBottom: "1px solid var(--color-border)",
            paddingBottom: "1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "8px",
                backgroundColor: "var(--color-primary-light, #EFF6FF)",
                color: "var(--color-primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Coins size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: "1.15rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                Fee Collection Dashboard
              </h2>
              <p style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)", margin: 0 }}>
                Live financial position, collection rate, and student payment status for <strong>{metrics?.billing_period || "Current Month"}</strong>.
              </p>
            </div>
          </div>

          {/* Filter Dropdowns */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            {/* Month */}
            <div style={{ width: "130px" }}>
              <Select
                value={String(selectedMonth)}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                options={MONTHS}
              />
            </div>

            {/* Year */}
            <div style={{ width: "95px" }}>
              <Select
                value={String(selectedYear)}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                options={YEARS}
              />
            </div>

            {/* Class Filter */}
            <div style={{ width: "130px" }}>
              <Select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                options={[
                  { value: "All", label: "All Classes" },
                  ...classList.map((c) => ({ value: c, label: c })),
                ]}
              />
            </div>

            {/* Section Filter */}
            {sectionList.length > 0 && (
              <div style={{ width: "110px" }}>
                <Select
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value)}
                  options={[
                    { value: "All", label: "All Sec" },
                    ...sectionList.map((s) => ({ value: s, label: `Sec ${s}` })),
                  ]}
                />
              </div>
            )}

            {/* Manual Refresh Button */}
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw size={14} className={isLoading ? "spin" : ""} />}
              onClick={fetchMetrics}
              disabled={isLoading}
              title="Refresh Dashboard"
            >
              Refresh
            </Button>
          </div>
        </div>

        {/* Loading State */}
        {isLoading && !metrics ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "0.875rem" }}>
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} height="80px" borderRadius="8px" />
            ))}
          </div>
        ) : error ? (
          <div
            style={{
              padding: "1.5rem",
              borderRadius: "8px",
              backgroundColor: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#DC2626",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "0.85rem",
            }}
          >
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={fetchMetrics}>
              Retry
            </Button>
          </div>
        ) : metrics ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            
            {/* ── SECTION 1: FINANCIAL SUMMARY CARDS ── */}
            <div>
              <div
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  color: "var(--color-text-secondary)",
                  marginBottom: "0.5rem",
                }}
              >
                Financial Summary
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                  gap: "0.75rem",
                }}
              >
                {/* 1. Expected Fees */}
                <div
                  onClick={() => setActiveDrilldown("expected")}
                  style={{
                    backgroundColor: "#F8FAFC",
                    border: "1px solid var(--color-border)",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-blue-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
                      EXPECTED FEES
                    </span>
                    <ArrowUpRight size={13} color="var(--color-text-secondary)" />
                  </div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#1E293B", marginTop: "0.2rem" }}>
                    {metrics.formatted_expected_fees}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", marginTop: "0.1rem" }}>
                    {metrics.total_vouchers} vouchers billed
                  </div>
                </div>

                {/* 2. Collected */}
                <div
                  onClick={() => setActiveDrilldown("collected")}
                  style={{
                    backgroundColor: "#F0FDF4",
                    border: "1px solid #BBF7D0",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-green-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "#166534" }}>
                      COLLECTED
                    </span>
                    <ArrowUpRight size={13} color="#166534" />
                  </div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#15803D", marginTop: "0.2rem" }}>
                    {metrics.formatted_collected}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "#166534", marginTop: "0.1rem" }}>
                    Received this month
                  </div>
                </div>

                {/* 3. Remaining */}
                <div
                  onClick={() => setActiveDrilldown("remaining")}
                  style={{
                    backgroundColor: metrics.remaining > 0 ? "#FEF2F2" : "#F8FAFC",
                    border: metrics.remaining > 0 ? "1px solid #FECACA" : "1px solid var(--color-border)",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-red-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: metrics.remaining > 0 ? "#991B1B" : "var(--color-text-secondary)" }}>
                      REMAINING
                    </span>
                    <ArrowUpRight size={13} color={metrics.remaining > 0 ? "#991B1B" : "var(--color-text-secondary)"} />
                  </div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 800, color: metrics.remaining > 0 ? "#DC2626" : "#1E293B", marginTop: "0.2rem" }}>
                    {metrics.formatted_remaining}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: metrics.remaining > 0 ? "#991B1B" : "var(--color-text-secondary)", marginTop: "0.1rem" }}>
                    Outstanding balance
                  </div>
                </div>

                {/* 4. Penalties */}
                <div
                  onClick={() => setActiveDrilldown("penalties")}
                  style={{
                    backgroundColor: "#FFFBEB",
                    border: "1px solid #FDE68A",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-amber-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "#92400E" }}>
                      PENALTIES
                    </span>
                    <ArrowUpRight size={13} color="#92400E" />
                  </div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#D97706", marginTop: "0.2rem" }}>
                    {metrics.formatted_penalties}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "#92400E", marginTop: "0.1rem" }}>
                    Late fees charged
                  </div>
                </div>

                {/* 5. Concessions */}
                <div
                  onClick={() => setActiveDrilldown("concessions")}
                  style={{
                    backgroundColor: "#F0FDF4",
                    border: "1px solid #BBF7D0",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-green-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "#166534" }}>
                      CONCESSIONS
                    </span>
                    <ArrowUpRight size={13} color="#166534" />
                  </div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#16A34A", marginTop: "0.2rem" }}>
                    {metrics.formatted_concessions}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "#166534", marginTop: "0.1rem" }}>
                    Discounts applied
                  </div>
                </div>

                {/* 6. Expenses */}
                <div
                  onClick={() => setActiveDrilldown("expenses")}
                  style={{
                    backgroundColor: "#FDF2F8",
                    border: "1px solid #FBCFE8",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-pink-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "#9D174D" }}>
                      EXPENSES
                    </span>
                    <ArrowUpRight size={13} color="#9D174D" />
                  </div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#DB2777", marginTop: "0.2rem" }}>
                    {metrics.formatted_expenses}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "#9D174D", marginTop: "0.1rem" }}>
                    Operational costs
                  </div>
                </div>

                {/* 7. Net Revenue */}
                <div
                  style={{
                    backgroundColor: metrics.net_revenue >= 0 ? "#EFF6FF" : "#FEF2F2",
                    border: metrics.net_revenue >= 0 ? "1px solid #BFDBFE" : "1px solid #FECACA",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: metrics.net_revenue >= 0 ? "#1E40AF" : "#991B1B" }}>
                      NET REVENUE
                    </span>
                    {metrics.net_revenue >= 0 ? (
                      <TrendingUp size={14} color="#1D4ED8" />
                    ) : (
                      <TrendingDown size={14} color="#DC2626" />
                    )}
                  </div>
                  <div style={{ fontSize: "1.2rem", fontWeight: 800, color: metrics.net_revenue >= 0 ? "#1D4ED8" : "#DC2626", marginTop: "0.2rem" }}>
                    {metrics.formatted_net_revenue}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: metrics.net_revenue >= 0 ? "#1E40AF" : "#991B1B", marginTop: "0.1rem" }}>
                    Collected − Expenses
                  </div>
                </div>
              </div>
            </div>

            {/* ── SECTION 2: STUDENT PAYMENT STATUS CARDS ── */}
            <div>
              <div
                style={{
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  color: "var(--color-text-secondary)",
                  marginBottom: "0.5rem",
                }}
              >
                Student Payment Status
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                  gap: "0.75rem",
                }}
              >
                {/* Total Students */}
                <div
                  onClick={() => setActiveDrilldown("total_students")}
                  style={{
                    backgroundColor: "#FFFFFF",
                    border: "1px solid var(--color-border)",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-blue-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
                      TOTAL STUDENTS
                    </span>
                    <Users size={14} color="var(--color-text-secondary)" />
                  </div>
                  <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "var(--color-text)", marginTop: "0.2rem" }}>
                    {metrics.total_students}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", marginTop: "0.1rem" }}>
                    {metrics.total_vouchers} vouchers generated
                  </div>
                </div>

                {/* Paid */}
                <div
                  onClick={() => setActiveDrilldown("paid")}
                  style={{
                    backgroundColor: "#F0FDF4",
                    border: "1px solid #BBF7D0",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-green-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "#166534" }}>
                      PAID
                    </span>
                    <CheckCircle2 size={14} color="#166534" />
                  </div>
                  <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "#15803D", marginTop: "0.2rem" }}>
                    {metrics.paid_students}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "#166534", marginTop: "0.1rem" }}>
                    {metrics.total_vouchers > 0
                      ? `${Math.round((metrics.paid_students / metrics.total_vouchers) * 100)}% completed`
                      : "0% completed"}
                  </div>
                </div>

                {/* Partially Paid */}
                <div
                  onClick={() => setActiveDrilldown("partially_paid")}
                  style={{
                    backgroundColor: "#FFFBEB",
                    border: "1px solid #FDE68A",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-amber-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: "#92400E" }}>
                      PARTIALLY PAID
                    </span>
                    <Clock size={14} color="#92400E" />
                  </div>
                  <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "#D97706", marginTop: "0.2rem" }}>
                    {metrics.partially_paid_students}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "#92400E", marginTop: "0.1rem" }}>
                    Partial balances pending
                  </div>
                </div>

                {/* Unpaid */}
                <div
                  onClick={() => setActiveDrilldown("unpaid")}
                  style={{
                    backgroundColor: metrics.unpaid_students > 0 ? "#FEF2F2" : "#F8FAFC",
                    border: metrics.unpaid_students > 0 ? "1px solid #FECACA" : "1px solid var(--color-border)",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  className="hover:border-red-400 hover:shadow-xs"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: "0.72rem", fontWeight: 600, color: metrics.unpaid_students > 0 ? "#991B1B" : "var(--color-text-secondary)" }}>
                      UNPAID
                    </span>
                    <AlertTriangle size={14} color={metrics.unpaid_students > 0 ? "#991B1B" : "var(--color-text-secondary)"} />
                  </div>
                  <div style={{ fontSize: "1.3rem", fontWeight: 800, color: metrics.unpaid_students > 0 ? "#DC2626" : "var(--color-text)", marginTop: "0.2rem" }}>
                    {metrics.unpaid_students}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: metrics.unpaid_students > 0 ? "#991B1B" : "var(--color-text-secondary)", marginTop: "0.1rem" }}>
                    Zero payment recorded
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Drilldown Modal */}
        <FeeCollectionDrilldownModal
          isOpen={Boolean(activeDrilldown)}
          onClose={() => setActiveDrilldown(null)}
          drilldownType={activeDrilldown}
          year={selectedYear}
          month={selectedMonth}
          className={selectedClass}
          section={selectedSection}
        />
      </div>
    );
  }
);

FeeCollectionDashboard.displayName = "FeeCollectionDashboard";
