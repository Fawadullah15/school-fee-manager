"use client";

import React from "react";
import { useLanguage } from "@/lib/i18n-context";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import { Student } from "@/types/student";
import { useAuth } from "@/lib/auth-context";

import { Eye, Edit2, UserPlus, Users, MessageSquare, GraduationCap, LogOut } from "lucide-react";

export interface StudentTableProps {
  students: Student[];
  isLoading?: boolean;
  isFiltered?: boolean;
  onView: (student: Student) => void;
  onEdit: (student: Student) => void;
  /** Legacy toggle — kept for profile modal compatibility */
  onToggleStatus?: (student: Student) => void;
  onArchive: (student: Student, reason: "Graduated" | "Left") => void;
  onAddStudent: () => void;
  onWhatsAppReminder?: (student: Student) => void;
}

/** Return status badge variant and label */
function statusBadge(student: Student): { variant: "success" | "neutral" | "warning"; label: string } {
  if (student.status === "Active") return { variant: "success", label: "active" };
  if (student.status === "Graduated") return { variant: "warning", label: "graduated" };
  if (student.status === "Left") return { variant: "neutral", label: "leftSchool" };
  return { variant: "success", label: "active" };
}

const iconBtn = (color?: string): React.CSSProperties => ({
  padding: "0.35rem",
  borderRadius: "var(--radius-xs)",
  backgroundColor: "var(--color-surface)",
  border: "1px solid var(--color-border)",
  color: color || "var(--color-text-secondary)",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  transition: "color 0.15s, background 0.15s",
});

