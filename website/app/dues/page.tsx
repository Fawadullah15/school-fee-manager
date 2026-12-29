"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { DuesMetricCards } from "@/components/dues/DuesMetricCards";
import { AgingBreakdownCard } from "@/components/dues/AgingBreakdownCard";
import { StudentDuesTable } from "@/components/dues/StudentDuesTable";
import { ClassDuesSummaryTable } from "@/components/dues/ClassDuesSummaryTable";
import { StudentDuesDetailModal } from "@/components/dues/StudentDuesDetailModal";
import { PrintableDuesReport } from "@/components/dues/PrintableDuesReport";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getDuesSummary,
  getStudentDues,
  getClassDuesSummary,
  getAvailableClasses,
  getSchoolProfile,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import {
  DuesSummaryData,
  StudentDuesItem,
  ClassDuesSummaryItem,
  DuesFilterParams,
} from "@/types/dues";
import {
  AlertCircle,
  Users,
  Layers,
  Download,
  Printer,
  RefreshCw,
} from "lucide-react";

type DuesTab = "students" | "classes";

export default function OutstandingDuesPage() {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const { t , tl, tlf } = useLanguage();
  const [activeTab, setActiveTab] = useState<DuesTab>("students");

  // Summary Data State
  const [summary, setSummary] = useState<DuesSummaryData | null>(null);
  const [isSummaryLoading, setIsSummaryLoading] = useState<boolean>(true);

  // Student Dues List State
  const [students, setStudents] = useState<StudentDuesItem[]>([]);
  const [totalStudents, setTotalStudents] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [filters, setFilters] = useState<DuesFilterParams>({
    search: "",
    class_name: "All",
    aging_bracket: "All",
    status: "All",
    sort_by: "highest_outstanding",
    page: 1,
    page_size: 50,
  });
  const [isStudentsLoading, setIsStudentsLoading] = useState<boolean>(false);
  const debouncedSearch = useDebouncedValue(filters.search || "", 300);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);

  // Class Summary State
  const [classItems, setClassItems] = useState<ClassDuesSummaryItem[]>([]);
  const [isClassLoading, setIsClassLoading] = useState<boolean>(false);

  // School Profile Branding State
  const [schoolName, setSchoolName] = useState<string>("");

  // Detail Modal State
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);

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
        console.warn("Could not load dynamic school profile for dues:", err);
      });
  }, [isAuthenticated]);

  // Load summary and classes on mount
  const fetchSummary = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsSummaryLoading(true);
      const data = await getDuesSummary();
      setSummary(data);
    } catch (err: any) {
      console.error(tl("Failed to load dues summary:"), err);
      toastError(tl("Error"), err?.message || tl("Failed to load dues summary."));
    } finally {
      setIsSummaryLoading(false);
    }
  }, [toastError, isAuthenticated]);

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
      fetchProfile();
      fetchSummary();
      fetchClassesList();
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
  }, [fetchProfile, fetchSummary, fetchClassesList, isAuthenticated]);

  // Load student dues list
  const fetchStudentDues = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsStudentsLoading(true);
      const res = await getStudentDues({ ...filters, search: debouncedSearch });
      setStudents(res.items);
      setTotalStudents(res.total);
      setPage(res.page);
      setTotalPages(res.total_pages);
    } catch (err: any) {
      console.error(tl("Failed to load student dues:"), err);
      toastError(tl("Error"), err?.message || tl("Failed to load student dues list."));
    } finally {
      setIsStudentsLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, filters.class_name, filters.aging_bracket, filters.status, filters.sort_by, filters.page, filters.page_size, toastError, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated && activeTab === "students") {
      fetchStudentDues();
    }
  }, [activeTab, fetchStudentDues, isAuthenticated]);

  // Load class dues summary
  const fetchClassDues = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsClassLoading(true);
      const res = await getClassDuesSummary();
      setClassItems(res.items);
    } catch (err: any) {
      console.error(tl("Failed to load class dues:"), err);
      toastError(tl("Error"), err?.message || tl("Failed to load class summary."));
    } finally {
      setIsClassLoading(false);
    }
  }, [toastError, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated && activeTab === "classes") {
      fetchClassDues();
    }
  }, [activeTab, fetchClassDues, isAuthenticated]);


  // Handle aging filter click from chart
  const handleSelectAgingBracket = (bracketLabel: string) => {
    if (filters.aging_bracket === bracketLabel) {
      setFilters((prev) => ({ ...prev, aging_bracket: "All", page: 1 }));
    } else {
      setFilters((prev) => ({ ...prev, aging_bracket: bracketLabel, page: 1 }));
      if (activeTab !== "students") {
        setActiveTab("students");
      }
    }
  };

  // Jump to Record Payment
  const handleRecordPayment = (student: StudentDuesItem) => {
    router.push(`/payments?student_id=${student.student_id}`);
  };

  // {t("exportCsv")}
  const handleExportCSV = () => {
    if (students.length === 0) {
      toastError(tl("Export Failed"), tl("No student records match the current filter."));
      return;
    }

    const headers = [
      "Student ID",
      "Student Name",
      "Class",
      "Father Name",
      "Guardian Phone",
      "Status",
      "Total Charges (PKR)",
      "Total Paid (PKR)",
      "Outstanding Dues (PKR)",
      "Oldest Due Date",
      "Aging Bracket",
      "Age in Days",
    ];

    const rows = students.map((s) => [
      `"${s.student_id_code}"`,
      `"${s.student_name}"`,
      `"${s.class_name}"`,
      `"${s.father_name}"`,
      `"${s.guardian_phone}"`,
      `"${s.status}"`,
      s.total_charges,
      s.total_paid,
      s.outstanding_balance,
      `"${s.oldest_due_date || ""}"`,
      `"${s.aging_bracket}"`,
      s.age_in_days,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `student_outstanding_dues_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    success(tl("Export Complete"), tlf("Exported {0} student records to CSV.", students.length));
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
              {t("duesTracking")}
            </h1>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", margin: 0 }}>
              {tl("Real-time administrative visibility into student debt, aging distribution, and class-wise dues concentration.")} </p>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <Button
              variant="outline"
              size="md"
              icon={<RefreshCw size={14} />}
              onClick={() => {
                fetchSummary();
                if (activeTab === "students") fetchStudentDues();
                if (activeTab === "classes") fetchClassDues();
              }}
            >{t("refresh")}</Button>

            <Button
              variant="outline"
              size="md"
              icon={<Download size={14} />}
              onClick={handleExportCSV}
            >
              {t("exportCsv")}
            </Button>

            <Button
              variant="primary"
              size="md"
              icon={<Printer size={14} />}
              onClick={handlePrint}
            >
              {t("printReport")}
            </Button>
          </div>
        </div>

        {/* Top Metric Cards */}
        <DuesMetricCards summary={summary} isLoading={isSummaryLoading} />

        {/* Overdue Aging Visual Breakdown */}
        {summary && summary.aging_breakdown && (
          <AgingBreakdownCard
            agingItems={summary.aging_breakdown}
            selectedBracket={filters.aging_bracket}
            onSelectBracket={handleSelectAgingBracket}
          />
        )}

        {/* Tab Toggle Navigation */}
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
            onClick={() => setActiveTab("students")}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: activeTab === "students" ? "var(--color-primary)" : "transparent",
              color: activeTab === "students" ? "#FFFFFF" : "var(--color-text-secondary)",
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
            <Users size={15} />
            <span>{t("studentDuesList")} ({totalStudents})</span>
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
            <span>{t("classWiseSummary")} ({classItems.length})</span>
          </button>
        </div>

        {/* Tab Canvas Content */}
        {activeTab === "students" && (
          <StudentDuesTable
            students={students}
            total={totalStudents}
            page={page}
            totalPages={totalPages}
            availableClasses={availableClasses}
            filters={filters}
            onFilterChange={setFilters}
            onViewDetails={(s) => {
              setSelectedStudentId(s.student_id);
              setIsDetailModalOpen(true);
            }}
            onRecordPayment={handleRecordPayment}
            isLoading={isStudentsLoading}
          />
        )}

        {activeTab === "classes" && (
          <ClassDuesSummaryTable
            classes={classItems}
            overallOutstanding={summary ? summary.formatted_total_outstanding : tl("Rs. 0")}
            isLoading={isClassLoading}
          />
        )}

        {/* Student Dues Detail Modal */}
        <StudentDuesDetailModal
          studentId={selectedStudentId}
          isOpen={isDetailModalOpen}
          onClose={() => {
            setIsDetailModalOpen(false);
            setSelectedStudentId(null);
          }}
          onRecordPayment={(sId) => {
            router.push(`/payments?student_id=${sId}`);
          }}
        />

        {/* Hidden Printable Sheet (Rendered during @media print) */}
        <div id="printable-dues-section" style={{ display: "none" }}>
          <PrintableDuesReport summary={summary} students={students} schoolName={schoolName} />
        </div>

      </div>
    </AppShell>
  );
}
