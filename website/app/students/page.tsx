"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { StudentFilterBar } from "@/components/students/StudentFilterBar";
import { StudentTable } from "@/components/students/StudentTable";
import { StudentFormModal } from "@/components/students/StudentFormModal";
import { StudentProfileModal } from "@/components/students/StudentProfileModal";
import { WhatsAppReminderModal } from "@/components/students/WhatsAppReminderModal";
import {
  getStudents,
  createStudent,
  updateStudent,
  archiveStudent,
  getAvailableClasses,
  linkSiblings,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import { StudentImportPanel } from "@/components/students/StudentImportPanel";
import { Student, StudentFormData } from "@/types/student";
import {
  Users,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  RefreshCw,
  Upload,
} from "lucide-react";


export default function StudentsPage() {
  const { isAuthenticated } = useAuth();
  const { t , tl, tlf } = useLanguage();
  const [showImport, setShowImport] = useState<boolean>(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [activeCount, setActiveCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [page, setPage] = useState<number>(1);
  const pageSize = 20;

  // Filters
  const [search, setSearch] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [selectedClass, setSelectedClass] = useState<string>("All");
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);

  // UI State
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Modal States
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [viewingStudent, setViewingStudent] = useState<Student | null>(null);
  const [reminderStudent, setReminderStudent] = useState<Student | null>(null);

  // Archive confirmation state
  const [archiveTarget, setArchiveTarget] = useState<{
    student: Student;
    reason: "Graduated" | "Left";
  } | null>(null);

  const { success, error: toastError } = useToast();

  // Search debounce (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Load available classes on mount
  useEffect(() => {
    if (!isAuthenticated) return;
    async function loadClasses() {
      try {
        const classes = await getAvailableClasses();
        setAvailableClasses(classes);
      } catch (err) {
        console.error(tl("Failed to load classes:"), err);
      }
    }
    loadClasses();
  }, [isAuthenticated]);

  // Fetch Students (Strictly Active Students Only)
  const fetchStudentList = useCallback(async () => {
    if (!isAuthenticated) {
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      setError(null);
      const res = await getStudents({
        search: debouncedSearch,
        class_name: selectedClass,
        status: "Active",
        page,
        page_size: pageSize,
      });
      setStudents(res.items);
      setTotal(res.total);
      setActiveCount(res.active_count);
      setTotalPages(res.total_pages);
    } catch (err: any) {
      console.error(tl("Failed to fetch active students:"), err);
      setError(err?.message || tl("Unable to load student directory. Please try again."));
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, selectedClass, page, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchStudentList();
    }
  }, [fetchStudentList, isAuthenticated]);



  // Handlers
  const handleOpenAdd = () => {
    setEditingStudent(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (student: Student) => {
    setEditingStudent(student);
    setIsFormOpen(true);
  };

  const handleSaveStudent = async (data: StudentFormData, siblingAnchorStudentId?: number) => {
    setIsSubmitting(true);
    try {
      let savedId: number | undefined;
      if (editingStudent) {
        savedId = editingStudent.id;
        await updateStudent(editingStudent.id, data);
        success(tl("Student Updated"), tlf("{0} {1} has been updated.", data.first_name, data.last_name || ""));
      } else {
        const newStudent = await createStudent(data);
        savedId = newStudent?.id;
        if (siblingAnchorStudentId && newStudent?.id) {
          try {
            await linkSiblings(siblingAnchorStudentId, newStudent.id);
          } catch (siblingErr: any) {
            console.error(tl("Failed to link sibling during enrollment:"), siblingErr);
          }
        }
        success(tl("Student Enrolled"), tlf("{0} {1} enrolled successfully.", data.first_name, data.last_name || ""));
      }
      setIsFormOpen(false);
      setEditingStudent(null);
      await fetchStudentList();
      return savedId;
    } catch (err: any) {
      throw err; // Re-throw to be captured in modal's friendly alert
    } finally {
      setIsSubmitting(false);
    }
  };

  /** Opens the archive confirmation dialog */
  const handleArchiveRequest = (student: Student, reason: "Graduated" | "Left") => {
    // Close profile modal first if open
    setViewingStudent(null);
    setArchiveTarget({ student, reason });
  };


  /** Executes the archive after confirmation */
  const confirmArchive = async () => {
    if (!archiveTarget) return;
    const { student, reason } = archiveTarget;
    try {
      await archiveStudent(student.id, reason);
      const label = reason === "Graduated" ? "graduated" : tl("marked as left school");
      success(
        reason === "Graduated" ? tl("Student Graduated") : tl("Student Left School"),
        tlf("{0} has been {1}. All historical records are preserved.", student.full_name, label)
      );
      setArchiveTarget(null);
      await fetchStudentList();
    } catch (err: any) {
      toastError(tl("Archive Failed"), err?.message || tl("Could not archive student. Please try again."));
    }
  };

  const isFiltered = Boolean(debouncedSearch || selectedClass !== "All");

  return (
    <AppShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        
        {/* Header & Stats Bar */}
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
              {t("studentManagement")}
            </h1>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", margin: 0 }}>
              {t("studentsOverview")}
            </p>
          </div>

          {/* Quick Metrics Badges */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            
            {/* Active Enrolled Count Badge */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.45rem 0.85rem",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--color-success-light)",
                color: "var(--color-success)",
                fontSize: "0.8125rem",
                fontWeight: 600,
              }}
            >
              <UserCheck size={14} />
              <span>{t("activeStudents")}: {activeCount || total}</span>
            </div>

            <Button
              variant="outline"
              size="md"
              icon={<Upload size={14} />}
              onClick={() => setShowImport((v) => !v)}
              aria-expanded={showImport}
            >
              {t("importStudents")}
            </Button>

          </div>
        </div>

        {showImport && (
          <StudentImportPanel
            onClose={() => setShowImport(false)}
            onImported={() => { fetchStudentList(); }}
          />
        )}

        {/* Filter Bar */}
        <StudentFilterBar
          search={search}
          onSearchChange={setSearch}
          selectedClass={selectedClass}
          onClassChange={(c) => {
            setSelectedClass(c);
            setPage(1);
          }}
          availableClasses={availableClasses}
          onAddStudent={handleOpenAdd}
        />


        {/* Main Students Table Card */}
        <Card>
          <CardBody style={{ padding: 0 }}>
            {error ? (
              <div style={{ padding: "2.5rem", textAlign: "center", backgroundColor: "var(--color-error-light)" }}>
                <AlertCircle size={28} color="var(--color-error)" style={{ margin: "0 auto 0.75rem auto", display: "block" }} />
                <h3 style={{ fontSize: "1rem", fontWeight: 600, color: "var(--color-error)", marginBottom: "0.25rem" }}>
                  {t("unableToLoadStudents")}
                </h3>
                <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
                  {tl(String(error ?? ""))}
                </p>
                <Button variant="primary" size="sm" icon={<RefreshCw size={14} />} onClick={fetchStudentList}>
                  {t("retry")}
                </Button>
              </div>
            ) : (
              <StudentTable
                students={students}
                isLoading={isLoading}
                isFiltered={isFiltered}
                onView={(student) => setViewingStudent(student)}
                onEdit={handleOpenEdit}
                onArchive={handleArchiveRequest}
                onAddStudent={handleOpenAdd}
                onWhatsAppReminder={(student) => setReminderStudent(student)}
              />
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem",
                  padding: "1rem 1.5rem",
                  borderTop: "1px solid var(--color-border)",
                  backgroundColor: "var(--color-surface)",
                }}
              >
                <div style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)" }}>
                  {t("showing")} {(page - 1) * pageSize + 1} {t("to")} {Math.min(page * pageSize, total)} {t("of")} {total} {t("students")}
                </div>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <Button
                    variant="outline"
                                        icon={<ChevronLeft size={14} />}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                  >{t("previous")}</Button>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<ChevronRight size={14} />}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                  >{t("next")}</Button>
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        {/* Modal 1: Add / Edit Student Form */}
        <StudentFormModal
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          onSubmit={handleSaveStudent}
          initialData={editingStudent}
          isLoading={isSubmitting}
        />


        {/* Modal 2: Student Profile Drawer/Modal */}
        <StudentProfileModal
          student={viewingStudent}
          isOpen={Boolean(viewingStudent)}
          onClose={() => setViewingStudent(null)}
          onEdit={handleOpenEdit}
          onArchive={handleArchiveRequest}
          onWhatsAppReminder={(student) => setReminderStudent(student)}
        />

        {/* Modal 3: WhatsApp Fee Reminder Modal */}
        <WhatsAppReminderModal
          student={reminderStudent}
          isOpen={Boolean(reminderStudent)}
          onClose={() => setReminderStudent(null)}
          onEditStudent={(student) => {
            setReminderStudent(null);
            handleOpenEdit(student);
          }}
        />

        {/* Archive Confirmation Dialog */}
        <ConfirmationDialog
          isOpen={Boolean(archiveTarget)}
          onClose={() => setArchiveTarget(null)}
          onConfirm={confirmArchive}
          title={
            archiveTarget?.reason === "Graduated"
              ? t("graduateStudent")
              : t("markAsLeft")
          }
          message={
            archiveTarget?.reason === "Graduated"
              ? tlf("Are you sure you want to mark {0} ({1}) as Graduated? They will be moved to Settings → Archived Students. All fee history and payment records are preserved.", archiveTarget?.student.full_name, archiveTarget?.student.student_id)
              : tlf("Are you sure you want to mark {0} ({1}) as Left School? They will be moved to Settings → Archived Students. All fee history and payment records are preserved.", archiveTarget?.student.full_name, archiveTarget?.student.student_id)
          }
          confirmLabel={archiveTarget?.reason === "Graduated" ? t("graduateStudent") : t("markAsLeft")}
          cancelLabel={t("cancel")}
          variant="warning"
        />

      </div>
    </AppShell>
  );
}