export const StudentTable: React.FC<StudentTableProps> = ({
  students,
  isLoading = false,
  isFiltered = false,
  onView,
  onEdit,
  onArchive,
  onAddStudent,
  onWhatsAppReminder,
}) => {
  const { canManageStudents } = useAuth();
  const { t } = useLanguage();

  if (isLoading && students.length === 0) {
    return (
      <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <Skeleton height="36px" />
        <Skeleton height="42px" />
        <Skeleton height="42px" />
        <Skeleton height="42px" />
        <Skeleton height="42px" />
      </div>
    );
  }

  if (!isLoading && students.length === 0) {
    return (
      <div style={{ padding: "3rem 1.5rem" }}>
        {isFiltered ? (
          <EmptyState
            icon={<Users size={28} />}
            title="No students match your search"
            description="Try adjusting your search query, class filter, or status filter to find enrolled students."
          />
        ) : (
          <EmptyState
            icon={<UserPlus size={28} />}
            title="No students registered yet"
            description="Add your first student to establish class enrollment, configure tuition fees, and start managing collections."
            action={
              <Button variant="primary" size="sm" onClick={onAddStudent}>
                + Add First Student
              </Button>
            }
          />
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        width: "100%",
        overflowX: "auto",
        opacity: isLoading ? 0.65 : 1,
        transition: "opacity 0.15s ease",
        position: "relative",
      }}
    >
      <Table>
        <Thead>
          <Tr>
            <Th>{t("studentId")}</Th>
            <Th>{t("studentName")}</Th>
            <Th>{t("fatherGuardian")}</Th>
            <Th>{t("classSection")}</Th>
            <Th>{t("phoneNumber")}</Th>
            <Th>{t("monthlyFee")}</Th>
            <Th>{t("status")}</Th>
            <Th style={{ textAlign: "right" }}>{t("actions")}</Th>
          </Tr>
        </Thead>
        <Tbody>
          {students.map((student) => {
            const hasDiscount = student.discount > 0;
            const { variant, label } = statusBadge(student);
            const isCurrent = student.status === "Active";


            return (
              <Tr key={student.id}>
                
                {/* Student ID */}
                <Td>
                  <code
                    style={{
                      fontSize: "0.8rem",
                      fontWeight: 600,
                      color: "var(--color-primary)",
                      backgroundColor: "var(--color-secondary)",
                      padding: "0.2rem 0.45rem",
                      borderRadius: "var(--radius-xs)",
                    }}
                  >
                    {student.student_id}
                  </code>
                </Td>

                {/* Student Name with Avatar */}
                <Td>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                    <div
                      style={{
                        width: "32px",
                        height: "32px",
                        borderRadius: "var(--radius-full)",
                        backgroundColor: "var(--color-secondary)",
                        color: "var(--color-primary)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      {`${student.first_name?.[0] || ""}${student.last_name?.[0] || ""}`.toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, color: "var(--color-text)" }}>
                        {student.full_name}
                      </div>
                      {student.gender && (
                        <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
                          {student.gender}
                        </div>
                      )}
                    </div>
                  </div>
                </Td>

                {/* Father Name */}
                <Td style={{ color: "var(--color-text)", fontSize: "0.8125rem" }}>
                  {student.father_name}
                </Td>

                {/* Class & Section */}
                <Td>
                  <strong style={{ color: "var(--color-text)", fontSize: "0.8125rem" }}>
                    {student.class_name}
                  </strong>
                  {student.section && (
                    <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginLeft: "0.25rem" }}>
                      ({student.section})
                    </span>
                  )}
                </Td>

                {/* Guardian Phone */}
                <Td style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                  {student.guardian_phone}
                </Td>

                {/* Fee Info */}
                <Td>
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                    <strong style={{ color: "var(--color-text)", fontSize: "0.8125rem" }}>
                      {student.formatted_net_fee}
                    </strong>
                    {hasDiscount && (
                      <span style={{ fontSize: "0.7rem", color: "var(--color-success)" }}>
                        Includes {student.formatted_discount} concession
                      </span>
                    )}
                  </div>
                </Td>

                {/* Status Badge */}
                <Td>
                  <Badge variant={variant}>{t(label as "active" | "graduated" | "leftSchool")}</Badge>
                </Td>

                {/* Actions */}
                <Td style={{ textAlign: "right" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "0.35rem" }}>
                    
                    {/* WhatsApp Fee Reminder */}
                    {onWhatsAppReminder && isCurrent && (
                      <button
                        onClick={() => onWhatsAppReminder(student)}
                        title="Send WhatsApp Fee Reminder"
                        aria-label="Send WhatsApp fee reminder"
                        style={iconBtn()}
                        onMouseEnter={(e) => (e.currentTarget.style.color = "#059669")}
                        onMouseLeave={(e) => (e.currentTarget.style.color = "var(--color-text-secondary)")}
                      >
                        <MessageSquare size={14} />
                      </button>
                    )}

                    {/* View Profile */}
                    <button
                      onClick={() => onView(student)}
                      title="View Student Profile"
                      aria-label="View student profile"
                      style={iconBtn()}
                      onMouseEnter={(e) => (e.currentTarget.style.color = "var(--color-primary)")}
                      onMouseLeave={(e) => (e.currentTarget.style.color = "var(--color-text-secondary)")}
                    >
                      <Eye size={14} />
                    </button>

                    {/* Edit — only for current students with manage permissions */}
                    {isCurrent && canManageStudents && (
                      <button
                        onClick={() => onEdit(student)}
                        title="Edit Student"
                        style={iconBtn()}
                        onMouseEnter={(e) => (e.currentTarget.style.color = "var(--color-primary)")}
                        onMouseLeave={(e) => (e.currentTarget.style.color = "var(--color-text-secondary)")}
                      >
                        <Edit2 size={14} />
                      </button>
                    )}

                    {/* Graduate — only for current students with manage permissions */}
                    {isCurrent && canManageStudents && (
                      <button
                        onClick={() => onArchive(student, "Graduated")}
                        title="Graduate Student"
                        aria-label="Mark student as graduated"
                        style={iconBtn()}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.color = "#D97706";
                          e.currentTarget.style.backgroundColor = "#FEF3C7";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.color = "var(--color-text-secondary)";
                          e.currentTarget.style.backgroundColor = "var(--color-surface)";
                        }}
                      >
                        <GraduationCap size={14} />
                      </button>
                    )}

                    {/* Left School — only for current students with manage permissions */}
                    {isCurrent && canManageStudents && (
                      <button
                        onClick={() => onArchive(student, "Left")}
                        title="Mark as Left School"
                        aria-label="Mark student as left school"
                        style={iconBtn()}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.color = "#64748B";
                          e.currentTarget.style.backgroundColor = "#F1F5F9";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.color = "var(--color-text-secondary)";
                          e.currentTarget.style.backgroundColor = "var(--color-surface)";
                        }}
                      >
                        <LogOut size={14} />
                      </button>
                    )}
                  </div>

                </Td>

              </Tr>
            );
          })}
        </Tbody>
      </Table>
    </div>
  );
};
