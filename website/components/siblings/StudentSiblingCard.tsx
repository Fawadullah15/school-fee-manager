"use client";

import React from "react";
import { StudentSiblingItem, StudentWithSiblings } from "@/types/sibling";
import { formatCurrency, getAvatarInitial, sanitizeText } from "@/lib/formatters";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import {
  Users2,
  UserPlus,
  User,
  Phone,
  GraduationCap,
  Sparkles,
  Trash2,
  ExternalLink,
  DollarSign,
  Layers,
  ArrowRight,
  ShieldAlert,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface StudentSiblingCardProps {
  data: StudentWithSiblings;
  canManage: boolean;
  onAddSiblingClick: (student: StudentSiblingItem) => void;
  onRemoveSiblingClick: (student1: StudentSiblingItem, student2: StudentSiblingItem) => void;
  onSelectSiblingAsFocus: (studentId: number) => void;
  onConfigureConcession: (student: StudentSiblingItem) => void;
}

export const StudentSiblingCard: React.FC<StudentSiblingCardProps> = ({
  data,
  canManage,
  onAddSiblingClick,
  onRemoveSiblingClick,
  onSelectSiblingAsFocus,
  onConfigureConcession,
}) => {
  const { tl } = useLanguage();
  const { student, siblings } = data;

  return (
    <div
      style={{
        backgroundColor: "var(--color-background-elevated, #FFFFFF)",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-sm)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        gap: 0,
      }}
    >
      {/* Selected Student Banner */}
      <div
        style={{
          padding: "1.25rem 1.5rem",
          backgroundColor: "var(--color-background-subtle, #F8FAFC)",
          borderBottom: "1px solid var(--color-border)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "50%",
              backgroundColor: "rgba(37, 99, 235, 0.12)",
              color: "var(--color-primary)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "1.1rem",
              fontWeight: 800,
            }}
          >
            {getAvatarInitial(student.full_name)}
          </div>

          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
              <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--color-text)", margin: 0 }}>
                {sanitizeText(student.full_name) || tl("Student")}
              </h2>
              <span
                style={{
                  padding: "0.2rem 0.5rem",
                  borderRadius: "var(--radius-xs)",
                  backgroundColor: "rgba(37, 99, 235, 0.1)",
                  color: "var(--color-primary)",
                  fontWeight: 700,
                  fontSize: "0.75rem",
                }}
              >
                {tl("ID:")} {sanitizeText(student.student_id)}
              </span>
              <span
                style={{
                  padding: "0.2rem 0.5rem",
                  borderRadius: "var(--radius-xs)",
                  backgroundColor: "#E2E8F0",
                  color: "#334155",
                  fontWeight: 700,
                  fontSize: "0.75rem",
                }}
              >
                {tl("Class:")} {sanitizeText(student.class_name)}{student.section ? `-${sanitizeText(student.section)}` : ""}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "1.25rem", fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "4px" }}>
              <span>{tl("Father / Guardian:")} <strong>{sanitizeText(student.father_name) || "—"}</strong></span>
              <span>{tl("Phone:")} <strong>{sanitizeText(student.guardian_phone) || "—"}</strong></span>
              <span>
                {tl("Fee:")} <strong>{formatCurrency(student.monthly_fee)}{"/mo"}</strong>
                {student.discount > 0 && (
                  <span style={{ color: "#D97706", marginLeft: "4px" }}>
                    (-{formatCurrency(student.discount)})
                  </span>
                )}
                {" → "}
                <strong style={{ color: "#16A34A" }}>{formatCurrency(student.net_fee)}</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Action button on top */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          {canManage && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onConfigureConcession(student)}
                icon={<Sparkles size={14} />}
              >
                {tl("Set Concession")} </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => onAddSiblingClick(student)}
                icon={<UserPlus size={14} />}
              >
                {tl("+ Add Sibling")} </Button>
            </>
          )}
        </div>
      </div>

      {/* Siblings Section */}
      <div style={{ padding: "1.25rem 1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Users2 size={18} color="var(--color-primary)" />
            <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>{tl("Siblings (")}{siblings.length})
            </h3>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={() => onAddSiblingClick(student)}
              style={{
                background: "none",
                border: "none",
                color: "var(--color-primary)",
                fontWeight: 700,
                fontSize: "0.8125rem",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.25rem",
              }}
            >
              <UserPlus size={14} />  {tl("Add Sibling")} </button>
          )}
        </div>

        {siblings.length === 0 ? (
          <div
            style={{
              padding: "2rem",
              textAlign: "center",
              backgroundColor: "var(--color-background-subtle, #F8FAFC)",
              borderRadius: "var(--radius-sm)",
              border: "1px dashed var(--color-border)",
            }}
          >
            <Users2 size={30} style={{ opacity: 0.35, margin: "0 auto 0.5rem" }} />
            <div style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--color-text)" }}>{tl("No siblings linked yet for")}{' '}{student.full_name}
            </div>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: "0.25rem 0 1rem" }}>
              {tl("Link existing enrolled students or enroll a new sibling.")} </p>
            {canManage && (
              <Button size="sm" variant="primary" onClick={() => onAddSiblingClick(student)} icon={<UserPlus size={14} />}>
                {tl("+ Add First Sibling")} </Button>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {siblings.map((sib) => {
              const hasConcession = sib.discount > 0 || (sib.sibling_concession_type !== "None" && sib.sibling_concession_value > 0);
              return (
                <div
                  key={sib.id}
                  style={{
                    padding: "0.85rem 1.1rem",
                    border: "1px solid var(--color-border)",
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "#FFFFFF",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.75rem",
                    transition: "border-color 0.15s ease",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
                    <div
                      style={{
                        width: "36px",
                        height: "36px",
                        borderRadius: "50%",
                        backgroundColor: "#F1F5F9",
                        color: "#475569",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "0.85rem",
                        fontWeight: 700,
                      }}
                    >
                      {getAvatarInitial(sib.full_name)}
                    </div>

                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        <span style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)" }}>
                          {sanitizeText(sib.full_name) || tl("Sibling")}
                        </span>
                        <span
                          style={{
                            padding: "0.15rem 0.45rem",
                            borderRadius: "var(--radius-xs)",
                            backgroundColor: "#F1F5F9",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            color: "#475569",
                          }}
                        >
                          {sanitizeText(sib.class_name)}{sib.section ? `-${sanitizeText(sib.section)}` : ""}
                        </span>
                        <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{tl("(ID:")}{' '}{sanitizeText(sib.student_id)})
                        </span>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "1rem", fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                        <span>{tl("Father:")} {sanitizeText(sib.father_name) || "—"}</span>
                        <span>{tl("Phone:")} {sanitizeText(sib.guardian_phone) || "—"}</span>
                        <span>
                          {tl("Regular Fee:")} <strong>{formatCurrency(sib.monthly_fee)}</strong>
                        </span>
                        {hasConcession ? (
                          <span style={{ color: "#D97706", fontWeight: 700 }}>
                            {tl("Concession:")} {sib.formatted_concession !== "None" ? sib.formatted_concession : formatCurrency(sib.discount)}
                          </span>
                        ) : (
                          <span style={{ color: "#94A3B8" }}>{tl("No Concession")}</span>
                        )}
                        <span>{tl("Net:")}{' '}<strong style={{ color: "#16A34A" }}>{formatCurrency(sib.net_fee)}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Sibling Actions */}
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onSelectSiblingAsFocus(sib.id)}
                      icon={<ExternalLink size={13} />}
                      title={tl("Switch focus to view this student and their siblings")}
                    >
                      {tl("View Student")} </Button>

                    {canManage && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onConfigureConcession(sib)}
                          title={tl("Configure Fee Concession")}
                          icon={<Sparkles size={13} />}
                        >
                          {tl("Concession")} </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => onRemoveSiblingClick(student, sib)}
                          title={tl("Remove Sibling Relationship")}
                          style={{ color: "var(--color-danger)" }}
                          icon={<Trash2 size={13} />}
                        >
                          {tl("Remove")} </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
