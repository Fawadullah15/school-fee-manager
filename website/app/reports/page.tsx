"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { ReportsFilterBar } from "@/components/reports/ReportsFilterBar";
import { ReportSummaryCards } from "@/components/reports/ReportSummaryCards";
import { CollectionTimelineReport } from "@/components/reports/CollectionTimelineReport";
import { ClassWiseCollectionReport } from "@/components/reports/ClassWiseCollectionReport";
import { FeeStatusReport } from "@/components/reports/FeeStatusReport";
import { FeeHeadCollectionReport } from "@/components/reports/FeeHeadCollectionReport";
import { StudentPaymentHistoryReport } from "@/components/reports/StudentPaymentHistoryReport";
import { PrintableFinancialReport } from "@/components/reports/PrintableFinancialReport";
import { ReceiptModal } from "@/components/receipts/ReceiptModal";
import { Phase2Reports } from "@/components/reports/Phase2Reports";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getFinancialReports,
  getStudentPaymentHistoryReport,
  getAvailableClasses,
  getSchoolProfile,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import {
  FinancialReportsResponse,
  FinancialReportFilterParams,
  StudentPaymentHistoryResponse,
  StudentPaymentHistoryFilterParams,
} from "@/types/reports";
import {
  BarChart3,
  Layers,
  Receipt,
  Download,
  Printer,
  AlertCircle,
  TrendingUp,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

type ReportTab = "summary" | "classes" | "history";

export default function FinancialReportsPage() {
  const { tl , tlf } = useLanguage();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [activeTab, setActiveTab] = useState<ReportTab>("summary");

  // Filter State
  const [filters, setFilters] = useState<FinancialReportFilterParams>({
    preset: "this_month",
    class_name: "All",
  });
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);

  // Financial Report Data
  const [reportData, setReportData] = useState<FinancialReportsResponse | null>(null);
  const [isReportLoading, setIsReportLoading] = useState<boolean>(true);

  // Student Payment History State
  const [historyData, setHistoryData] = useState<StudentPaymentHistoryResponse | null>(null);
  const [historyFilters, setHistoryFilters] = useState<StudentPaymentHistoryFilterParams>({
    search: "",
    class_name: "All",
    page: 1,
    page_size: 50,
  });
  const [isHistoryLoading, setIsHistoryLoading] = useState<boolean>(false);
  const debouncedHistorySearch = useDebouncedValue(historyFilters.search || "", 300);

  // School Profile Branding State
  const [schoolName, setSchoolName] = useState<string>("");

  // Receipt Modal State
  const [selectedReceiptPaymentId, setSelectedReceiptPaymentId] = useState<number | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState<boolean>(false);

  const { success, error: toastError } = useToast();

  // Load dynamic school profile & branding
  const fetchProfile = useCallback(() => {
    if (!isAuthenticated) return;
    getSchoolProfile()
      .then((profile) => {
        if (profile?.school_name) {
          setSchoolName(profile.school_name);
        } else {
          setSchoolName("");
        }
      })
      .catch((err) => {
        console.warn("Could not load dynamic school profile for reports:", err);
      });
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchProfile();
    }

    const handleProfileUpdate = (e?: any) => {
      if (e?.detail) {
        if (e.detail.school_name !== undefined) setSchoolName(e.detail.school_name || "");
      } else {
        fetchProfile();
      }
    };

    window.addEventListener("school-profile-updated", handleProfileUpdate);
    return () => {
      window.removeEventListener("school-profile-updated", handleProfileUpdate);
    };
  }, [fetchProfile, isAuthenticated]);

  // Load available classes
  const fetchClassesList = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const cls = await getAvailableClasses();
      setAvailableClasses(cls);
    } catch (err) {
      console.error(tl("Failed to load classes:"), err);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchClassesList();
    }
  }, [fetchClassesList, isAuthenticated]);

  // Load financial reports
  const fetchReports = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsReportLoading(true);
      const data = await getFinancialReports(filters);
      setReportData(data);
    } catch (err: any) {
      console.error(tl("Failed to load financial reports:"), err);
      toastError(tl("Error"), err?.message || tl("Failed to load financial reports."));
    } finally {
      setIsReportLoading(false);
    }
  }, [filters, toastError, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchReports();
    }
  }, [fetchReports, isAuthenticated]);

  // Load payment history report
  const fetchPaymentHistory = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsHistoryLoading(true);
      const data = await getStudentPaymentHistoryReport({
        ...historyFilters,
        search: debouncedHistorySearch,
        date_from: filters.preset === "custom" ? filters.date_from : undefined,
        date_to: filters.preset === "custom" ? filters.date_to : undefined,
      });
      setHistoryData(data);
    } catch (err: any) {
      console.error(tl("Failed to load payment history:"), err);
      toastError(tl("Error"), err?.message || tl("Failed to load student payment history."));
    } finally {
      setIsHistoryLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedHistorySearch, historyFilters.class_name, historyFilters.page, historyFilters.page_size, filters, toastError, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated && activeTab === "history") {
      fetchPaymentHistory();
    }
  }, [activeTab, fetchPaymentHistory, isAuthenticated]);

  // Handle CSV Export
  const handleExportCSV = () => {
    if (!reportData) return;

    if (activeTab === "history" && historyData) {
      // Export payment history
      if (historyData.items.length === 0) {
        toastError(tl("Export Failed"), tl("No payment records to export."));
        return;
      }
      const headers = ["Receipt #", "Payment Date", "Student Name", "Student ID", "Father Name", "Class", "Amount (PKR)", "Status"];
      const rows = historyData.items.map((i) => [
        `"${i.receipt_number}"`,
        `"${i.payment_date}"`,
        `"${i.student_name}"`,
        `"${i.student_id_code}"`,
        `"${i.father_name}"`,
        `"${i.class_name}"`,
        i.amount,
        `"${i.is_reversed ? tl("Reversed") : tl("Valid")}"`,
      ]);
      const csv = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
      const encoded = encodeURI(csv);
      const a = document.createElement("a");
      a.href = encoded;
      a.download = `student_payments_report_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      success(tl("Export Complete"), tlf("Exported {0} payment records.", historyData.items.length));
    } else {
      // Export class collections
      const headers = ["Class Name", "Students", "Payments Count", "Total Billed (PKR)", "Total Collected (PKR)", "Outstanding (PKR)", "Collection Rate (%)"];
      const rows = reportData.class_collections.map((c) => [
        `"${c.class_name}"`,
        c.student_count,
        c.payments_count,
        c.total_generated,
        c.total_collected,
        c.total_outstanding,
        c.collection_rate,
      ]);
      const csv = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
      const encoded = encodeURI(csv);
      const a = document.createElement("a");
      a.href = encoded;
      a.download = `financial_collections_report_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      success(tl("Export Complete"), tl("Exported financial collection report."));
    }
  };

  const handlePrint = async () => {
    try {
      const profile = await getSchoolProfile();
      if (profile?.school_name) {
        setSchoolName(profile.school_name);
      }
    } catch (err) {
      console.warn("Could not refresh school profile before print:", err);
    }
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  return (
    <AppShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        
        {/* Header Bar */}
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
            <h1 style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--color-text)", letterSpacing: "-0.01em", margin: 0 }}>
              {tl("Institutional Financial & Fee Reports")} </h1>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", margin: 0 }}>
              {tl("Comprehensive revenue intelligence, collection timelines, class-wise performance, and student transaction ledgers.")} </p>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <Button
              variant="outline"
              size="md"
              icon={<AlertCircle size={14} />}
              onClick={() => router.push("/dues")}
            >
              {tl("View Outstanding Dues")} </Button>

            <Button
              variant="outline"
              size="md"
              icon={<Download size={14} />}
              onClick={handleExportCSV}
            >
              {tl("Export CSV")} </Button>

            <Button
              variant="primary"
              size="md"
              icon={<Printer size={14} />}
              onClick={handlePrint}
            >
              {tl("Print Report")} </Button>
          </div>
        </div>

        {/* Global Filter Bar */}
        <ReportsFilterBar
          filters={filters}
          availableClasses={availableClasses}
          onFilterChange={setFilters}
          onRefresh={() => {
            fetchReports();
            if (activeTab === "history") fetchPaymentHistory();
          }}
          isLoading={isReportLoading}
        />

        {/* Top Summary Metrics */}
        <ReportSummaryCards
          metrics={reportData ? reportData.metrics : null}
          isLoading={isReportLoading}
        />

        {/* Tab Switcher */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            borderBottom: "1px solid var(--color-border)",
            paddingBottom: "0.5rem",
          }}
        >
          <button
            onClick={() => setActiveTab("summary")}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: activeTab === "summary" ? "var(--color-primary)" : "transparent",
              color: activeTab === "summary" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              transition: "all 0.15s ease",
            }}
          >
            <TrendingUp size={15} />
            <span>{tl("Executive Summary & Trends")}</span>
          </button>

          <button
            onClick={() => setActiveTab("classes")}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: activeTab === "classes" ? "var(--color-primary)" : "transparent",
              color: activeTab === "classes" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              transition: "all 0.15s ease",
            }}
          >
            <Layers size={15} />
            <span>{tl("Class-wise Collections (")}{reportData?.class_collections.length || 0})</span>
          </button>

          <button
            onClick={() => setActiveTab("history")}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: activeTab === "history" ? "var(--color-primary)" : "transparent",
              color: activeTab === "history" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              transition: "all 0.15s ease",
            }}
          >
            <Receipt size={15} />
            <span>{tl("Student Payment History (")}{historyData?.total || 0})</span>
          </button>
        </div>

        {/* Tab 1: Executive Summary & Trends */}
        {activeTab === "summary" && reportData && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))", gap: "1.5rem" }}>
              <CollectionTimelineReport
                dailyCollections={reportData.daily_collections}
                monthlyCollections={reportData.monthly_collections}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))", gap: "1.5rem" }}>
              <FeeStatusReport feeStatuses={reportData.fee_statuses} />
              <FeeHeadCollectionReport feeHeads={reportData.fee_heads} />
            </div>
          </div>
        )}

        {/* Tab 2: Class-wise Collections */}
        {activeTab === "classes" && reportData && (
          <ClassWiseCollectionReport classCollections={reportData.class_collections} />
        )}

        {/* Tab 3: Student Payment History */}
        {activeTab === "history" && (
          <StudentPaymentHistoryReport
            items={historyData?.items || []}
            total={historyData?.total || 0}
            page={historyData?.page || 1}
            totalPages={historyData?.total_pages || 1}
            totalAmount={historyData?.formatted_total_amount || tl("Rs. 0")}
            filters={historyFilters}
            availableClasses={availableClasses}
            onFilterChange={setHistoryFilters}
            onViewReceipt={(pId) => {
              setSelectedReceiptPaymentId(pId);
              setIsReceiptModalOpen(true);
            }}
            isLoading={isHistoryLoading}
          />
        )}

        {/* Month comparison, class collection %, daily cash summary */}
        <Phase2Reports />

        {/* Receipt Modal Integration */}
        <ReceiptModal
          paymentId={selectedReceiptPaymentId}
          isOpen={isReceiptModalOpen}
          onClose={() => {
            setIsReceiptModalOpen(false);
            setSelectedReceiptPaymentId(null);
          }}
        />

        {/* Hidden Printable Report Sheet (Rendered during @media print) */}
        <div id="printable-reports-section" style={{ display: "none" }}>
          <PrintableFinancialReport report={reportData} schoolName={schoolName} />
        </div>

      </div>
    </AppShell>
  );
}
