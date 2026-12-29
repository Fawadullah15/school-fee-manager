"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { Select } from "@/components/ui/Select";
import { Input } from "@/components/ui/Input";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Skeleton } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  getStudents,
  restoreStudent,
  graduateClass,
  getAvailableClasses,
} from "@/lib/api";
import { Student } from "@/types/student";
import { ArchivedStudentProfileModal } from "@/components/settings/ArchivedStudentProfileModal";
import {
  Archive,
  GraduationCap,
  LogOut,
  RotateCcw,
  Search,
  AlertCircle,
  RefreshCw,
  X,
  ChevronLeft,
  ChevronRight,
  Eye,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

type ArchiveTab = "all" | "Graduated" | "Left";


function formatArchiveDate(isoDate?: string | null): string {
  if (!isoDate) return "—";
  try {
    return new Date(isoDate).toLocaleDateString("en-PK", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return isoDate.split("T")[0];
  }
}

export default function ArchivedStudentsPage() {
  const { tl , tlf } = useLanguage();
  const [students, setStudents] = useState<Student[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [graduatedTotal, setGraduatedTotal] = useState<number>(0);
  const [archivedTotal, setArchivedTotal] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [page, setPage] = useState<number>(1);
  const pageSize = 25;

  const [tab, setTab] = useState<ArchiveTab>("all");
  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [selectedClass, setSelectedClass] = useState<string>("All");
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Profile modal state
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  // Restore confirmation
  const [restoreTarget, setRestoreTarget] = useState<Student | null>(null);

  // Graduate class confirmation
  const [graduateClassTarget, setGraduateClassTarget] = useState<string>("");
  const [isGraduateClassDialogOpen, setIsGraduateClassDialogOpen] = useState(false);
  const [graduateClassInput, setGraduateClassInput] = useState<string>("All");
  const [isGraduating, setIsGraduating] = useState(false);

  const { success, error: toastError } = useToast();

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Load classes
  useEffect(() => {
    getAvailableClasses()
      .then(setAvailableClasses)
      .catch(console.error);
  }, []);

  const fetchArchived = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const queryStatus = tab === "all" ? tl("Archived") : tab;
      const res = await getStudents({
        search: debouncedSearch || undefined,
        class_name: selectedClass !== "All" ? selectedClass : undefined,
        status: queryStatus,
        page,
        page_size: pageSize,
      });

      setStudents(res.items);
      setTotal(res.total);
      setArchivedTotal(res.archived_count || 0);
      setGraduatedTotal(res.graduated_count || 0);
      setTotalPages(res.total_pages);

    } catch (err: any) {
      console.error(tl("Failed to fetch archived students:"), err);
      setError(err?.message || tl("Unable to load archived students. Please try again."));
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, selectedClass, tab, page]);

  useEffect(() => {
    fetchArchived();
  }, [fetchArchived]);

  const handleRestore = async () => {
    if (!restoreTarget) return;
    try {
      await restoreStudent(restoreTarget.id);
      success(
        tl("Student Restored"),
        tlf("{0} has been restored to Active status.", restoreTarget.full_name)
      );
      setRestoreTarget(null);
      if (selectedStudent?.id === restoreTarget.id) {
        setSelectedStudent(null);
      }
      fetchArchived();
    } catch (err: any) {
      toastError(tl("Restore Failed"), err?.message || tl("Could not restore student."));
    }
  };

  const handleGraduateClass = async () => {

    if (!graduateClassTarget) return;
    setIsGraduating(true);
    try {
      const result = await graduateClass(graduateClassTarget);
      success(
        tl("Class Graduated"),
        tlf("{0} student(s) in {1} have been graduated and archived.", result.graduated_count, result.class_name)
      );
      setIsGraduateClassDialogOpen(false);
      setGraduateClassTarget("");
      fetchArchived();
    } catch (err: any) {
      toastError(tl("Graduate Class Failed"), err?.message || tl("Could not graduate class."));
    } finally {
      setIsGraduating(false);
    }
  };

  const tabConfig: { key: ArchiveTab; label: string; icon: React.ReactNode }[] = [
    { key: "all", label: tl("All Archived"), icon: <Archive size={14} /> },
    { key: "Graduated", label: tl("Graduated"), icon: <GraduationCap size={14} /> },
    { key: "Left", label: tl("Left School"), icon: <LogOut size={14} /> },
  ];


  return (
    <AppShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>

        {/* Page Header */}
        <div
          style={{
            background: "#FFFFFF", border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-lg)",
            padding: "1.75rem 2rem",
            position: "relative",
            overflow: "hidden",
            boxShadow: "0 1px 3px rgba(17,24,39,0.05)",
          }}
        >
          {/* decorative rings */}
          <div style={{ position: "absolute", top: "-30px", right: "-30px", width: "140px", height: "140px", borderRadius: "50%", border: "32px solid #FEF3C7", pointerEvents: "none" }} />
          <div style={{ position: "absolute", bottom: "-50px", right: "70px", width: "100px", height: "100px", borderRadius: "50%", border: "24px solid #FFFBEB", pointerEvents: "none" }} />

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", position: "relative", flexWrap: "wrap", gap: "1rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
              <div style={{ width: "48px", height: "48px", borderRadius: "var(--radius-md)", background: "#FEF3C7", display: "flex", alignItems: "center", justifyContent: "center", backdropFilter: "blur(6px)" }}>
                <Archive size={24} color="#111827" />
              </div>
              <div>
                <h1 style={{ color: "#111827", fontWeight: 800, fontSize: "1.4rem", letterSpacing: "-0.025em", margin: 0, lineHeight: 1.2 }}>
                  {tl("Archived Students")} </h1>
                <p style={{ color: "var(--color-text-secondary)", fontSize: "0.8125rem", marginTop: "0.2rem", fontWeight: 400 }}>
                  {tl("Students who have graduated or left school. All records and payment history are preserved.")} </p>
              </div>
            </div>

            {/* Graduate Class Action */}
            <Button
              variant="outline"
              icon={<GraduationCap size={15} />}
              onClick={() => setIsGraduateClassDialogOpen(true)}
              style={{ borderColor: "var(--color-border)", color: "#111827", backgroundColor: "#FFFFFF" }}
            >
              {tl("Graduate Entire Class")} </Button>
          </div>
        </div>

        {/* Tabs + Filters Row */}
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "1rem 1.25rem",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            boxShadow: "var(--shadow-xs)",
          }}
        >
          {/* Tabs */}
          <div style={{ display: "flex", gap: "0.25rem" }}>
            {tabConfig.map((t) => (
              <button
                key={t.key}
                onClick={() => { setTab(t.key); setPage(1); }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  padding: "0.45rem 1rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid",
                  borderColor: tab === t.key ? "#92400E" : "var(--color-border)",
                  backgroundColor: tab === t.key ? "#FEF3C7" : "transparent",
                  color: tab === t.key ? "#92400E" : "var(--color-text-secondary)",
                  fontWeight: tab === t.key ? 700 : 500,
                  fontSize: "0.8125rem",
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
              >
                {t.icon}
                {tl(t.label)}
              </button>
            ))}
          </div>

          {/* Search + Class filter */}
          <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ width: "220px" }}>
              <Input
                placeholder={tl("Search by name or ID...")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search size={14} />}
                rightIcon={
                  search ? (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-muted)", display: "flex" }}
                    >
                      <X size={13} />
                    </button>
                  ) : undefined
                }
              />
            </div>
            <div style={{ width: "150px" }}>
              <Select
                value={selectedClass}
                onChange={(e) => { setSelectedClass(e.target.value); setPage(1); }}
                options={[
                  { value: "All", label: tl("All Classes") },
                  ...availableClasses.map((c) => ({ value: c, label: c })),
                ]}
              />
            </div>
          </div>
        </div>

        {/* Table Card */}
        <Card>
          <CardBody style={{ padding: 0 }}>
            {error ? (
              <div style={{ padding: "2.5rem", textAlign: "center" }}>
                <AlertCircle size={28} color="var(--color-error)" style={{ margin: "0 auto 0.75rem auto", display: "block" }} />
                <p style={{ color: "var(--color-error)", fontWeight: 600, marginBottom: "0.5rem" }}>{tl("Unable to load archived students")}</p>
                <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>{tl(String(error ?? ""))}</p>
                <Button variant="primary" size="sm" icon={<RefreshCw size={14} />} onClick={fetchArchived}>{tl("Retry")}</Button>
              </div>
            ) : isLoading && students.length === 0 ? (
              <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                <Skeleton height="36px" />
                {[...Array(5)].map((_, i) => <Skeleton key={i} height="48px" />)}
              </div>
            ) : !isLoading && students.length === 0 ? (
              <div style={{ padding: "3rem 1.5rem" }}>
                <EmptyState
                  icon={<Archive size={28} />}
                  title={tl("No archived students")}
                  description={tab === "all" ? tl("No students have been graduated or marked as left school yet.") : tab === "Graduated" ? tl("No graduated students found.") : tl("No students marked as left school found.")}
                />
              </div>
            ) : (
              <div style={{ width: "100%", overflowX: "auto", opacity: isLoading ? 0.65 : 1, transition: "opacity 0.15s ease" }}>
                <Table>
                  <Thead>
                    <Tr>
                      <Th>{tl("Student ID")}</Th>
                      <Th>{tl("Student Name")}</Th>
                      <Th>{tl("Father / Guardian")}</Th>
                      <Th>{tl("Class")}</Th>
                      <Th>{tl("Phone")}</Th>
                      <Th>{tl("Archive Reason")}</Th>
                      <Th>{tl("Archived On")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Actions")}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {students.map((student) => (
                      <Tr key={student.id}>
                        <Td>
                          <code style={{ fontSize: "0.8rem", fontWeight: 600, color: "#92400E", backgroundColor: "#FEF3C7", padding: "0.2rem 0.45rem", borderRadius: "var(--radius-xs)" }}>
                            {student.student_id}
                          </code>
                        </Td>
                        <Td>
                          <div
                            style={{ display: "flex", alignItems: "center", gap: "0.55rem", cursor: "pointer" }}
                            onClick={() => setSelectedStudent(student)}
                            title={tl("Click to view archived profile and payment history")}
                          >
                            <div style={{ width: "30px", height: "30px", borderRadius: "50%", backgroundColor: "#E2E8F0", color: "#64748B", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.7rem", fontWeight: 700, flexShrink: 0 }}>
                              {`${student.first_name?.[0] || ""}${student.last_name?.[0] || ""}`.toUpperCase()}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, color: "var(--color-primary)", textDecoration: "underline", textUnderlineOffset: "2px" }}>
                                {student.full_name}
                              </div>
                              {student.gender && <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>{tl(String(student.gender ?? ""))}</div>}
                            </div>
                          </div>
                        </Td>
                        <Td style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>{student.father_name}</Td>
                        <Td>
                          <strong style={{ fontSize: "0.8125rem" }}>{student.class_name}</strong>
                          {student.section && <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginLeft: "0.2rem" }}>({student.section})</span>}
                        </Td>
                        <Td style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>{student.guardian_phone}</Td>
                        <Td>
                          {student.archive_reason === "Graduated" ? (
                            <Badge variant="warning">
                              <GraduationCap size={11} style={{ marginRight: "3px" }} />
                              {tl("Graduated")} </Badge>
                          ) : (
                            <Badge variant="neutral">
                              <LogOut size={11} style={{ marginRight: "3px" }} />
                              {tl("Left School")} </Badge>
                          )}
                        </Td>
                        <Td style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                          {formatArchiveDate(student.archived_at)}
                        </Td>
                        <Td style={{ textAlign: "right" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "0.4rem" }}>
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<Eye size={12} />}
                              onClick={() => setSelectedStudent(student)}
                            >
                              {tl("Profile")} </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              icon={<RotateCcw size={12} />}
                              onClick={() => setRestoreTarget(student)}
                              title={tl("Restore to Active")}
                            >
                              {tl("Restore")} </Button>
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && !isLoading && !error && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "1rem 1.5rem", borderTop: "1px solid var(--color-border)", backgroundColor: "var(--color-surface)" }}>
                <div style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)" }}>
                  {tl("Showing")} {(page - 1) * pageSize + 1} – {Math.min(page * pageSize, total)}  {tl("of")} {total}  {tl("archived students")} </div>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <Button variant="outline" size="sm" icon={<ChevronLeft size={14} />} onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>{tl("Previous")}</Button>
                  <Button variant="outline" size="sm" icon={<ChevronRight size={14} />} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>{tl("Next")}</Button>
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        {/* Archived Student Profile & History Modal */}
        <ArchivedStudentProfileModal
          student={selectedStudent}
          isOpen={Boolean(selectedStudent)}
          onClose={() => setSelectedStudent(null)}
          onRestore={(st) => {
            setSelectedStudent(null);
            setRestoreTarget(st);
          }}
        />


        {/* Restore Confirmation */}
        <ConfirmationDialog
          isOpen={Boolean(restoreTarget)}
          onClose={() => setRestoreTarget(null)}
          onConfirm={handleRestore}
          title={tl("Restore Student to Active")}
          message={tlf("Are you sure you want to restore {0} ({1}) to Active status? They will reappear in the main Student Directory and become eligible for fee generation.", restoreTarget?.full_name, restoreTarget?.student_id)}
          confirmLabel={tl("Restore Student")}
          cancelLabel={tl("Cancel")}
          variant="primary"
        />

        {/* Graduate Entire Class Dialog */}
        {isGraduateClassDialogOpen && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(0,0,0,0.45)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 1000,
            }}
            onClick={() => setIsGraduateClassDialogOpen(false)}
          >
            <div
              style={{
                backgroundColor: "#FFFFFF",
                borderRadius: "var(--radius-lg)",
                padding: "2rem",
                maxWidth: "420px",
                width: "90vw",
                boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "1rem" }}>
                <div style={{ width: "40px", height: "40px", borderRadius: "var(--radius-md)", backgroundColor: "#FEF3C7", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <GraduationCap size={20} color="#D97706" />
                </div>
                <h2 style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>{tl("Graduate Entire Class")}</h2>
              </div>

              <p style={{ fontSize: "0.8375rem", color: "var(--color-text-secondary)", marginBottom: "1.25rem", lineHeight: 1.6 }}>{tl("Select a class to graduate all current students at once. They will be archived as \"Graduated\" and removed from active fee generation. This action cannot be undone without manually restoring each student.")}</p>

              <div style={{ marginBottom: "1.25rem" }}>
                <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", display: "block", marginBottom: "0.4rem" }}>
                  {tl("Select Class to Graduate")} </label>
                <Select
                  value={graduateClassInput}
                  onChange={(e) => setGraduateClassInput(e.target.value)}
                  options={[
                    { value: "All", label: "— Select a class —" },
                    ...availableClasses.map((c) => ({ value: c, label: c })),
                  ]}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
                <Button variant="outline" onClick={() => setIsGraduateClassDialogOpen(false)}>{tl("Cancel")}</Button>
                <Button
                  variant="primary"
                  icon={<GraduationCap size={14} />}
                  isLoading={isGraduating}
                  disabled={isGraduating || graduateClassInput === "All"}
                  onClick={() => {
                    setGraduateClassTarget(graduateClassInput);
                    handleGraduateClass();
                  }}
                  style={{ backgroundColor: "#D97706", borderColor: "#D97706" }}
                >
                  {tl("Graduate Class")} </Button>
              </div>
            </div>
          </div>
        )}

      </div>
    </AppShell>
  );
}
