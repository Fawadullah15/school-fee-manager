"use client";

import React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Student } from "@/types/student";
import { formatCurrency, formatDate } from "@/lib/formatters";
import {
  User,
  Phone,
  GraduationCap,
  DollarSign,
  Receipt,
  Edit2,
  Calendar,
  MessageSquare,
  LogOut,
} from "lucide-react";

import { StudentConcession } from "@/types/fee_structure";
import { MonthlyFee } from "@/types/monthly_fee";
import { StudentEnrollmentHistoryItem } from "@/types/academic";
import { getConcessions, getStudentMonthlyFees, getStudentEnrollments } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";

export interface StudentProfileModalProps {
  student: Student | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (student: Student) => void;
  /** Called when Graduate or Left School buttons are clicked in the footer */
  onArchive: (student: Student, reason: "Graduated" | "Left") => void;
  onWhatsAppReminder?: (student: Student) => void;
}

function statusBadgeProps(student: Student): { variant: "success" | "neutral" | "warning"; label: string } {
  if (student.status === "Active") return { variant: "success", label: "Active Student" };
  if (student.status === "Graduated") return { variant: "warning", label: "Graduated" };
  if (student.status === "Left") return { variant: "neutral", label: "Left School" };
  return { variant: "success", label: "Active Student" };
}

