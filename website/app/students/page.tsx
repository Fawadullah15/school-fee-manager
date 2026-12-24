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
  const { t } = useLanguage();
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
        console.error("Failed to load classes:", err);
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
      console.error("Failed to fetch active students:", err);
      setError(err?.message || "Unable to load student directory. Please try again.");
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
      if (editingStudent) {
        await updateStudent(editingStudent.id, data);
        success("Student Updated", `${data.first_name} ${data.last_name || ""} has been updated.`);
      } else {
        const newStudent = await createStudent(data);
        if (siblingAnchorStudentId && newStudent?.id) {
          try {
            await linkSiblings(siblingAnchorStudentId, newStudent.id);
          } catch (siblingErr: any) {
            console.error("Failed to link sibling during enrollment:", siblingErr);
          }
        }
        success("Student Enrolled", `${data.first_name} ${data.last_name || ""} enrolled successfully.`);
      }
      setIsFormOpen(false);
      setEditingStudent(null);
      await fetchStudentList();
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
      const label = reason === "Graduated" ? "graduated" : "marked as left school";
      success(
        reason === "Graduated" ? "Student Graduated" : "Student Left School",
        `${student.full_name} has been ${label}. All historical records are preserved.`
      );
      setArchiveTarget(null);
      await fetchStudentList();
    } catch (err: any) {
      toastError("Archive Failed", err?.message || "Could not archive student. Please try again.");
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
              Enroll students, assign grade classes, configure monthly tuition fees, and maintain records.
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
              <span>Active Students: {activeCount || total}</span>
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
                  Unable to load students
                </h3>
                <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
                  {error}
                </p>
                <Button variant="primary" size="sm" icon={<RefreshCw size={14} />} onClick={fetchStudentList}>
                  Retry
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
                  justifyContent: "space-between",
                  padding: "1rem 1.5rem",
                  borderTop: "1px solid var(--color-border)",
                  backgroundColor: "var(--color-surface)",
                }}
              >
                <div style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)" }}>
                  Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, total)} of {total} students
                </div>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<ChevronLeft size={14} />}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<ChevronRight size={14} />}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                  >
                    Next
                  </Button>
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
              ? "Graduate Student"
              : "Mark Student as Left School"
          }
          message={
            archiveTarget?.reason === "Graduated"
              ? `Are you sure you want to mark ${archiveTarget?.student.full_name} (${archiveTarget?.student.student_id}) as Graduated? They will be moved to Settings → Archived Students. All fee history and payment records are preserved.`
              : `Are you sure you want to mark ${archiveTarget?.student.full_name} (${archiveTarget?.student.student_id}) as Left School? They will be moved to Settings → Archived Students. All fee history and payment records are preserved.`
          }
          confirmLabel={archiveTarget?.reason === "Graduated" ? "Graduate Student" : "Mark as Left School"}
          cancelLabel="Cancel"
          variant="warning"
        />

      </div>
    </AppShell>
  );
}
