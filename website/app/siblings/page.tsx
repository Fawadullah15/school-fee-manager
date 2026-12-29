"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card } from "@/components/ui/Card";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { formatCurrency, sanitizeText } from "@/lib/formatters";
import {
  StudentSiblingItem,
  StudentWithSiblings,
  SiblingConcessionPayload,
} from "@/types/sibling";
import { StudentFormData } from "@/types/student";
import {
  searchStudentsForSiblings,
  getStudentWithSiblings,
  linkSiblings,
  unlinkSiblings,
  enrollSiblingStudent,
  applySiblingConcession,
} from "@/lib/api";
import { AddSiblingModal } from "@/components/siblings/AddSiblingModal";
import { SiblingConcessionModal } from "@/components/siblings/SiblingConcessionModal";
import { StudentSiblingCard } from "@/components/siblings/StudentSiblingCard";
import {
  Users2,
  UserPlus,
  Search,
  Sparkles,
  RefreshCw,
  User,
  GraduationCap,
  ExternalLink,
  ChevronRight,
  ArrowLeft,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function SiblingsPage() {
  const { tl , tlf } = useLanguage();
  const { isViewer } = useAuth();
  const { success, error } = useToast();
  const canManage = !isViewer;

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [students, setStudents] = useState<StudentSiblingItem[]>([]);
  const [selectedStudentWithSiblings, setSelectedStudentWithSiblings] = useState<StudentWithSiblings | null>(null);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [targetStudentForAdd, setTargetStudentForAdd] = useState<StudentSiblingItem | null>(null);

  const [isConcessionModalOpen, setIsConcessionModalOpen] = useState(false);
  const [targetStudentForConcession, setTargetStudentForConcession] = useState<StudentSiblingItem | null>(null);

  // Confirmation dialog
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    action: () => Promise<void>;
  }>({
    isOpen: false,
    title: "",
    message: "",
    action: async () => {},
  });

  const loadStudentList = useCallback(async (query: string = "") => {
    setIsLoadingList(true);
    try {
      const results = await searchStudentsForSiblings(query, 60);
      setStudents(results);
    } catch (err: any) {
      console.error(tl("Failed to load students:"), err);
      error(tl("Failed to load students"), err.message);
    } finally {
      setIsLoadingList(false);
    }
  }, [error]);

  useEffect(() => {
    loadStudentList(debouncedSearch);
  }, [debouncedSearch, loadStudentList]);

  // Load a student's full sibling view
  const handleSelectStudentFocus = async (studentId: number) => {
    setIsLoadingDetails(true);
    try {
      const data = await getStudentWithSiblings(studentId);
      setSelectedStudentWithSiblings(data);
    } catch (err: any) {
      error(tl("Failed to load student siblings"), err.message);
    } finally {
      setIsLoadingDetails(false);
    }
  };

  // Handler: Add existing sibling
  const handleLinkSibling = async (targetStudentId: number, selectedStudentId: number) => {
    setActionLoading(true);
    try {
      const updated = await linkSiblings(targetStudentId, selectedStudentId);
      success(tl("Success"), tl("Sibling relationship created successfully."));
      setSelectedStudentWithSiblings(updated);
      await loadStudentList(search);
    } catch (err: any) {
      throw err;
    } finally {
      setActionLoading(false);
    }
  };

  // Handler: Enroll new student as sibling
  const handleEnrollSibling = async (anchorStudentId: number, formData: StudentFormData) => {
    setActionLoading(true);
    try {
      const updated = await enrollSiblingStudent(anchorStudentId, formData);
      success(tl("Success"), tlf("Student '{0}' enrolled and linked as sibling.", formData.first_name));
      setSelectedStudentWithSiblings(updated);
      await loadStudentList(search);
    } catch (err: any) {
      throw err;
    } finally {
      setActionLoading(false);
    }
  };

  // Handler: Remove sibling relationship
  const handleRemoveSibling = (student1: StudentSiblingItem, student2: StudentSiblingItem) => {
    setConfirmDialog({
      isOpen: true,
      title: tl("Remove Sibling Relationship"),
      message: tlf("Are you sure you want to remove the sibling relationship between '{0}' and '{1}'? Neither student will be deleted.", student1.full_name, student2.full_name),
      action: async () => {
        setActionLoading(true);
        try {
          const updated = await unlinkSiblings(student1.id, student2.id);
          success(tl("Success"), tl("Sibling relationship removed."));
          setSelectedStudentWithSiblings(updated);
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          await loadStudentList(search);
        } catch (err: any) {
          error(tl("Error removing sibling"), err.message);
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  // Handler: Apply Concession
  const handleApplyConcession = async (data: SiblingConcessionPayload) => {
    setActionLoading(true);
    try {
      await applySiblingConcession(data);
      success(tl("Success"), tl("Sibling fee concession updated."));
      setIsConcessionModalOpen(false);

      // Refresh currently selected focus student if active
      if (selectedStudentWithSiblings) {
        const refreshed = await getStudentWithSiblings(selectedStudentWithSiblings.student.id);
        setSelectedStudentWithSiblings(refreshed);
      }
      await loadStudentList(search);
    } catch (err: any) {
      throw err;
    } finally {
      setActionLoading(false);
    }
  };

  const openAddModal = (student: StudentSiblingItem) => {
    setTargetStudentForAdd(student);
    setIsAddModalOpen(true);
  };

  const openConcessionModal = (student: StudentSiblingItem) => {
    setTargetStudentForConcession(student);
    setIsConcessionModalOpen(true);
  };

  return (
    <AppShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        {/* Page Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <h1 style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--color-text)", margin: 0 }}>
              {tl("Sibling Management")} </h1>
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", margin: "0.25rem 0 0" }}>{tl("Search students to view family relationships, link siblings, and configure fee discounts.")}</p>
          </div>

          <div style={{ display: "flex", gap: "0.75rem" }}>
            <Button
              variant="outline"
              onClick={() => {
                loadStudentList(search);
                if (selectedStudentWithSiblings) {
                  handleSelectStudentFocus(selectedStudentWithSiblings.student.id);
                }
              }}
              disabled={isLoadingList}
              icon={<RefreshCw size={15} className={isLoadingList ? "animate-spin" : ""} />}
            >
              {tl("Refresh")} </Button>
          </div>
        </div>

        {/* Selected Student Active Section */}
        {selectedStudentWithSiblings && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: "0.8125rem", fontWeight: 700, textTransform: "uppercase", color: "var(--color-primary)" }}>
                {tl("Active Student Focus")} </div>
              <button
                type="button"
                onClick={() => setSelectedStudentWithSiblings(null)}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--color-text-secondary)",
                  fontSize: "0.8125rem",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.25rem",
                }}
              >
                <ArrowLeft size={14} />  {tl("Back to Search List")} </button>
            </div>

            <StudentSiblingCard
              data={selectedStudentWithSiblings}
              canManage={canManage}
              onAddSiblingClick={openAddModal}
              onRemoveSiblingClick={handleRemoveSibling}
              onSelectSiblingAsFocus={handleSelectStudentFocus}
              onConfigureConcession={openConcessionModal}
            />
          </div>
        )}

        {/* Search Field at Top */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)" }}>
            {tl("Search Student")} </div>
          <div style={{ maxWidth: "600px" }}>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tl("Search student by name, ID, class, father name...")}
              leftIcon={<Search size={16} color="var(--color-text-muted)" />}
            />
          </div>
        </div>

        {/* Student Search Results / Registry Table */}
        <Card>
          <div style={{ padding: "0.5rem 0" }}>
            {isLoadingList ? (
              <div style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
                <RefreshCw size={24} className="animate-spin" style={{ margin: "0 auto 0.75rem" }} />
                <div>{tl("Searching students...")}</div>
              </div>
            ) : students.length === 0 ? (
              <div style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
                <Users2 size={36} style={{ opacity: 0.35, margin: "0 auto 0.75rem" }} />
                <h3 style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {tl("No students found")} </h3>
                <p style={{ fontSize: "0.8125rem", margin: "0.25rem 0 0" }}>
                  {search ? tlf("No student records matched \"{0}\".", search) : tl("No active students found in the school registry.")}
                </p>
              </div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
                  <thead>
                    <tr style={{ backgroundColor: "var(--color-background-subtle, #F8FAFC)", borderBottom: "1px solid var(--color-border)", textAlign: "left" }}>
                      <th style={{ padding: "0.75rem 1.25rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>{tl("Student Name")}</th>
                      <th style={{ padding: "0.75rem 1.25rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>{tl("Class & Section")}</th>
                      <th style={{ padding: "0.75rem 1.25rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>{tl("Student ID")}</th>
                      <th style={{ padding: "0.75rem 1.25rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>{tl("Parent / Guardian")}</th>
                      <th style={{ padding: "0.75rem 1.25rem", fontWeight: 600, color: "var(--color-text-secondary)", textAlign: "center" }}>{tl("Siblings")}</th>
                      <th style={{ padding: "0.75rem 1.25rem", fontWeight: 600, color: "var(--color-text-secondary)", textAlign: "right" }}>{tl("Actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((student) => {
                      const isCurrentlyActive = selectedStudentWithSiblings?.student.id === student.id;
                      return (
                        <tr
                          key={student.id}
                          style={{
                            borderBottom: "1px solid var(--color-border)",
                            backgroundColor: isCurrentlyActive ? "rgba(37, 99, 235, 0.05)" : "#FFFFFF",
                            transition: "background-color 0.15s ease",
                          }}
                        >
                          <td style={{ padding: "0.85rem 1.25rem" }}>
                            <div style={{ fontWeight: 700, color: "var(--color-text)", fontSize: "0.875rem" }}>
                              {sanitizeText(student.full_name) || tl("Student")}
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                              {tl("Phone:")} {sanitizeText(student.guardian_phone) || "—"}
                            </div>
                          </td>

                          <td style={{ padding: "0.85rem 1.25rem" }}>
                            <span
                              style={{
                                padding: "0.2rem 0.5rem",
                                borderRadius: "var(--radius-xs)",
                                backgroundColor: "var(--color-background-subtle, #F1F5F9)",
                                fontWeight: 600,
                                fontSize: "0.75rem",
                                color: "var(--color-text)",
                              }}
                            >
                              {sanitizeText(student.class_name)}{student.section ? `-${sanitizeText(student.section)}` : ""}
                            </span>
                          </td>

                          <td style={{ padding: "0.85rem 1.25rem", color: "var(--color-text)", fontWeight: 600 }}>
                            {sanitizeText(student.student_id)}
                          </td>

                          <td style={{ padding: "0.85rem 1.25rem", color: "var(--color-text-secondary)" }}>
                            {sanitizeText(student.father_name) || "—"}
                          </td>

                          <td style={{ padding: "0.85rem 1.25rem", textAlign: "center" }}>
                            {student.sibling_count > 0 ? (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "0.25rem",
                                  padding: "0.2rem 0.6rem",
                                  borderRadius: "9999px",
                                  backgroundColor: "#EFF6FF",
                                  color: "var(--color-primary)",
                                  fontWeight: 700,
                                  fontSize: "0.75rem",
                                }}
                              >
                                <Users2 size={13} /> {student.sibling_count} {student.sibling_count === 1 ? tl("Sibling") : tl("Siblings")}
                              </span>
                            ) : (
                              <span style={{ color: "#94A3B8", fontSize: "0.75rem" }}>{tl("0 Siblings")}</span>
                            )}
                          </td>

                          <td style={{ padding: "0.85rem 1.25rem", textAlign: "right" }}>
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.4rem" }}>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleSelectStudentFocus(student.id)}
                                icon={<ExternalLink size={13} />}
                              >
                                {tl("View Siblings")} </Button>

                              {canManage && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  onClick={() => openAddModal(student)}
                                  icon={<UserPlus size={13} />}
                                >
                                  {tl("+ Add Sibling")} </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>

        {/* Add Sibling Modal */}
        <AddSiblingModal
          isOpen={isAddModalOpen}
          onClose={() => {
            setIsAddModalOpen(false);
            setTargetStudentForAdd(null);
          }}
          targetStudent={targetStudentForAdd}
          existingSiblingIds={
            selectedStudentWithSiblings && selectedStudentWithSiblings.student.id === targetStudentForAdd?.id
              ? selectedStudentWithSiblings.siblings.map((s) => s.id)
              : []
          }
          onLinkSibling={handleLinkSibling}
          onEnrollSibling={handleEnrollSibling}
          isLoading={actionLoading}
        />

        {/* Sibling Concession Modal */}
        <SiblingConcessionModal
          isOpen={isConcessionModalOpen}
          onClose={() => {
            setIsConcessionModalOpen(false);
            setTargetStudentForConcession(null);
          }}
          student={targetStudentForConcession}
          onApplyConcession={handleApplyConcession}
          isLoading={actionLoading}
        />

        {/* Confirmation Dialog */}
        <ConfirmationDialog
          isOpen={confirmDialog.isOpen}
          onClose={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
          onConfirm={confirmDialog.action}
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={tl("Remove")}
          variant="danger"
          isLoading={actionLoading}
        />
      </div>
    </AppShell>
  );
}
