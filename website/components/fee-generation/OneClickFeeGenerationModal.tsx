"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import {
  previewFeeGeneration,
  executeFeeGeneration,
  getStudents,
  getAvailableClasses,
} from "@/lib/api";
import {
  FeeGenerationPreviewRequest,
  FeeGenerationPreviewResponse,
  FeeGenerationSummaryResponse,
  FeeGenerationStudentPreviewItem,
} from "@/types/monthly_fee";
import { Student } from "@/types/student";
import {
  Sparkles,
  Users,
  Clock,
  Coins,
  AlertTriangle,
  CheckCircle2,
  Search,
  Filter,
  ArrowRight,
  ShieldCheck,
  Calendar,
  Layers,
  X,
  FileCheck,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface OneClickFeeGenerationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (summary: FeeGenerationSummaryResponse) => void;
  availableClasses?: string[];
}

type FilterScope = "full_school" | "class" | "section" | "selected_students";
type StudentTabFilter = "all" | "to_generate" | "already_generated";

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

export const OneClickFeeGenerationModal: React.FC<OneClickFeeGenerationModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  availableClasses: initialClasses = [],
}) => {
  const { tl , tlf } = useLanguage();
  const { success, error: toastError, info } = useToast();

  const currentDate = new Date();
  const [selectedYear, setSelectedYear] = useState<string>("2026");
  const [selectedMonth, setSelectedMonth] = useState<string>(String(currentDate.getMonth() + 1));
  const [dueDate, setDueDate] = useState<string>(() => {
    // 10th of this month, or a week ahead if that is already past.
    const tenth = new Date(currentDate.getFullYear(),
      currentDate.getMonth(), 10);
    const due = tenth > currentDate
      ? tenth
      : new Date(currentDate.getTime() + 7 * 24 * 60 * 60 * 1000);
    return due.toISOString().slice(0, 10);
  });

  // Filter Scope States
  const [filterScope, setFilterScope] = useState<FilterScope>("full_school");
  const [selectedClass, setSelectedClass] = useState<string>("All");
  const [selectedSection, setSelectedSection] = useState<string>("All");
  const [classList, setClassList] = useState<string[]>(initialClasses);

  // Student Roster Selection (for selected_students filter)
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [studentSearchQuery, setStudentSearchQuery] = useState<string>("");

  // Preview Data State
  const [preview, setPreview] = useState<FeeGenerationPreviewResponse | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Preview Table Tab & Search
  const [tableSearch, setTableSearch] = useState<string>("");
  const [tabFilter, setTabFilter] = useState<StudentTabFilter>("all");

  // Execution & Progress States
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [progressCount, setProgressCount] = useState<number>(0);
  const [progressTotal, setProgressTotal] = useState<number>(0);
  const [generationResult, setGenerationResult] = useState<FeeGenerationSummaryResponse | null>(null);

  // Keep picker in sync when parent classes arrive after mount.
  useEffect(() => {
    if (initialClasses.length) {
      setClassList((prev) =>
        Array.from(new Set([...prev, ...initialClasses])));
    }
  }, [initialClasses]);

  // Load Classes & Active Students on Open
  useEffect(() => {
    if (isOpen) {
      getAvailableClasses()
        .then((cls) => setClassList((prev) =>
          Array.from(new Set([...prev, ...cls]))))
        .catch(() => {});

      getStudents({ page: 1, page_size: 500, status: "Active" })
        .then((res) => {
          setAllStudents(res.items);
          const fromStudents = res.items
            .map((s) => s.class_name).filter(Boolean);
          if (fromStudents.length) {
            setClassList((prev) =>
              Array.from(new Set([...prev, ...fromStudents])));
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  // Handle Date Sync
  const handleMonthChange = (month: string) => {
    setSelectedMonth(month);
    setDueDate(`${selectedYear}-${month.padStart(2, "0")}-10`);
    setGenerationResult(null);
  };

  const handleYearChange = (year: string) => {
    setSelectedYear(year);
    setDueDate(`${year}-${selectedMonth.padStart(2, "0")}-10`);
    setGenerationResult(null);
  };

  // Available Sections for Selected Class
  const availableSections = useMemo(() => {
    if (!selectedClass || selectedClass === "All") return [];
    const secSet = new Set<string>();
    allStudents
      .filter((s) => s.class_name === selectedClass && s.section)
      .forEach((s) => secSet.add(s.section!));
    return Array.from(secSet).sort();
  }, [allStudents, selectedClass]);

  // Fetch Live Preview from Database
  const loadPreview = useCallback(async () => {
    if (!isOpen) return;
    setIsPreviewLoading(true);
    setPreviewError(null);

    try {
      const payload: FeeGenerationPreviewRequest = {
        billing_year: Number(selectedYear),
        billing_month: Number(selectedMonth),
        class_name: filterScope === "full_school" ? "All" : selectedClass,
        section: filterScope === "section" ? selectedSection : "All",
        student_ids: filterScope === "selected_students" ? selectedStudentIds : undefined,
        due_date: dueDate,
      };

      const res = await previewFeeGeneration(payload);
      setPreview(res);
    } catch (err: any) {
      console.error("Preview load failed:", err);
      setPreviewError(err?.message || "Failed to calculate fee preview.");
    } finally {
      setIsPreviewLoading(false);
    }
  }, [isOpen, selectedYear, selectedMonth, filterScope, selectedClass, selectedSection, selectedStudentIds, dueDate]);

  // Auto-refresh preview when filters change
  useEffect(() => {
    if (isOpen) {
      loadPreview();
    }
  }, [isOpen, selectedYear, selectedMonth, filterScope, selectedClass, selectedSection, selectedStudentIds.length, loadPreview]);

  // Filtered Student Preview Items for the Table
  const displayedStudents = useMemo(() => {
    if (!preview?.student_items) return [];
    let items = preview.student_items;

    if (tabFilter === "to_generate") {
      items = items.filter((s) => !s.already_generated);
    } else if (tabFilter === "already_generated") {
      items = items.filter((s) => s.already_generated);
    }

    if (tableSearch.trim()) {
      const q = tableSearch.toLowerCase().trim();
      items = items.filter(
        (s) =>
          s.student_name.toLowerCase().includes(q) ||
          s.student_id_code.toLowerCase().includes(q) ||
          s.class_name.toLowerCase().includes(q) ||
          (s.section && s.section.toLowerCase().includes(q)) ||
          s.father_name.toLowerCase().includes(q)
      );
    }

    return items;
  }, [preview?.student_items, tabFilter, tableSearch]);

  // Execute Fee Generation with Progress Simulation
  const handleExecuteGeneration = async () => {
    if (!preview || preview.to_generate <= 0 || isGenerating) return;

    setIsGenerating(true);
    const targetTotal = preview.to_generate;
    setProgressTotal(targetTotal);
    setProgressCount(1);

    // Progress animation interval
    const progressTimer = setInterval(() => {
      setProgressCount((prev) => {
        if (prev < targetTotal - 1) {
          return prev + Math.max(1, Math.floor((targetTotal - prev) / 4));
        }
        return prev;
      });
    }, 150);

    try {
      const payload = {
        billing_year: Number(selectedYear),
        billing_month: Number(selectedMonth),
        class_name: filterScope === "full_school" ? tl("All") : selectedClass,
        section: filterScope === "section" ? selectedSection : tl("All"),
        student_ids: filterScope === "selected_students" ? selectedStudentIds : undefined,
        due_date: dueDate,
        remarks: `One-Click Fee Generation for ${preview.billing_period}`,
      };

      const summary = await executeFeeGeneration(payload);
      clearInterval(progressTimer);
      setProgressCount(targetTotal);

      setGenerationResult(summary);
      success(
        tl("Monthly Fees Generated"),
        tlf("Successfully generated {0} fee vouchers for {1}.", summary.fees_generated, summary.billing_period)
      );

      if (onSuccess) {
        onSuccess(summary);
      }
    } catch (err: any) {
      clearInterval(progressTimer);
      console.error("Monthly fee generation execution error:", err);
      toastError(tl("Generation Failed"), err?.message || tl("An error occurred during fee generation."));
      setPreviewError(err?.message || tl("Generation failed. Please check your inputs."));
    } finally {
      setIsGenerating(false);
    }
  };

  // Close modal and reset state
  const handleClose = () => {
    if (isGenerating) return;
    setGenerationResult(null);
    setPreview(null);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title=""
      maxWidth="850px"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", marginTop: "-0.5rem" }}>
        
        {/* Modal Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid var(--color-border)",
            paddingBottom: "1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "10px",
                backgroundColor: "var(--color-primary-light, #EFF6FF)",
                color: "var(--color-primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 2px 4px rgba(37, 99, 235, 0.15)",
              }}
            >
              <Sparkles size={24} />
            </div>
            <div>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
                {tl("Generate Monthly Fees")} </h2>
              <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: 0 }}>
                {tl("Calculate and generate monthly fee vouchers in one action with automatic duplicate protection and dues carry-forward.")} </p>
            </div>
          </div>

          <Badge variant="info">
            {tl("One-Click Generation")} </Badge>
        </div>

        {/* ── SUCCESS RESULT SCREEN ── */}
        {generationResult ? (
          <div
            style={{
              padding: "2rem",
              borderRadius: "12px",
              backgroundColor: "#F0FDF4",
              border: "1px solid #BBF7D0",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: "1.25rem",
            }}
          >
            <div
              style={{
                width: "60px",
                height: "60px",
                borderRadius: "50%",
                backgroundColor: "#22C55E",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "0 4px 12px rgba(34, 197, 94, 0.3)",
              }}
            >
              <CheckCircle2 size={36} />
            </div>

            <div>
              <h3 style={{ fontSize: "1.35rem", fontWeight: 700, color: "#166534", margin: "0 0 0.5rem 0" }}>
                {tl("Monthly Fees Generated Successfully")} </h3>
              <p style={{ fontSize: "0.9rem", color: "#15803D", maxWidth: "500px", margin: 0 }}>{tl("All eligible student fee vouchers for")}{' '}<strong>{generationResult.billing_period}</strong>{' '}{tl("have been created and committed to the school financial ledger.")}</p>
            </div>

            {/* Metrics Breakdown */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                gap: "1rem",
                width: "100%",
                maxWidth: "600px",
                marginTop: "0.5rem",
              }}
            >
              <div style={{ backgroundColor: "#FFFFFF", padding: "1rem", borderRadius: "8px", border: "1px solid #DCFCE7", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
                <div style={{ fontSize: "0.75rem", color: "#166534", fontWeight: 600 }}>{tl("FEES GENERATED")}</div>
                <div style={{ fontSize: "1.5rem", fontWeight: 800, color: "#15803D" }}>
                  {generationResult.fees_generated}
                </div>
              </div>

              <div style={{ backgroundColor: "#FFFFFF", padding: "1rem", borderRadius: "8px", border: "1px solid #DCFCE7", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
                <div style={{ fontSize: "0.75rem", color: "#166534", fontWeight: 600 }}>{tl("DUPLICATES PREVENTED")}</div>
                <div style={{ fontSize: "1.5rem", fontWeight: 800, color: "#D97706" }}>
                  {generationResult.already_existed}
                </div>
              </div>

              <div style={{ backgroundColor: "#FFFFFF", padding: "1rem", borderRadius: "8px", border: "1px solid #DCFCE7", boxShadow: "0 1px 3px rgba(0,0,0,0.05)" }}>
                <div style={{ fontSize: "0.75rem", color: "#166534", fontWeight: 600 }}>{tl("TOTAL DUE AMOUNT")}</div>
                <div style={{ fontSize: "1.2rem", fontWeight: 800, color: "#1E3A8A" }}>
                  {generationResult.formatted_total_due}
                </div>
              </div>
            </div>

            {/* Action Done Button */}
            <Button
              variant="primary"
              size="lg"
              onClick={handleClose}
              style={{ minWidth: "160px", marginTop: "1rem", fontWeight: 600 }}
            >
              {tl("Done")} </Button>
          </div>
        ) : (
          <>
            {/* ── FILTER & MONTH SELECTION BAR ── */}
            <div
              style={{
                backgroundColor: "var(--color-surface, #F8FAFC)",
                border: "1px solid var(--color-border)",
                borderRadius: "10px",
                padding: "1rem",
                display: "flex",
                flexDirection: "column",
                gap: "1rem",
              }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                  gap: "0.875rem",
                  alignItems: "end",
                }}
              >
                {/* Billing Month */}
                <Select
                  label={tl("Billing Month")}
                  value={selectedMonth}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  options={MONTHS}
                  disabled={isGenerating}
                />

                {/* Billing Year */}
                <Select
                  label={tl("Billing Year")}
                  value={selectedYear}
                  onChange={(e) => handleYearChange(e.target.value)}
                  options={YEARS}
                  disabled={isGenerating}
                />

                {/* Due Date */}
                <Input
                  label={tl("Payment Due Date")}
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  disabled={isGenerating}
                />

                {/* Filter Scope */}
                <Select
                  label={tl("Filter Scope")}
                  value={filterScope}
                  onChange={(e) => setFilterScope(e.target.value as FilterScope)}
                  options={[
                    { value: "full_school", label: tl("Full School (All Classes)") },
                    { value: "class", label: tl("By Class") },
                    { value: "section", label: tl("By Section") },
                    { value: "selected_students", label: tl("Selected Students") },
                  ]}
                  disabled={isGenerating}
                />
              </div>

              {/* Secondary Filter Row */}
              {(filterScope === "class" || filterScope === "section") && (
                <div style={{ display: "flex", gap: "0.875rem", flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: "180px" }}>
                    <Select
                      label={tl("Select Class")}
                      value={selectedClass}
                      onChange={(e) => {
                        setSelectedClass(e.target.value);
                        setSelectedSection("All");
                      }}
                      options={[
                        { value: "All", label: tl("All Classes") },
                        ...classList.map((c) => ({ value: c, label: c })),
                      ]}
                      disabled={isGenerating}
                    />
                  </div>

                  {filterScope === "section" && (
                    <div style={{ flex: 1, minWidth: "180px" }}>
                      <Select
                        label={tl("Select Section")}
                        value={selectedSection}
                        onChange={(e) => setSelectedSection(e.target.value)}
                        options={[
                          { value: "All", label: tl("All Sections") },
                          ...availableSections.map((s) => ({ value: s, label: tlf("Section {0}", s) })),
                        ]}
                        disabled={isGenerating}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ── LIVE PREVIEW SUMMARY CARDS ── */}
            {preview && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                
                {/* 6 Key Summary Cards */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                    gap: "0.75rem",
                  }}
                >
                  {/* Total In Scope */}
                  <div style={{ backgroundColor: "#FFFFFF", padding: "0.75rem", borderRadius: "8px", border: "1px solid var(--color-border)" }}>
                    <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", fontWeight: 600 }}>{tl("STUDENTS")}</div>
                    <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)" }}>
                      {preview.students_eligible}
                    </div>
                  </div>

                  {/* Already Generated */}
                  <div style={{ backgroundColor: preview.already_generated > 0 ? "#FEF3C7" : "#FFFFFF", padding: "0.75rem", borderRadius: "8px", border: "1px solid #FCD34D" }}>
                    <div style={{ fontSize: "0.7rem", color: "#92400E", fontWeight: 600 }}>{tl("ALREADY GENERATED")}</div>
                    <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#B45309" }}>
                      {preview.already_generated} <span style={{ fontSize: "0.75rem", fontWeight: 500 }}>{tl("(Skipped)")}</span>
                    </div>
                  </div>

                  {/* To Generate */}
                  <div style={{ backgroundColor: "#EFF6FF", padding: "0.75rem", borderRadius: "8px", border: "1px solid #BFDBFE" }}>
                    <div style={{ fontSize: "0.7rem", color: "#1E40AF", fontWeight: 600 }}>{tl("TO GENERATE")}</div>
                    <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1D4ED8" }}>
                      {preview.to_generate}
                    </div>
                  </div>

                  {/* Previous Dues */}
                  <div style={{ backgroundColor: "#FFFFFF", padding: "0.75rem", borderRadius: "8px", border: "1px solid var(--color-border)" }}>
                    <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", fontWeight: 600 }}>{tl("PREVIOUS DUES")}</div>
                    <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#DC2626" }}>
                      {preview.with_previous_dues || 0}
                    </div>
                  </div>

                  {/* Penalty */}
                  <div style={{ backgroundColor: "#FFFFFF", padding: "0.75rem", borderRadius: "8px", border: "1px solid var(--color-border)" }}>
                    <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", fontWeight: 600 }}>{tl("PENALTY")}</div>
                    <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#EA580C" }}>
                      {preview.with_penalty || 0}
                    </div>
                  </div>

                  {/* Concessions */}
                  <div style={{ backgroundColor: "#FFFFFF", padding: "0.75rem", borderRadius: "8px", border: "1px solid var(--color-border)" }}>
                    <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", fontWeight: 600 }}>{tl("CONCESSIONS")}</div>
                    <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#16A34A" }}>
                      {preview.with_concession || 0}
                    </div>
                  </div>
                </div>

                {/* Financial Overview Line */}
                <div
                  style={{
                    backgroundColor: "#F8FAFC",
                    border: "1px solid #E2E8F0",
                    borderRadius: "8px",
                    padding: "0.75rem 1rem",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "1rem",
                    fontSize: "0.85rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "1.25rem", flexWrap: "wrap" }}>
                    <span><strong>{tl("Current Fees:")}</strong> {preview.formatted_estimated_current}</span>
                    <span><strong>{tl("Arrears / Dues:")}</strong> {preview.formatted_estimated_arrears}</span>
                    {preview.formatted_estimated_late_fee && preview.formatted_estimated_late_fee !== "Rs. 0" && (
                      <span><strong>{tl("Late Penalties:")}</strong> {preview.formatted_estimated_late_fee}</span>
                    )}
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#1E3A8A" }}>
                    {tl("Estimated Total:")} {preview.formatted_estimated_total}
                  </div>
                </div>
              </div>
            )}

            {/* ── STUDENT PREVIEW TABLE ── */}
            <div
              style={{
                backgroundColor: "#FFFFFF",
                border: "1px solid var(--color-border)",
                borderRadius: "10px",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
              }}
            >
              {/* Table Controls */}
              <div
                style={{
                  padding: "0.75rem 1rem",
                  backgroundColor: "#F8FAFC",
                  borderBottom: "1px solid var(--color-border)",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "0.75rem",
                }}
              >
                {/* Tab Filter Toggles */}
                <div style={{ display: "flex", gap: "0.35rem" }}>
                  <button
                    type="button"
                    onClick={() => setTabFilter("all")}
                    style={{
                      padding: "0.3rem 0.75rem",
                      borderRadius: "6px",
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      border: "none",
                      cursor: "pointer",
                      backgroundColor: tabFilter === "all" ? "var(--color-primary)" : "transparent",
                      color: tabFilter === "all" ? "#FFFFFF" : "var(--color-text-secondary)",
                    }}
                  >{tl("All (")}{preview?.student_items?.length || 0})
                  </button>

                  <button
                    type="button"
                    onClick={() => setTabFilter("to_generate")}
                    style={{
                      padding: "0.3rem 0.75rem",
                      borderRadius: "6px",
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      border: "none",
                      cursor: "pointer",
                      backgroundColor: tabFilter === "to_generate" ? "#2563EB" : "transparent",
                      color: tabFilter === "to_generate" ? "#FFFFFF" : "var(--color-text-secondary)",
                    }}
                  >{tl("To Generate (")}{preview?.to_generate || 0})
                  </button>

                  <button
                    type="button"
                    onClick={() => setTabFilter("already_generated")}
                    style={{
                      padding: "0.3rem 0.75rem",
                      borderRadius: "6px",
                      fontSize: "0.78rem",
                      fontWeight: 600,
                      border: "none",
                      cursor: "pointer",
                      backgroundColor: tabFilter === "already_generated" ? "#D97706" : "transparent",
                      color: tabFilter === "already_generated" ? "#FFFFFF" : "var(--color-text-secondary)",
                    }}
                  >{tl("Already Generated (")}{preview?.already_generated || 0})
                  </button>
                </div>

                {/* Search Box */}
                <div style={{ position: "relative", minWidth: "220px" }}>
                  <Search
                    size={14}
                    style={{
                      position: "absolute",
                      left: "10px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "var(--color-text-secondary)",
                    }}
                  />
                  <input
                    type="text"
                    placeholder={tl("Search student, ID, class...")}
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.35rem 0.75rem 0.35rem 2rem",
                      borderRadius: "6px",
                      border: "1px solid var(--color-border)",
                      fontSize: "0.8rem",
                      outline: "none",
                    }}
                  />
                </div>
              </div>

              {/* Table Data */}
              <div style={{ maxHeight: "240px", overflowY: "auto" }}>
                {isPreviewLoading ? (
                  <div style={{ padding: "2rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
                    <RefreshCw size={20} className="spin" style={{ margin: "0 auto 0.5rem auto" }} />
                    {tl("Calculating fee preview from database...")} </div>
                ) : displayedStudents.length === 0 ? (
                  <div style={{ padding: "2rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
                    {tl("No students match the active filter criteria.")} </div>
                ) : (
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
                    <thead>
                      <tr style={{ backgroundColor: "#F1F5F9", color: "var(--color-text-secondary)", textAlign: "left" }}>
                        <th style={{ padding: "8px 12px", fontWeight: 600 }}>{tl("Student")}</th>
                        <th style={{ padding: "8px 12px", fontWeight: 600 }}>{tl("Class")}</th>
                        <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>{tl("Monthly Fee")}</th>
                        <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>{tl("Previous Dues")}</th>
                        <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>{tl("Penalty")}</th>
                        <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>{tl("Concession")}</th>
                        <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>{tl("Total")}</th>
                        <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "center" }}>{tl("Status")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedStudents.map((s) => (
                        <tr
                          key={s.student_id}
                          style={{
                            borderBottom: "1px solid #F1F5F9",
                            backgroundColor: s.already_generated ? "#FFFDF5" : "#FFFFFF",
                          }}
                        >
                          <td style={{ padding: "8px 12px" }}>
                            <div style={{ fontWeight: 600, color: "var(--color-text)" }}>{s.student_name}</div>
                            <div style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)" }}>{s.student_id_code}</div>
                          </td>
                          <td style={{ padding: "8px 12px" }}>
                            {s.class_name} {s.section && s.section !== "—" ? `- ${s.section}` : ""}
                          </td>
                          <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600 }}>{tl("Rs.")}{' '}{s.monthly_fee.toLocaleString()}
                          </td>
                          <td style={{ padding: "8px 12px", textAlign: "right", color: s.previous_dues > 0 ? "#DC2626" : "inherit" }}>{tl("Rs.")}{' '}{s.previous_dues.toLocaleString()}
                          </td>
                          <td style={{ padding: "8px 12px", textAlign: "right", color: s.penalty > 0 ? "#EA580C" : "inherit" }}>{tl("Rs.")}{' '}{s.penalty.toLocaleString()}
                          </td>
                          <td style={{ padding: "8px 12px", textAlign: "right", color: s.concession > 0 ? "#16A34A" : "inherit" }}>{tl("Rs.")}{' '}{s.concession.toLocaleString()}
                          </td>
                          <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, color: "#1E3A8A" }}>{tl("Rs.")}{' '}{s.total.toLocaleString()}
                          </td>
                          <td style={{ padding: "8px 12px", textAlign: "center" }}>
                            {s.already_generated ? (
                              <Badge variant="warning">{tl("Already Generated")}</Badge>
                            ) : (
                              <Badge variant="success">{tl("Ready")}</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* ── GENERATING PROGRESS STATE ── */}
            {isGenerating && (
              <div
                style={{
                  padding: "1rem 1.25rem",
                  borderRadius: "8px",
                  backgroundColor: "#EFF6FF",
                  border: "1px solid #BFDBFE",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.85rem", fontWeight: 600, color: "#1E40AF" }}>
                  <span>{tl("Generating monthly fees...")}</span>
                  <span>{progressCount} / {progressTotal}</span>
                </div>
                <div style={{ width: "100%", height: "8px", borderRadius: "4px", backgroundColor: "#DBEAFE", overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${progressTotal > 0 ? Math.round((progressCount / progressTotal) * 100) : 10}%`,
                      height: "100%",
                      backgroundColor: "#2563EB",
                      transition: "width 0.15s ease",
                    }}
                  />
                </div>
              </div>
            )}

            {/* ── ACTION CONFIRMATION FOOTER ── */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                borderTop: "1px solid var(--color-border)",
                paddingTop: "1rem",
                gap: "1rem",
              }}
            >
              <div style={{ fontSize: "0.9rem", color: "var(--color-text)" }}>
                {preview ? (
                  <span>
                    <strong>{preview.to_generate}</strong>{' '}{tl("fees will be generated for")}{' '}<strong>{preview.billing_period}</strong>.
                    {preview.already_generated > 0 && (
                      <span style={{ color: "#D97706", marginLeft: "6px" }}>
                        ({preview.already_generated}{' '}{tl("existing vouchers will be skipped).")}</span>
                    )}
                  </span>
                ) : (
                  <span>{tl("Select month and parameters above to preview.")}</span>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={handleClose}
                  disabled={isGenerating}
                >
                  {tl("Cancel")} </Button>

                <Button
                  variant="primary"
                  size="md"
                  icon={<Sparkles size={16} />}
                  onClick={handleExecuteGeneration}
                  disabled={!preview || preview.to_generate === 0 || isGenerating || isPreviewLoading}
                  style={{
                    fontWeight: 700,
                    boxShadow: "0 2px 4px rgba(37, 99, 235, 0.2)",
                  }}
                >
                  {isGenerating ? tl("Generating...") : tlf("Generate Fees ({0})", preview?.to_generate || 0)}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
