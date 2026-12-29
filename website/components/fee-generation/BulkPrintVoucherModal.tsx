"use client";
import { useLanguage } from "@/lib/i18n-context";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import {
  getStudents,
  getAvailableClasses,
  getActiveVoucherTemplate,
  generateCustomVoucherPDF,
  getBillingPeriods,
} from "@/lib/api";
import { printPDFDocument, downloadPDFDocument } from "@/lib/pdf-service";
import { Student } from "@/types/student";
import { VoucherTemplate } from "@/types/voucher_template";
import {
  Printer,
  FileDown,
  Layers,
  Search,
  CheckSquare,
  Square,
  Users,
  Building,
  GraduationCap,
  Sparkles,
  Info,
  AlertCircle,
  CheckCircle2,
  Calendar,
} from "lucide-react";

export type BulkPrintFilterMode =
  | "full_school"
  | "class"
  | "section"
  | "selected_students"
  | "individual_student";

export interface BulkPrintVoucherModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultBillingMonth?: string;
  initialClassName?: string;
}

export const BulkPrintVoucherModal: React.FC<BulkPrintVoucherModalProps> = ({
  isOpen,
  onClose,
  defaultBillingMonth = new Date().toLocaleString("en-GB", { month: "long", year: "numeric" }),
  initialClassName = "All",
}) => {
  const { tl, tlf } = useLanguage();
  const { success, error: toastError, info } = useToast();

  // Primary Controls
  const [filterMode, setFilterMode] = useState<BulkPrintFilterMode>("full_school");
  const [selectedClass, setSelectedClass] = useState<string>(initialClassName);
  const [selectedSection, setSelectedSection] = useState<string>("All");
  const [selectedBillingMonth, setSelectedBillingMonth] = useState<string>(defaultBillingMonth);
  const [vouchersPerPage, setVouchersPerPage] = useState<number>(4);

  // Student Rosters
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState<boolean>(false);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [template, setTemplate] = useState<VoucherTemplate | null>(null);
  const [periods, setPeriods] = useState<any[]>([]);

  // Selected Students mode states
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [studentSearch, setStudentSearch] = useState<string>("");
  const [individualStudentId, setIndividualStudentId] = useState<string>("");

  // Processing state
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processingStatus, setProcessingStatus] = useState<string>("");

  // Load classes, active template, and student roster on open
  useEffect(() => {
    if (isOpen) {
      setIsLoadingStudents(true);
      // allSettled: a template failure must never hide the students.
      Promise.allSettled([
        getAvailableClasses(),
        getActiveVoucherTemplate("default"),
        getStudents({ status: "Active", page_size: 500 }),
        getBillingPeriods(),
      ])
        .then(([classesR, tmplR, studentsR, periodsR]) => {
          if (classesR.status === "fulfilled") setAvailableClasses(classesR.value || []);
          const activeTmpl = tmplR.status === "fulfilled" ? tmplR.value : null;
          setTemplate(activeTmpl);
          if (activeTmpl?.vouchers_per_page && activeTmpl.vouchers_per_page > 0) {
            setVouchersPerPage(activeTmpl.vouchers_per_page);
          }
          if (periodsR.status === "fulfilled") {
            const list = periodsR.value?.periods || [];
            setPeriods(list);
            // Default to the latest month that actually has fees.
            if (periodsR.value?.latest) setSelectedBillingMonth(periodsR.value.latest);
          }
          const list = studentsR.status === "fulfilled" ? (studentsR.value.items || []) : [];
          setAllStudents(list);
          if (list.length > 0) {
            setIndividualStudentId(String(list[0].id));
            setSelectedStudentIds(list.map((s) => s.id));
          }
        })
        .catch((err) => {
          console.error("Failed to load bulk voucher prerequisites:", err);
          toastError(tl("Load Error"), tl("Could not initialize bulk voucher printing data."));
        })
        .finally(() => {
          setIsLoadingStudents(false);
        });
    }
  }, [isOpen, toastError]);

  // Derive unique sections for the selected class
  const availableSections = useMemo(() => {
    if (!selectedClass || selectedClass === "All") {
      const allSecs = Array.from(new Set(allStudents.map((s) => s.section).filter(Boolean))) as string[];
      return allSecs.sort();
    }
    const classSecs = Array.from(
      new Set(
        allStudents
          .filter((s) => s.class_name === selectedClass && s.section)
          .map((s) => s.section)
      )
    ) as string[];
    return classSecs.sort();
  }, [allStudents, selectedClass]);

  // Filter students based on current mode
  const periodStudentIds = useMemo(() => {
    const entry = periods.find((x) => x.billing_period === selectedBillingMonth);
    return entry ? new Set<number>(entry.student_ids || []) : null;
  }, [periods, selectedBillingMonth]);

  const eligibleStudents = useMemo(() => {
    let filtered = allStudents.filter((s) => s.status === "Active");
    // Only students with a generated voucher in the chosen period.
    if (periods.length > 0) {
      filtered = periodStudentIds
        ? filtered.filter((s) => periodStudentIds.has(s.id))
        : [];
    }

    if (filterMode === "full_school") {
      return filtered;
    }

    if (filterMode === "class") {
      if (selectedClass && selectedClass !== "All") {
        filtered = filtered.filter((s) => s.class_name === selectedClass);
      }
      return filtered;
    }

    if (filterMode === "section") {
      if (selectedClass && selectedClass !== "All") {
        filtered = filtered.filter((s) => s.class_name === selectedClass);
      }
      if (selectedSection && selectedSection !== "All") {
        filtered = filtered.filter((s) => s.section === selectedSection);
      }
      return filtered;
    }

    if (filterMode === "selected_students") {
      return filtered.filter((s) => selectedStudentIds.includes(s.id));
    }

    if (filterMode === "individual_student") {
      const targetId = parseInt(individualStudentId, 10);
      return filtered.filter((s) => s.id === targetId);
    }

    return filtered;
  }, [allStudents, filterMode, selectedClass, selectedSection, selectedStudentIds, individualStudentId, periods, periodStudentIds]);

  // Students displayed in the interactive multi-select table
  const multiSelectFilteredStudents = useMemo(() => {
    let list = allStudents.filter((s) => s.status === "Active");
    if (selectedClass && selectedClass !== "All") {
      list = list.filter((s) => s.class_name === selectedClass);
    }
    if (selectedSection && selectedSection !== "All") {
      list = list.filter((s) => s.section === selectedSection);
    }
    if (studentSearch.trim()) {
      const q = studentSearch.toLowerCase();
      list = list.filter(
        (s) =>
          `${s.first_name} ${s.last_name || ""}`.toLowerCase().includes(q) ||
          (s.student_id && s.student_id.toLowerCase().includes(q)) ||
          (s.father_name && s.father_name.toLowerCase().includes(q)) ||
          (s.roll_number && s.roll_number.toLowerCase().includes(q))
      );
    }
    return list;
  }, [allStudents, selectedClass, selectedSection, studentSearch]);

  // Live Summary Calculations
  const totalStudentsCount = eligibleStudents.length;
  const totalVouchersCount = totalStudentsCount;
  const calculatedTotalPages = Math.max(1, Math.ceil(totalVouchersCount / vouchersPerPage));

  // Quick Select All / Deselect All
  const handleSelectAllFiltered = () => {
    const visibleIds = multiSelectFilteredStudents.map((s) => s.id);
    setSelectedStudentIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const handleDeselectAll = () => {
    setSelectedStudentIds([]);
  };

  const toggleStudentSelection = (id: number) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Human-readable filter scope description
  const filterScopeText = useMemo(() => {
    switch (filterMode) {
      case "full_school":
        return "Full School (All Active Students)";
      case "class":
        return selectedClass === "All" ? tl("All Classes") : tlf("Class: {0}", selectedClass);
      case "section":
        return tlf("{0} (Section {1})", selectedClass === "All" ? "All Classes" : tlf("Class: {0}", selectedClass), selectedSection);
      case "selected_students":
        return tlf("{0} Selected Student(s)", selectedStudentIds.length);
      case "individual_student": {
        const stu = allStudents.find((s) => s.id === parseInt(individualStudentId, 10));
        return stu ? `${stu.first_name} ${stu.last_name || ""} (${stu.class_name})` : tl("Individual Student");
      }
      default:
        return "Custom Scope";
    }
  }, [filterMode, selectedClass, selectedSection, selectedStudentIds, individualStudentId, allStudents]);

  // Unified Multi-Page Voucher Generator
  const executeBulkJob = async (action: "print" | "download") => {
    if (totalStudentsCount === 0) {
      info("No Students", "No eligible students found for the selected filter.");
      return;
    }

    try {
      setIsProcessing(true);
      setProcessingStatus(tlf("Preparing {0} vouchers across {1} pages...", totalVouchersCount, calculatedTotalPages));

      const targetStudentIds = eligibleStudents.map((s) => s.id);

      const res = await generateCustomVoucherPDF({
        student_ids: targetStudentIds,
        class_name: filterMode === "class" && selectedClass !== "All" ? selectedClass : undefined,
        section: filterMode === "section" && selectedSection !== "All" ? selectedSection : undefined,
        billing_month: selectedBillingMonth,
        template_override: {
          vouchers_per_page: vouchersPerPage,
        },
      });

      if (!res?.file_id) {
        throw new Error("Backend did not return a valid generated PDF identifier.");
      }

      if (action === "print") {
        setProcessingStatus(tl("Opening system printer dialog for complete multi-page document..."));
        await printPDFDocument(res.file_id);
        success(
          tl("Print Ready"),
          tlf("Opened single print job for {0} vouchers ({1} pages).", res.total_vouchers, res.pages_count)
        );
        onClose();
      } else {
        const cleanPeriod = selectedBillingMonth.replace(/\s+/g, "_");
        const safeName = `bulk_vouchers_${filterMode}_${cleanPeriod}.pdf`;
        await downloadPDFDocument(res.file_id, safeName);
        success(tl("Download Started"), tlf("Downloaded {0} vouchers across {1} pages.", res.total_vouchers, res.pages_count));
      }
    } catch (err: any) {
      console.error("Bulk voucher job failed:", err);
      toastError(tl("Voucher Generation Error"), err?.message || tl("Could not complete bulk voucher generation."));
    } finally {
      setIsProcessing(false);
      setProcessingStatus("");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Printer size={20} color="#2563EB" />
          <span>{tl("Bulk Print Fee Vouchers")}</span>
        </div>
      }
      maxWidth="780px"
      footer={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", flexWrap: "wrap", gap: "0.5rem" }}>
          <div style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>
            {totalStudentsCount > 0 ? (
              <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                <CheckCircle2 size={14} color="#16A34A" />
                <span>{tl("Ready to print")}{' '}<strong>{totalStudentsCount}{' '}{tl("vouchers")}</strong>{' '}{tl("on")}{' '}<strong>{calculatedTotalPages}{' '}{tl("page(s)")}</strong></span>
              </span>
            ) : (
              <span style={{ color: "#DC2626", display: "flex", alignItems: "center", gap: "4px" }}>
                <AlertCircle size={14} />
                <span>{tl("No eligible students in current filter")}</span>
              </span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Button variant="outline" size="sm" onClick={onClose} disabled={isProcessing}>
              Cancel
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<FileDown size={14} />}
              onClick={() => executeBulkJob("download")}
              disabled={isProcessing || totalStudentsCount === 0}
            >
              Download PDF
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Printer size={14} />}
              onClick={() => executeBulkJob("print")}
              isLoading={isProcessing}
              disabled={isProcessing || totalStudentsCount === 0}
            >{tl("Print All Vouchers (")}{calculatedTotalPages}{' '}{tl("Pages)")}</Button>
          </div>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        
        {/* Processing Indicator */}
        {isProcessing && (
          <div
            style={{
              padding: "0.75rem 1rem",
              backgroundColor: "#EFF6FF",
              border: "1px solid #BFDBFE",
              borderRadius: "var(--radius-md)",
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              fontSize: "0.85rem",
              color: "#1E40AF",
            }}
          >
            <div className="sfm-spinner" style={{ width: "16px", height: "16px", borderWidth: "2px" }} />
            <strong>{processingStatus}</strong>
          </div>
        )}

        {/* 1. Filter Scope Selector */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <label style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--color-text)" }}>{tl("1. Select Filter Scope")}</label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))", gap: "0.5rem" }}>
            {[
              { id: "full_school", label: "Full School", icon: <Building size={14} /> },
              { id: "class", label: "By Class", icon: <GraduationCap size={14} /> },
              { id: "section", label: "By Section", icon: <Layers size={14} /> },
              { id: "selected_students", label: "Selected Students", icon: <CheckSquare size={14} /> },
              { id: "individual_student", label: "Individual Student", icon: <Users size={14} /> },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setFilterMode(mode.id as BulkPrintFilterMode)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.4rem",
                  padding: "0.55rem 0.5rem",
                  borderRadius: "var(--radius-md)",
                  border: filterMode === mode.id ? "2px solid var(--color-primary)" : "1px solid var(--color-border)",
                  backgroundColor: filterMode === mode.id ? "#EFF6FF" : "#FFFFFF",
                  color: filterMode === mode.id ? "var(--color-primary)" : "var(--color-text)",
                  fontWeight: filterMode === mode.id ? 700 : 500,
                  fontSize: "0.8rem",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {mode.icon}
                <span>{tl(String(mode.label ?? ""))}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Secondary Filter Options (Conditionals based on scope) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "0.75rem",
            backgroundColor: "#F8FAFC",
            padding: "1rem",
            borderRadius: "var(--radius-md)",
            border: "1px solid #E2E8F0",
          }}
        >
          {/* Class Filter Dropdown */}
          {(filterMode === "class" || filterMode === "section" || filterMode === "selected_students") && (
            <div>
              <Select
                label="Class"
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                options={[
                  { value: "All", label: "All Classes" },
                  ...availableClasses.map((c) => ({ value: c, label: c })),
                ]}
              />
            </div>
          )}

          {/* Section Filter Dropdown */}
          {(filterMode === "section" || filterMode === "selected_students") && (
            <div>
              <Select
                label="Section"
                value={selectedSection}
                onChange={(e) => setSelectedSection(e.target.value)}
                options={[
                  { value: "All", label: "All Sections" },
                  ...availableSections.map((s) => ({ value: s, label: tlf("Section {0}", s) })),
                ]}
              />
            </div>
          )}

          {/* Individual Student Selector */}
          {filterMode === "individual_student" && (
            <div style={{ gridColumn: "1 / -1" }}>
              <Select
                label="Select Student"
                value={individualStudentId}
                onChange={(e) => setIndividualStudentId(e.target.value)}
                options={allStudents.map((s) => ({
                  value: String(s.id),
                  label: `${s.first_name} ${s.last_name || ""} — ${s.class_name}${s.section ? ` (${s.section})` : ""} [${s.student_id || tlf("ID-{0}", s.id)}]`,
                }))}
              />
            </div>
          )}

          {/* Billing Period Selector */}
          <div>
            <Select
              label={tl("Billing Period / Month")}
              value={selectedBillingMonth}
              onChange={(e) => setSelectedBillingMonth(e.target.value)}
              options={(() => {
                const opts = periods.map((x) => ({
                  value: x.billing_period,
                  label: tlf("{0} ({1} vouchers)", x.billing_period, x.fee_count),
                }));
                if (!opts.some((o) => o.value === selectedBillingMonth)) {
                  opts.unshift({ value: selectedBillingMonth, label: tlf("{0} (no fees yet)", selectedBillingMonth) });
                }
                return opts;
              })()}
            />
          </div>

          {/* Vouchers Per Page Selector */}
          <div>
            <Select
              label="Vouchers Per Page"
              value={String(vouchersPerPage)}
              onChange={(e) => setVouchersPerPage(parseInt(e.target.value, 10) || 1)}
              options={[
                { value: "1", label: "1 Voucher per Page (Full Page)" },
                { value: "2", label: "2 Vouchers per Page (Half Sheet)" },
                { value: "3", label: "3 Vouchers per Page (Standard Slip)" },
                { value: "4", label: "4 Vouchers per Page (2x2 Grid)" },
                { value: "6", label: "6 Vouchers per Page (Compact)" },
              ]}
            />
          </div>
        </div>

        {/* 3. Interactive Student Selection Table (Only in 'selected_students' mode) */}
        {filterMode === "selected_students" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flex: 1, minWidth: "220px" }}>
                <Input
                  placeholder={tl("Search students by name, ID, or roll...")}
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  leftIcon={<Search size={14} />}
                  style={{ width: "100%" }}
                />
              </div>

              <div style={{ display: "flex", gap: "0.4rem" }}>
                <Button variant="outline" size="sm" onClick={handleSelectAllFiltered} style={{ fontSize: "0.75rem", height: "30px" }}>{tl("Select All (")}{multiSelectFilteredStudents.length})
                </Button>
                <Button variant="outline" size="sm" onClick={handleDeselectAll} style={{ fontSize: "0.75rem", height: "30px" }}>
                  Deselect All
                </Button>
              </div>
            </div>

            <div
              style={{
                maxHeight: "180px",
                overflowY: "auto",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                backgroundColor: "#FFFFFF",
              }}
            >
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
                <thead>
                  <tr style={{ backgroundColor: "#F8FAFC", borderBottom: "1px solid var(--color-border)", textAlign: "left" }}>
                    <th style={{ width: "36px", padding: "6px 8px" }}></th>
                    <th style={{ padding: "6px 8px", fontWeight: 700 }}>{tl("ID")}</th>
                    <th style={{ padding: "6px 8px", fontWeight: 700 }}>{tl("Student Name")}</th>
                    <th style={{ padding: "6px 8px", fontWeight: 700 }}>{tl("Father Name")}</th>
                    <th style={{ padding: "6px 8px", fontWeight: 700 }}>{tl("Class & Sec")}</th>
                    <th style={{ padding: "6px 8px", fontWeight: 700 }}>{tl("Roll")}</th>
                  </tr>
                </thead>
                <tbody>
                  {multiSelectFilteredStudents.map((s) => {
                    const isChecked = selectedStudentIds.includes(s.id);
                    return (
                      <tr
                        key={s.id}
                        onClick={() => toggleStudentSelection(s.id)}
                        style={{
                          borderBottom: "1px solid #F1F5F9",
                          cursor: "pointer",
                          backgroundColor: isChecked ? "#EFF6FF" : "transparent",
                        }}
                      >
                        <td style={{ padding: "6px 8px", textAlign: "center" }}>
                          {isChecked ? <CheckSquare size={15} color="#2563EB" /> : <Square size={15} color="#94A3B8" />}
                        </td>
                        <td style={{ padding: "6px 8px", fontFamily: "monospace", color: "#64748B" }}>
                          {s.student_id || tlf("STU-{0}", s.id)}
                        </td>
                        <td style={{ padding: "6px 8px", fontWeight: 600 }}>
                          {s.first_name} {s.last_name || ""}
                        </td>
                        <td style={{ padding: "6px 8px", color: "#64748B" }}>{s.father_name || "—"}</td>
                        <td style={{ padding: "6px 8px" }}>
                          {s.class_name} {s.section ? `(${s.section})` : ""}
                        </td>
                        <td style={{ padding: "6px 8px", color: "#64748B" }}>{s.roll_number || "—"}</td>
                      </tr>
                    );
                  })}
                  {multiSelectFilteredStudents.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ padding: "1.5rem", textAlign: "center", color: "#94A3B8" }}>{tl("No students match search filter.")}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {periods.length > 0 && !periodStudentIds && (
          <div style={{ padding: "0.75rem 1rem", backgroundColor: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: "var(--radius-md)", fontSize: "0.85rem", color: "#92400E", display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center", justifyContent: "space-between" }}>
            <span>{tl("No fees were generated for")}{' '}{selectedBillingMonth}{tl(", so there are no vouchers to print for this month.")}</span>
            <Button variant="primary" size="sm" onClick={() => setSelectedBillingMonth(periods[0].billing_period)}>{tl("Switch to")}{' '}{periods[0].billing_period} ({periods[0].fee_count}{' '}{tl("vouchers)")}</Button>
          </div>
        )}
        {periods.length === 0 && !isLoadingStudents && (
          <div style={{ padding: "0.75rem 1rem", backgroundColor: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: "var(--radius-md)", fontSize: "0.85rem", color: "#92400E" }}>{tl("No fee vouchers have been generated yet. Generate monthly fees first, then bulk print.")}</div>
        )}

        {/* 4. Live Dynamic Print Summary Card */}
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid #BFDBFE",
            borderRadius: "var(--radius-md)",
            padding: "1rem 1.25rem",
            boxShadow: "0 1px 3px rgba(37, 99, 235, 0.08)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid #EFF6FF", paddingBottom: "0.5rem", marginBottom: "0.75rem" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#1E3A8A", display: "flex", alignItems: "center", gap: "5px" }}>
              <Info size={15} color="#2563EB" />{tl("Live Print Job Summary")}</span>
            <Badge variant="info">
              {template?.paper_size || tl("A4")} {template?.orientation || tl("Portrait")}
            </Badge>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "0.75rem" }}>
            <div style={{ backgroundColor: "#F8FAFC", padding: "8px 10px", borderRadius: "6px", border: "1px solid #E2E8F0" }}>
              <div style={{ fontSize: "0.7rem", color: "#64748B", fontWeight: 600 }}>{tl("STUDENTS SELECTED")}</div>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0F172A" }}>{totalStudentsCount}</div>
            </div>

            <div style={{ backgroundColor: "#F8FAFC", padding: "8px 10px", borderRadius: "6px", border: "1px solid #E2E8F0" }}>
              <div style={{ fontSize: "0.7rem", color: "#64748B", fontWeight: 600 }}>{tl("TOTAL VOUCHERS")}</div>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0284C7" }}>{totalVouchersCount}</div>
            </div>

            <div style={{ backgroundColor: "#F8FAFC", padding: "8px 10px", borderRadius: "6px", border: "1px solid #E2E8F0" }}>
              <div style={{ fontSize: "0.7rem", color: "#64748B", fontWeight: 600 }}>{tl("VOUCHERS / PAGE")}</div>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#16A34A" }}>{vouchersPerPage}</div>
            </div>

            <div style={{ backgroundColor: "#EFF6FF", padding: "8px 10px", borderRadius: "6px", border: "1px solid #BFDBFE" }}>
              <div style={{ fontSize: "0.7rem", color: "#1E40AF", fontWeight: 700 }}>{tl("CALCULATED PAGES")}</div>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#1D4ED8" }}>{calculatedTotalPages}</div>
            </div>
          </div>

          <div style={{ marginTop: "0.75rem", fontSize: "0.75rem", color: "#475569", display: "flex", flexDirection: "column", gap: "3px" }}>
            <div>
              <strong>{tl("Target Scope:")}</strong> {filterScopeText}
            </div>
            <div>
              <strong>{tl("Design Template:")}</strong> {template?.name || tl("Active Institutional Template")}{' '}{tl("(Includes Custom Text & Protected QuantumAi Footer)")}</div>
            {vouchersPerPage > 1 && (
              <div style={{ color: "#0284C7" }}>{tl("✓ Vouchers are automatically scaled proportionally to fit")}{' '}{vouchersPerPage}{' '}{tl("complete vouchers per page without cropping.")}</div>
            )}
          </div>
        </div>

      </div>
    </Modal>
  );
};
