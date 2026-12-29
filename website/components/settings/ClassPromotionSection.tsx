"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import {
  getSchoolClasses,
  getAcademicYears,
  createAcademicYear,
  setCurrentAcademicYear,
  getStudentsByClass,
  promoteStudents,
} from "@/lib/api";
import { SchoolClass, SchoolSection, AcademicYear, EnrolledStudentItem } from "@/types/academic";
import { sanitizeText, getAvatarInitial } from "@/lib/formatters";
import {
  ArrowRight,
  GraduationCap,
  Calendar,
  Plus,
  CheckSquare,
  Square,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  RotateCcw,
  Check,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export function ClassPromotionSection() {
  const { tl , tlf } = useLanguage();
  const { canManageStudents } = useAuth();
  const { success, warning, error, info } = useToast();

  // Academic Years & Classes
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [isLoadingMetadata, setIsLoadingMetadata] = useState(false);

  // New Academic Year Modal
  const [isAddYearModalOpen, setIsAddYearModalOpen] = useState(false);
  const [newYearName, setNewYearName] = useState("");
  const [newYearDescription, setNewYearDescription] = useState("");
  const [newYearIsCurrent, setNewYearIsCurrent] = useState(false);
  const [isSubmittingYear, setIsSubmittingYear] = useState(false);

  // Source selection
  const [sourceYearId, setSourceYearId] = useState<number | undefined>(undefined);
  const [sourceClass, setSourceClass] = useState<string>("");
  const [sourceSection, setSourceSection] = useState<string>("");

  // Target destination selection
  const [targetYearId, setTargetYearId] = useState<number | undefined>(undefined);
  const [targetClass, setTargetClass] = useState<string>("");
  const [targetSection, setTargetSection] = useState<string>("");
  const [promotionAction, setPromotionAction] = useState<"promote" | "repeat">("promote");

  // Students in source class
  const [students, setStudents] = useState<EnrolledStudentItem[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);

  // Promotion execution state
  const [isPromoting, setIsPromoting] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  // Load configured classes & academic years
  const loadMetadata = useCallback(async () => {
    setIsLoadingMetadata(true);
    try {
      const [classesData, yearsData] = await Promise.all([
        getSchoolClasses(true),
        getAcademicYears(),
      ]);
      setClasses(classesData);
      setAcademicYears(yearsData);

      // Default source year to current active year
      const currentYear = yearsData.find((y) => y.is_current) || yearsData[0];
      if (currentYear && !sourceYearId) {
        setSourceYearId(currentYear.id);
        // Default target year to the next session if available, else same year
        const nextYear = yearsData.find((y) => y.id > currentYear.id) || currentYear;
        setTargetYearId(nextYear.id);
      }
    } catch (err: any) {
      console.error(tl("Failed to load school academic metadata:"), err);
    } finally {
      setIsLoadingMetadata(false);
    }
  }, [sourceYearId]);

  useEffect(() => {
    if (canManageStudents) {
      loadMetadata();
    }
  }, [canManageStudents, loadMetadata]);

  // Load students whenever source year, source class, source section, or target year changes
  const loadSourceStudents = useCallback(
    async (cls: string, sec: string, srcYear?: number, tgtYear?: number) => {
      if (!cls) {
        setStudents([]);
        setSelectedStudentIds([]);
        return;
      }
      setIsLoadingStudents(true);
      try {
        const list = await getStudentsByClass(
          cls,
          sec || undefined,
          srcYear,
          tgtYear
        );
        setStudents(list);
        // Default: select un-promoted students
        const eligible = list.filter((s) => !s.is_already_promoted).map((s) => s.id);
        setSelectedStudentIds(eligible.length > 0 ? eligible : list.map((s) => s.id));
      } catch (err: any) {
        console.error(tl("Failed to fetch students for class enrollment:"), err);
        setStudents([]);
        setSelectedStudentIds([]);
      } finally {
        setIsLoadingStudents(false);
      }
    },
    []
  );

  const handleSourceClassChange = (newCls: string) => {
    setSourceClass(newCls);
    setSourceSection("");
    loadSourceStudents(newCls, "", sourceYearId, targetYearId);
  };

  const handleSourceSectionChange = (newSec: string) => {
    setSourceSection(newSec);
    loadSourceStudents(sourceClass, newSec, sourceYearId, targetYearId);
  };

  const handleSourceYearChange = (yearId: number) => {
    setSourceYearId(yearId);
    loadSourceStudents(sourceClass, sourceSection, yearId, targetYearId);
  };

  const handleTargetYearChange = (yearId: number) => {
    setTargetYearId(yearId);
    loadSourceStudents(sourceClass, sourceSection, sourceYearId, yearId);
  };

  const handleTargetClassChange = (newCls: string) => {
    setTargetClass(newCls);
    const matchedClass = classes.find((c) => c.name.toLowerCase() === newCls.toLowerCase());
    const firstSec = matchedClass && matchedClass.sections.length > 0 ? matchedClass.sections[0].name : "";
    setTargetSection(firstSec);
  };

  // Checkbox helpers
  const handleToggleStudent = (id: number) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (selectedStudentIds.length === students.length) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(students.map((s) => s.id));
    }
  };

  // New Academic Year Creation
  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newYearName.trim()) {
      warning(tl("Session Name Required"), tl("Please enter an Academic Year name (e.g. 2026-27)."));
      return;
    }
    setIsSubmittingYear(true);
    try {
      const created = await createAcademicYear({
        name: newYearName.trim(),
        description: newYearDescription.trim() || undefined,
        is_current: newYearIsCurrent,
      });
      success(tl("Academic Year Created"), tlf("Academic Year '{0}' has been created.", created.name));
      setIsAddYearModalOpen(false);
      setNewYearName("");
      setNewYearDescription("");
      setNewYearIsCurrent(false);

      const refreshedYears = await getAcademicYears();
      setAcademicYears(refreshedYears);
      setTargetYearId(created.id);
    } catch (err: any) {
      error(tl("Failed to Create Year"), err.message || tl("Could not save Academic Year."));
    } finally {
      setIsSubmittingYear(false);
    }
  };

  const handleSetCurrentYear = async (yearId: number) => {
    try {
      const updated = await setCurrentAcademicYear(yearId);
      success(tl("Current Session Updated"), tlf("'{0}' is now the active academic session.", updated.name));
      const refreshedYears = await getAcademicYears();
      setAcademicYears(refreshedYears);
    } catch (err: any) {
      error(tl("Update Failed"), err.message || tl("Could not update active session."));
    }
  };

  // Validation
  const isSameSessionAndClass =
    sourceYearId === targetYearId &&
    Boolean(sourceClass) &&
    Boolean(targetClass) &&
    sourceClass.trim().toLowerCase() === targetClass.trim().toLowerCase() &&
    (sourceSection || "").trim().toLowerCase() === (targetSection || "").trim().toLowerCase();

  const isPromotionValid =
    Boolean(sourceClass) &&
    Boolean(targetClass) &&
    Boolean(sourceYearId) &&
    Boolean(targetYearId) &&
    (!isSameSessionAndClass || promotionAction === "repeat") &&
    selectedStudentIds.length > 0;

  const handleOpenConfirm = () => {
    if (!sourceClass) {
      warning(tl("Select Source Class"), tl("Please select the current source class."));
      return;
    }
    if (!targetClass) {
      warning(tl("Select Destination Class"), tl("Please select the destination class to promote students to."));
      return;
    }
    if (isSameSessionAndClass && promotionAction !== "repeat") {
      warning(tl("Invalid Destination"), tl("Source and destination class cannot be identical within the same academic year."));
      return;
    }
    if (selectedStudentIds.length === 0) {
      warning(tl("No Students Selected"), tl("Please select at least one student to promote."));
      return;
    }
    setIsConfirmOpen(true);
  };

  const handleExecutePromotion = async () => {
    setIsPromoting(true);
    try {
      const res = await promoteStudents({
        source_academic_year_id: sourceYearId,
        source_class: sourceClass,
        source_section: sourceSection || undefined,
        target_academic_year_id: targetYearId,
        target_class: targetClass,
        target_section: targetSection || undefined,
        student_ids: selectedStudentIds,
        action: promotionAction,
      });

      success(tl("Promotion Complete"), res.message || tlf("Promoted {0} students.", res.promoted_count));
      setIsConfirmOpen(false);
      await loadSourceStudents(sourceClass, sourceSection, sourceYearId, targetYearId);
    } catch (err: any) {
      error(tl("Promotion Failed"), err.message || tl("Failed to process promotion."));
    } finally {
      setIsPromoting(false);
    }
  };

  if (!canManageStudents) {
    return null;
  }

  const sourceYearObj = academicYears.find((y) => y.id === sourceYearId);
  const targetYearObj = academicYears.find((y) => y.id === targetYearId);
  const currentActiveYear = academicYears.find((y) => y.is_current);

  const selectedSourceClassObj = classes.find(
    (c) => c.name.toLowerCase() === (sourceClass || "").toLowerCase()
  );
  const sourceSections: SchoolSection[] = selectedSourceClassObj ? selectedSourceClassObj.sections : [];

  const selectedTargetClassObj = classes.find(
    (c) => c.name.toLowerCase() === (targetClass || "").toLowerCase()
  );
  const targetSections: SchoolSection[] = selectedTargetClassObj ? selectedTargetClassObj.sections : [];

  const sourceDisplayName = `${sourceYearObj ? `${sourceYearObj.name} ` : ""}${sourceClass}${sourceSection ? `-${sourceSection}` : ""}`;
  const targetDisplayName = `${targetYearObj ? `${targetYearObj.name} ` : ""}${targetClass}${targetSection ? `-${targetSection}` : ""}`;

  return (
    <div
      style={{
        background: "var(--color-card)",
        borderRadius: "var(--radius-lg)",
        border: "1px solid var(--color-border)",
        boxShadow: "var(--shadow-sm)",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "1.25rem 1.5rem",
          background: "var(--color-surface)",
          borderBottom: "1px solid var(--color-border)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <GraduationCap size={18} color="var(--color-primary)" />
            <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
              {tl("Academic Years & Class Promotion")} </h3>
          </div>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", marginBottom: 0 }}>
            {tl("Manage academic sessions and student enrollment history. All historical vouchers, payments, dues, and sibling relationships remain permanently intact.")} </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          {currentActiveYear && (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
                padding: "0.3rem 0.75rem",
                borderRadius: "9999px",
                backgroundColor: "#DCFCE7",
                color: "#15803D",
                fontSize: "0.75rem",
                fontWeight: 700,
              }}
            >
              <CheckCircle2 size={13} />  {tl("Active Session:")} {currentActiveYear.name}
            </span>
          )}

          <Button
            variant="outline"
            size="sm"
            icon={<Plus size={14} />}
            onClick={() => setIsAddYearModalOpen(true)}
          >
            {tl("New Academic Year")} </Button>
        </div>
      </div>

      {/* Promotion Config Chamber */}
      <div style={{ padding: "1.25rem 1.5rem", display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        
        {/* Source & Destination Selectors */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr auto 1fr",
            alignItems: "flex-start",
            gap: "1.25rem",
            background: "var(--color-background-subtle, #F8FAFC)",
            padding: "1.25rem",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-border)",
          }}
        >
          {/* 1. Source Session & Class */}
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--color-text)", marginBottom: "0.5rem" }}>
              {tl("1. Current / Source Session & Class")} <span style={{ color: "var(--color-danger)" }}>*</span>
            </label>
            
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              {/* Year select */}
              <div>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "2px", display: "block" }}>{tl("Academic Year")}</span>
                <select
                  value={sourceYearId || ""}
                  onChange={(e) => handleSourceYearChange(Number(e.target.value))}
                  style={{
                    width: "100%",
                    padding: "0.5rem 0.75rem",
                    borderRadius: "var(--radius-sm)",
                    border: "1px solid var(--color-border)",
                    fontSize: "0.875rem",
                    backgroundColor: "#FFFFFF",
                    color: "var(--color-text)",
                    fontWeight: 600,
                  }}
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} {y.is_current ? tl("(Current Active Session)") : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Class & Section select */}
              <div>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "2px", display: "block" }}>{tl("Class & Section")}</span>
                <div style={{ display: "grid", gridTemplateColumns: sourceSections.length > 0 ? "1.5fr 1fr" : "1fr", gap: "0.5rem" }}>
                  <select
                    value={sourceClass}
                    onChange={(e) => handleSourceClassChange(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.5rem 0.75rem",
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid var(--color-border)",
                      fontSize: "0.875rem",
                      backgroundColor: "#FFFFFF",
                      color: "var(--color-text)",
                      fontWeight: 600,
                    }}
                  >
                    <option value="">{tl("-- Select Class --")}</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  {sourceSections.length > 0 && (
                    <select
                      value={sourceSection}
                      onChange={(e) => handleSourceSectionChange(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "0.5rem 0.75rem",
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid var(--color-border)",
                        fontSize: "0.875rem",
                        backgroundColor: "#FFFFFF",
                        color: "var(--color-text)",
                      }}
                    >
                      <option value="">{tl("All Sections")}</option>
                      {sourceSections.map((s) => (
                        <option key={s.id} value={s.name}>
                          {tl("Sec:")} {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Direction Arrow & Action Toggle */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.5rem",
              marginTop: "1.5rem",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "36px",
                height: "36px",
                borderRadius: "50%",
                backgroundColor: "rgba(37, 99, 235, 0.1)",
                color: "var(--color-primary)",
              }}
            >
              <ArrowRight size={18} />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem", alignItems: "center" }}>
              <button
                type="button"
                onClick={() => setPromotionAction("promote")}
                style={{
                  fontSize: "0.7rem",
                  padding: "0.2rem 0.5rem",
                  borderRadius: "4px",
                  border: "1px solid",
                  borderColor: promotionAction === "promote" ? "var(--color-primary)" : "var(--color-border)",
                  backgroundColor: promotionAction === "promote" ? "rgba(37, 99, 235, 0.1)" : "#FFFFFF",
                  color: promotionAction === "promote" ? "var(--color-primary)" : "var(--color-text-secondary)",
                  fontWeight: promotionAction === "promote" ? 700 : 500,
                  cursor: "pointer",
                }}
              >
                {tl("Promote")} </button>
              <button
                type="button"
                onClick={() => setPromotionAction("repeat")}
                style={{
                  fontSize: "0.7rem",
                  padding: "0.2rem 0.5rem",
                  borderRadius: "4px",
                  border: "1px solid",
                  borderColor: promotionAction === "repeat" ? "#D97706" : "var(--color-border)",
                  backgroundColor: promotionAction === "repeat" ? "#FEF3C7" : "#FFFFFF",
                  color: promotionAction === "repeat" ? "#B45309" : "var(--color-text-secondary)",
                  fontWeight: promotionAction === "repeat" ? 700 : 500,
                  cursor: "pointer",
                }}
              >
                {tl("Repeat")} </button>
            </div>
          </div>

          {/* 2. Target Destination Session & Class */}
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--color-text)", marginBottom: "0.5rem" }}>
              {tl("2. Promote To Destination")} <span style={{ color: "var(--color-danger)" }}>*</span>
            </label>
            
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              {/* Year select */}
              <div>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "2px", display: "block" }}>{tl("Academic Year")}</span>
                <select
                  value={targetYearId || ""}
                  onChange={(e) => handleTargetYearChange(Number(e.target.value))}
                  style={{
                    width: "100%",
                    padding: "0.5rem 0.75rem",
                    borderRadius: "var(--radius-sm)",
                    border: "1px solid var(--color-border)",
                    fontSize: "0.875rem",
                    backgroundColor: "#FFFFFF",
                    color: "var(--color-text)",
                    fontWeight: 600,
                  }}
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} {y.is_current ? tl("(Current Active Session)") : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Class & Section select */}
              <div>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "2px", display: "block" }}>{tl("Class & Section")}</span>
                <div style={{ display: "grid", gridTemplateColumns: targetSections.length > 0 ? "1.5fr 1fr" : "1fr", gap: "0.5rem" }}>
                  <select
                    value={targetClass}
                    onChange={(e) => handleTargetClassChange(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.5rem 0.75rem",
                      borderRadius: "var(--radius-sm)",
                      border: isSameSessionAndClass && promotionAction !== "repeat" ? "1px solid var(--color-danger)" : "1px solid var(--color-border)",
                      fontSize: "0.875rem",
                      backgroundColor: "#FFFFFF",
                      color: "var(--color-text)",
                      fontWeight: 600,
                    }}
                  >
                    <option value="">{tl("-- Select Destination Class --")}</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  {targetSections.length > 0 && (
                    <select
                      value={targetSection}
                      onChange={(e) => setTargetSection(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "0.5rem 0.75rem",
                        borderRadius: "var(--radius-sm)",
                        border: isSameSessionAndClass && promotionAction !== "repeat" ? "1px solid var(--color-danger)" : "1px solid var(--color-border)",
                        fontSize: "0.875rem",
                        backgroundColor: "#FFFFFF",
                        color: "var(--color-text)",
                      }}
                    >
                      <option value="">{tl("None / General")}</option>
                      {targetSections.map((s) => (
                        <option key={s.id} value={s.name}>
                          {tl("Sec:")} {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Validation Warning when same class/session is selected */}
        {isSameSessionAndClass && promotionAction !== "repeat" && (
          <div
            style={{
              padding: "0.65rem 0.85rem",
              backgroundColor: "#FEF2F2",
              border: "1px solid #FCA5A5",
              borderRadius: "var(--radius-sm)",
              fontSize: "0.8125rem",
              color: "#DC2626",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <AlertCircle size={15} />
            <span>{tl("Destination session and class cannot be identical to source unless action is set to 'Repeat'.")}</span>
          </div>
        )}

        {/* Students Checklist Container */}
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.5rem",
            }}
          >
            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)" }}>
              {sourceClass ? (
                <span>{tl("Students enrolled in")}{' '}<strong>{sourceDisplayName}</strong> ({students.length}{' '}{tl("Total)")}</span>
              ) : (
                <span style={{ color: "var(--color-text-secondary)" }}>{tl("Select a source class to view enrolled students")}</span>
              )}
            </div>

            {students.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleToggleSelectAll}
                style={{ fontSize: "0.75rem", color: "var(--color-primary)", fontWeight: 600 }}
              >
                {selectedStudentIds.length === students.length ? tl("Deselect All") : tl("Select All")}
              </Button>
            )}
          </div>

          {!sourceClass ? (
            <div
              style={{
                padding: "2.5rem 1rem",
                textAlign: "center",
                background: "var(--color-surface)",
                borderRadius: "var(--radius-md)",
                border: "1px dashed var(--color-border)",
                color: "var(--color-text-secondary)",
                fontSize: "0.875rem",
              }}
            >
              {tl("Please select a current class above to load enrolled students.")} </div>
          ) : isLoadingStudents ? (
            <div
              style={{
                padding: "2.5rem 1rem",
                textAlign: "center",
                background: "var(--color-surface)",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-border)",
                color: "var(--color-text-secondary)",
                fontSize: "0.875rem",
              }}
            >{tl("Loading students in")}{' '}{sourceDisplayName}...
            </div>
          ) : students.length === 0 ? (
            <div
              style={{
                padding: "2.5rem 1rem",
                textAlign: "center",
                background: "var(--color-surface)",
                borderRadius: "var(--radius-md)",
                border: "1px dashed var(--color-border)",
                color: "var(--color-text-secondary)",
              }}
            >
              <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)" }}>{tl("No active students currently enrolled in")}{' '}{sourceDisplayName}
              </div>
              <p style={{ fontSize: "0.8125rem", marginTop: "0.25rem", marginBottom: 0 }}>
                {tl("Enroll students or choose another source class to promote.")} </p>
            </div>
          ) : (
            <div
              style={{
                maxHeight: "340px",
                overflowY: "auto",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                background: "#FFFFFF",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column" }}>
                {students.map((s) => {
                  const isSelected = selectedStudentIds.includes(s.id);
                  return (
                    <div
                      key={s.id}
                      onClick={() => handleToggleStudent(s.id)}
                      style={{
                        padding: "0.65rem 1rem",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        borderBottom: "1px solid var(--color-border)",
                        backgroundColor: isSelected ? "rgba(37, 99, 235, 0.05)" : "transparent",
                        cursor: "pointer",
                        transition: "background-color 0.15s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                        <div style={{ color: isSelected ? "var(--color-primary)" : "var(--color-text-muted)" }}>
                          {isSelected ? <CheckSquare size={18} /> : <Square size={18} />}
                        </div>

                        <div
                          style={{
                            width: "32px",
                            height: "32px",
                            borderRadius: "50%",
                            backgroundColor: "var(--color-background-subtle, #F1F5F9)",
                            color: "var(--color-text-secondary)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "0.8125rem",
                            fontWeight: 700,
                          }}
                        >
                          {getAvatarInitial(s.full_name)}
                        </div>

                        <div>
                          <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)" }}>
                            {sanitizeText(s.full_name)}{" "}
                            <span style={{ fontSize: "0.75rem", fontWeight: 400, color: "var(--color-text-secondary)" }}>
                              ({sanitizeText(s.student_id)})
                            </span>
                          </div>
                          <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                            {tl("Current:")} <strong>{sanitizeText(s.class_name)}{s.section ? `-${sanitizeText(s.section)}` : ""}</strong>  {tl("• Father:")} {sanitizeText(s.father_name) || "—"}  {tl("• Phone:")} {sanitizeText(s.guardian_phone) || "—"}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        {s.is_already_promoted ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "0.25rem",
                              padding: "0.2rem 0.5rem",
                              borderRadius: "9999px",
                              backgroundColor: "#E0F2FE",
                              color: "#0369A1",
                              fontSize: "0.75rem",
                              fontWeight: 700,
                            }}
                            title={tlf("Already enrolled in {0}", s.target_enrollment_class)}
                          >
                            <Check size={12} />{' '}{tl("In")}{' '}{targetYearObj?.name || tl("Target")}: {s.target_enrollment_class}
                          </span>
                        ) : isSelected ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "0.25rem",
                              padding: "0.2rem 0.5rem",
                              borderRadius: "9999px",
                              backgroundColor: "#DCFCE7",
                              color: "#15803D",
                              fontSize: "0.75rem",
                              fontWeight: 700,
                            }}
                          >
                            <CheckCircle2 size={12} /> {promotionAction === "repeat" ? tl("Will Repeat") : tl("Will Promote")}
                          </span>
                        ) : (
                          <span
                            style={{
                              padding: "0.2rem 0.5rem",
                              borderRadius: "9999px",
                              backgroundColor: "#F1F5F9",
                              color: "#64748B",
                              fontSize: "0.75rem",
                              fontWeight: 500,
                            }}
                          >
                            {tl("Keep in")} {sourceDisplayName}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Promotion Action Footer */}
        <div
          style={{
            paddingTop: "0.75rem",
            borderTop: "1px solid var(--color-border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
            {isPromotionValid ? (
              <span>{tl("Ready to")}{' '}{promotionAction === "repeat" ? tl("repeat") : tl("promote")} <strong>{selectedStudentIds.length}</strong>  {tl("student")}{selectedStudentIds.length === 1 ? "" : "s"}  {tl("from")} <strong>{sourceDisplayName}</strong>{' '}{tl("into")}{' '}<strong>{targetDisplayName}</strong>.
              </span>
            ) : (
              <span>{tl("Select source session/class, destination session/class, and at least one student.")}</span>
            )}
          </div>

          <Button
            variant="primary"
            size="md"
            icon={<Sparkles size={15} />}
            disabled={!isPromotionValid || isPromoting}
            isLoading={isPromoting}
            onClick={handleOpenConfirm}
          >
            {promotionAction === "repeat" ? tl("Process Repeat") : tl("Promote Selected Students")} ({selectedStudentIds.length})
          </Button>
        </div>
      </div>

      {/* Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        onConfirm={handleExecutePromotion}
        title={tlf("Confirm Academic {0}", promotionAction === "repeat" ? "Repetition" : "Promotion")}
        message={tlf("Are you sure you want to {0} {1} student(s) from '{2}' to '{3}'? A new academic year enrollment record will be created for each student. All historical fee vouchers, payments, dues, and sibling relationships remain permanently intact.", promotionAction === "repeat" ? "record class repetition for" : "promote", selectedStudentIds.length, sourceDisplayName, targetDisplayName)}
        confirmLabel={tlf("Yes, {0} {1} Student(s)", promotionAction === "repeat" ? "Repeat" : "Promote", selectedStudentIds.length)}
        cancelLabel={tl("Cancel")}
        variant="primary"
        isLoading={isPromoting}
      />

      {/* Modal to Add New Academic Year */}
      <Modal
        isOpen={isAddYearModalOpen}
        onClose={() => setIsAddYearModalOpen(false)}
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Calendar size={18} color="var(--color-primary)" />
            <span>{tl("Create New Academic Year")}</span>
          </div>
        }
      >
        <form onSubmit={handleCreateYear} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.25rem" }}>
              {tl("Academic Year Name")} <span style={{ color: "var(--color-danger)" }}>*</span>
            </label>
            <Input
              type="text"
              placeholder={tl("e.g. 2026-27 or 2027-28")}
              value={newYearName}
              onChange={(e) => setNewYearName(e.target.value)}
              required
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.25rem" }}>
              {tl("Description / Notes (Optional)")} </label>
            <Input
              type="text"
              placeholder={tl("e.g. Academic Session 2026-2027")}
              value={newYearDescription}
              onChange={(e) => setNewYearDescription(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <input
              type="checkbox"
              id="setAsCurrentYearCheck"
              checked={newYearIsCurrent}
              onChange={(e) => setNewYearIsCurrent(e.target.checked)}
              style={{ cursor: "pointer", width: "16px", height: "16px" }}
            />
            <label htmlFor="setAsCurrentYearCheck" style={{ fontSize: "0.8125rem", color: "var(--color-text)", cursor: "pointer" }}>
              {tl("Set as the Current Active Academic Year immediately")} </label>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAddYearModalOpen(false)}
            >
              {tl("Cancel")} </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSubmittingYear}
            >
              {tl("Create Academic Year")} </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