export const StudentProfileModal: React.FC<StudentProfileModalProps> = ({
  student,
  isOpen,
  onClose,
  onEdit,
  onArchive,
  onWhatsAppReminder,
}) => {
  const { tl , tlf } = useLanguage();
  const { canManageStudents, canSendWhatsApp } = useAuth();
  const [concessions, setConcessions] = React.useState<StudentConcession[]>([]);
  const [vouchers, setVouchers] = React.useState<MonthlyFee[]>([]);
  const [enrollments, setEnrollments] = React.useState<StudentEnrollmentHistoryItem[]>([]);

  React.useEffect(() => {
    if (student && isOpen) {
      getConcessions(student.id)
        .then((data) => setConcessions(data.filter((c) => c.is_active)))
        .catch((err) => console.error(tl("Failed to load student concessions:"), err));

      getStudentMonthlyFees(student.id)
        .then(setVouchers)
        .catch((err) => console.error(tl("Failed to load student fee vouchers:"), err));

      getStudentEnrollments(student.id)
        .then(setEnrollments)
        .catch((err) => console.error(tl("Failed to load student enrollments:"), err));
    }
  }, [student, isOpen]);

  if (!student) return null;

  const initials = `${student.first_name?.[0] || ""}${student.last_name?.[0] || ""}`.toUpperCase();
  const isCurrent = student.status === "Active";
  const { variant: statusVariant, label: statusLabel } = statusBadgeProps(student);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={tl("Student Profile & Enrollment")}
      maxWidth="720px"
      footer={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", flexWrap: "wrap", gap: "0.5rem" }}>
          {/* Archive actions — only shown for active students if allowed */}
          {isCurrent && canManageStudents ? (
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <Button
                variant="outline"
                size="md"
                icon={<GraduationCap size={14} />}
                onClick={() => onArchive(student, "Graduated")}
                style={{ borderColor: "#D97706", color: "#D97706" }}
              >
                {tl("Graduate")} </Button>
              <Button
                variant="outline"
                size="md"
                icon={<LogOut size={14} />}
                onClick={() => onArchive(student, "Left")}
                style={{ borderColor: "#64748B", color: "#64748B" }}
              >
                {tl("Left School")} </Button>
            </div>
          ) : (
            <div style={{
              fontSize: "0.8rem",
              color: "var(--color-text-muted)",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
            }}>
              <Badge variant={statusVariant}>{statusLabel}</Badge>
              {student.archived_at && (
                <span>· {formatDate(student.archived_at.split("T")[0])}</span>
              )}
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            {onWhatsAppReminder && isCurrent && canSendWhatsApp && (
              <Button
                variant="outline"
                icon={<MessageSquare size={14} color="#059669" />}
                onClick={() => {
                  onClose();
                  onWhatsAppReminder(student);
                }}
              >
                {tl("WhatsApp Reminder")} </Button>
            )}
            <Button variant="outline" onClick={onClose}>
              {tl("Close")} </Button>
            {isCurrent && canManageStudents && (
              <Button
                variant="primary"
                icon={<Edit2 size={14} />}
                onClick={() => {
                  onClose();
                  onEdit(student);
                }}
              >
                {tl("Edit Student")} </Button>
            )}
          </div>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        
        {/* Profile Header Banner */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "1.25rem",
            padding: "1.25rem",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--color-surface)",
            border: "1px solid var(--color-border)",
          }}
        >
          <div
            style={{
              width: "60px",
              height: "60px",
              borderRadius: "var(--radius-full)",
              backgroundColor: student.status !== "Active" ? "#94A3B8" : "var(--color-primary)",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "1.25rem",
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            {initials}
          </div>

          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
                {student.full_name}
              </h2>
              <Badge variant={statusVariant}>{statusLabel}</Badge>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "1rem", fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
              <span>{tl("ID:")} <code style={{ fontWeight: 600, color: "var(--color-primary)" }}>{student.student_id}</code></span>
              <span>•</span>
              <span>{tl("Class:")} <strong>{student.class_name}{student.section ? `-${student.section}` : ""}</strong></span>
              <span>•</span>
              <span>{tl("Enrolled:")} {formatDate(student.admission_date)}</span>
            </div>
            {/* Show archival info if non-active */}
            {student.status !== "Active" && student.archived_at && (
              <div style={{ marginTop: "0.35rem", fontSize: "0.75rem", color: "#94A3B8", display: "flex", alignItems: "center", gap: "0.3rem" }}>
                <Calendar size={11} />
                <span>
                  {student.status === "Graduated" || student.archive_reason === "Graduated" ? tl("Graduated") : tl("Left School")}{' '}{tl("on")}{" "}
                  {formatDate(student.archived_at.split("T")[0])}
                </span>
              </div>
            )}

          </div>
        </div>

        {/* 3-Column Info Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "1rem" }}>
          
          {/* Card 1: Guardian & Contact */}
          <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--color-primary)", marginBottom: "0.75rem" }}>
              <Phone size={15} />
              <strong style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>{tl("Guardian & Contact")}</strong>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", fontSize: "0.8rem" }}>
              <div>
                <span style={{ color: "var(--color-text-muted)" }}>{tl("Father Name:")}</span>
                <div style={{ fontWeight: 600, color: "var(--color-text)" }}>{student.father_name}</div>
              </div>
              <div>
                <span style={{ color: "var(--color-text-muted)" }}>{tl("Phone Number:")}</span>
                <div style={{ fontWeight: 600, color: "var(--color-text)" }}>{student.guardian_phone}</div>
              </div>
              {student.emergency_contact && (
                <div>
                  <span style={{ color: "var(--color-text-muted)" }}>{tl("Emergency:")}</span>
                  <div>{student.emergency_contact}</div>
                </div>
              )}
              {student.address && (
                <div>
                  <span style={{ color: "var(--color-text-muted)" }}>{tl("Address:")}</span>
                  <div style={{ color: "var(--color-text-secondary)" }}>{student.address}</div>
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Academic Profile */}
          <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--color-primary)", marginBottom: "0.75rem" }}>
              <GraduationCap size={15} />
              <strong style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>{tl("Academic Details")}</strong>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", fontSize: "0.8rem" }}>
              <div>
                <span style={{ color: "var(--color-text-muted)" }}>{tl("Class & Section:")}</span>
                <div style={{ fontWeight: 600, color: "var(--color-text)" }}>
                  {student.class_name} {student.section ? tlf("(Section {0})", student.section) : ""}
                </div>
              </div>
              <div>
                <span style={{ color: "var(--color-text-muted)" }}>{tl("Admission Date:")}</span>
                <div style={{ fontWeight: 600, color: "var(--color-text)" }}>{formatDate(student.admission_date)}</div>
              </div>
              {student.gender && (
                <div>
                  <span style={{ color: "var(--color-text-muted)" }}>{tl("Gender:")}</span>
                  <div>{tl(String(student.gender ?? ""))}</div>
                </div>
              )}
              {student.date_of_birth && (
                <div>
                  <span style={{ color: "var(--color-text-muted)" }}>{tl("Date of Birth:")}</span>
                  <div>{formatDate(student.date_of_birth)}</div>
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Fee Structure */}
          <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem", backgroundColor: "var(--color-surface)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--color-primary)", marginBottom: "0.75rem" }}>
              <DollarSign size={15} />
              <strong style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>{tl("Monthly Fee Structure")}</strong>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", fontSize: "0.8rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--color-text-muted)" }}>{tl("Tuition Fee:")}</span>
                <span style={{ fontWeight: 600 }}>{student.formatted_monthly_fee}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--color-text-muted)" }}>{tl("Discount:")}</span>
                <span style={{ color: "var(--color-success)", fontWeight: 600 }}>
                  -{student.formatted_discount}
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  paddingTop: "0.4rem",
                  borderTop: "1px dashed var(--color-border)",
                  marginTop: "0.25rem",
                }}
              >
                <strong style={{ color: "var(--color-text)" }}>{tl("Net Payable:")}</strong>
                <strong style={{ color: "var(--color-primary)", fontSize: "0.95rem" }}>
                  {student.formatted_net_fee}
                </strong>
              </div>
              {concessions.length > 0 && (
                <div style={{ marginTop: "0.4rem", paddingTop: "0.4rem", borderTop: "1px solid var(--color-border)" }}>
                  <span style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", fontWeight: 600 }}>{tl("Active Concessions:")}</span>
                  <div style={{ display: "flex", flexDirection: "column", gap: "2px", marginTop: "2px" }}>
                    {concessions.map((c) => (
                      <div key={c.id} style={{ fontSize: "0.725rem", color: "var(--color-success)", display: "flex", justifyContent: "space-between" }}>
                        <span>• {c.fee_head_name}:</span>
                        <strong>{c.formatted_value}{' '}{tl("off")}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {student.remarks && (
                <div style={{ marginTop: "0.25rem", fontSize: "0.75rem", color: "var(--color-text-secondary)", fontStyle: "italic" }}>
                  "{student.remarks}"
                </div>
              )}
            </div>
          </div>

        </div>

        {/* Section: Academic Enrollment History */}
        <div
          style={{
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-sm)",
            padding: "1rem 1.25rem",
            backgroundColor: "#FFFFFF",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-primary)" }}>
              <GraduationCap size={16} />
              <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>{tl("Academic Enrollment History (")}{enrollments.length})
              </strong>
            </div>
            {enrollments.length > 0 && (
              <Badge variant="neutral">{enrollments.length}  {tl("Session")}{enrollments.length === 1 ? "" : "s"}</Badge>
            )}
          </div>

          {enrollments.length === 0 ? (
            <div style={{ fontSize: "0.775rem", color: "var(--color-text-muted)", margin: 0, textAlign: "center", padding: "0.5rem 0" }}>
              {tl("Current Enrollment:")} <strong>{student.class_name}{student.section ? `-${student.section}` : ""}</strong>  {tl("(Active Session)")} </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", maxHeight: "150px", overflowY: "auto" }}>
              {enrollments.map((enr) => (
                <div
                  key={enr.enrollment_id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0.45rem 0.75rem",
                    borderRadius: "var(--radius-xs)",
                    backgroundColor: enr.is_current_year ? "rgba(37, 99, 235, 0.05)" : "var(--color-surface)",
                    border: "1px solid var(--color-border)",
                    fontSize: "0.8rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <strong style={{ color: "var(--color-text)" }}>{enr.academic_year_name}</strong>
                    {enr.is_current_year && (
                      <span
                        style={{
                          fontSize: "0.675rem",
                          padding: "0.1rem 0.4rem",
                          borderRadius: "9999px",
                          backgroundColor: "#DCFCE7",
                          color: "#15803D",
                          fontWeight: 700,
                        }}
                      >
                        {tl("Current Session")} </span>
                    )}
                    <span style={{ color: "var(--color-text-secondary)" }}>
                      {tl("Class:")} <strong>{enr.class_name}{enr.section ? `-${enr.section}` : ""}</strong>
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    {enr.status === "Promoted" ? (
                      <Badge variant="success">{tl("Promoted")} {enr.promoted_to_class ? `to ${enr.promoted_to_class}` : ""}</Badge>
                    ) : enr.status === "Repeated" ? (
                      <Badge variant="warning">{tl("Repeated")}</Badge>
                    ) : enr.status === "Left" ? (
                      <Badge variant="neutral">{tl("Left School")}</Badge>
                    ) : (
                      <Badge variant="success">{tl("Active")}</Badge>
                    )}
                    {enr.promotion_date && (
                      <span style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
                        {formatDate(enr.promotion_date)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Section: Fee Vouchers & Ledger */}
        <div
          style={{
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-sm)",
            padding: "1rem 1.25rem",
            backgroundColor: "#FFFFFF",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-primary)" }}>
              <Receipt size={16} />
              <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>{tl("Monthly Fee Vouchers & Ledger (")}{vouchers.length})
              </strong>
            </div>
            {vouchers.length > 0 && (
              <Badge variant="neutral">{vouchers.length}  {tl("Generated")}</Badge>
            )}
          </div>

          {vouchers.length === 0 ? (
            <p style={{ fontSize: "0.775rem", color: "var(--color-text-muted)", margin: 0, textAlign: "center", padding: "0.75rem 0" }}>
              {tl("No monthly fee vouchers generated yet. Vouchers generated from the Fee Generation Engine will appear here.")} </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", maxHeight: "150px", overflowY: "auto" }}>
              {vouchers.map((v) => (
                <div
                  key={v.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0.45rem 0.75rem",
                    borderRadius: "var(--radius-xs)",
                    backgroundColor: "var(--color-surface)",
                    border: "1px solid var(--color-border)",
                    fontSize: "0.8rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <strong style={{ color: "var(--color-text)" }}>{v.billing_period}</strong>
                    <Badge variant={v.status === "Paid" ? "success" : v.status === "Partially Paid" ? "warning" : "error"}>
                      {v.status}
                    </Badge>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                    {v.previous_arrears > 0 && (
                      <span style={{ fontSize: "0.725rem", color: "var(--color-error)" }}>
                        {tl("Arrears:")} {v.formatted_previous_arrears}
                      </span>
                    )}
                    <strong style={{ color: "var(--color-primary)" }}>
                      {tl("Total Due:")} {v.formatted_total_due}
                    </strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </Modal>
  );
};
