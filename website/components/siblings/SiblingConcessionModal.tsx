"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StudentSiblingItem, SiblingConcessionPayload } from "@/types/sibling";
import { formatCurrency, sanitizeText } from "@/lib/formatters";
import { Sparkles, DollarSign, Percent, AlertCircle } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface SiblingConcessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: StudentSiblingItem | null;
  onApplyConcession: (data: SiblingConcessionPayload) => Promise<void>;
  isLoading?: boolean;
}

export const SiblingConcessionModal: React.FC<SiblingConcessionModalProps> = ({
  isOpen,
  onClose,
  student,
  onApplyConcession,
  isLoading = false,
}) => {
  const { tl , tlf } = useLanguage();
  const [concessionType, setConcessionType] = useState<"None" | "Fixed Amount" | "Percentage">("None");
  const [concessionValue, setConcessionValue] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (student && isOpen) {
      const cType = (student.sibling_concession_type as any) || tl("None");
      setConcessionType(cType);
      setConcessionValue(student.sibling_concession_value || 0);
      setErrorMsg(null);
    }
  }, [student, isOpen]);

  if (!isOpen || !student) return null;

  const regularFee = student.monthly_fee || 0;

  // Live calculation
  let calculatedDiscount = 0;
  if (concessionType === "Percentage") {
    calculatedDiscount = Math.round((regularFee * (concessionValue / 100.0) + Number.EPSILON) * 100) / 100;
  } else if (concessionType === "Fixed Amount") {
    calculatedDiscount = Math.min(regularFee, Math.max(0, concessionValue));
  } else {
    calculatedDiscount = 0;
  }

  const finalPayable = Math.max(0, regularFee - calculatedDiscount);

  const validate = () => {
    if (concessionValue < 0) {
      setErrorMsg(tl("Concession value cannot be negative."));
      return false;
    }
    if (concessionType === "Percentage" && concessionValue > 100) {
      setErrorMsg(tl("Concession percentage cannot exceed 100%."));
      return false;
    }
    if (concessionType === "Fixed Amount" && concessionValue > regularFee) {
      setErrorMsg(
        tlf("Fixed concession (Rs. {0}) cannot exceed student monthly fee (Rs. {1}).", concessionValue.toLocaleString(), regularFee.toLocaleString())
      );
      return false;
    }
    setErrorMsg(null);
    return true;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    try {
      await onApplyConcession({
        student_id: student.id,
        concession_type: concessionType,
        concession_value: concessionType === "None" ? 0 : Number(concessionValue),
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || tl("Failed to apply sibling concession."));
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Sparkles size={18} color="var(--color-primary)" />
          <span>{tl("Sibling Fee Concession")}</span>
        </div>
      }
      maxWidth="560px"
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", width: "100%" }}>
          <Button variant="outline" type="button" onClick={onClose} disabled={isLoading}>
            {tl("Cancel")} </Button>
          <Button variant="primary" type="button" onClick={handleSave} isLoading={isLoading}>
            {tl("Apply Concession Rule")} </Button>
        </div>
      }
    >
      <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        {/* Student Summary Header */}
        <div
          style={{
            padding: "0.85rem 1rem",
            backgroundColor: "var(--color-background-subtle, #F8FAFC)",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-sm)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)" }}>
              {sanitizeText(student.full_name) || tl("Student")}{" "}
              <span style={{ fontSize: "0.8rem", fontWeight: 400, color: "var(--color-text-secondary)" }}>
                ({sanitizeText(student.student_id)})
              </span>
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
              {tl("Class:")} <strong>{sanitizeText(student.class_name)}{student.section ? `-${sanitizeText(student.section)}` : ""}</strong>  {tl("• Father:")} {sanitizeText(student.father_name) || "—"}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 600 }}>
              {tl("Regular Monthly Fee")} </div>
            <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text)" }}>
              {formatCurrency(regularFee)}
            </div>
          </div>
        </div>

        {errorMsg && (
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
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Concession Controls */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
          <div>
            <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.35rem" }}>
              {tl("Concession Type")} </label>
            <Select
              value={concessionType}
              onChange={(e) => {
                const val = e.target.value as "None" | "Fixed Amount" | "Percentage";
                setConcessionType(val);
                if (val === "None") setConcessionValue(0);
              }}
              options={[
                { label: tl("No Concession (Full Fee)"), value: "None" },
                { label: tl("Percentage Discount (%)"), value: "Percentage" },
                { label: tl("Fixed Amount Discount (Rs.)"), value: "Fixed Amount" },
              ]}
              disabled={isLoading}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.35rem" }}>
              {concessionType === "Percentage" ? tl("Discount Percentage (%)") : tl("Discount Amount (PKR)")}
            </label>
            <Input
              type="number"
              value={concessionValue}
              onChange={(e) => {
                setConcessionValue(Number(e.target.value) || 0);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={concessionType === "Percentage" ? tl("e.g. 10") : tl("e.g. 500")}
              disabled={concessionType === "None" || isLoading}
              leftIcon={
                concessionType === "Percentage" ? (
                  <Percent size={15} color="var(--color-text-muted)" />
                ) : (
                  <DollarSign size={15} color="var(--color-text-muted)" />
                )
              }
            />
          </div>
        </div>

        {/* Live Calculation Chamber */}
        <div
          style={{
            padding: "1rem",
            backgroundColor: "#FFFFFF",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            boxShadow: "var(--shadow-xs)",
          }}
        >
          <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--color-text-secondary)", marginBottom: "0.75rem" }}>
            {tl("Concession Financial Breakdown")} </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr auto 1.2fr",
              alignItems: "center",
              gap: "0.5rem",
              textAlign: "center",
            }}
          >
            <div style={{ padding: "0.5rem", backgroundColor: "#F8FAFC", borderRadius: "var(--radius-xs)" }}>
              <div style={{ fontSize: "0.7rem", color: "#64748B", fontWeight: 600, textTransform: "uppercase" }}>{tl("Regular Fee")}</div>
              <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>
                {formatCurrency(regularFee)}
              </div>
            </div>

            <div style={{ color: "#94A3B8", fontWeight: 700 }}>-</div>

            <div style={{ padding: "0.5rem", backgroundColor: "#FEF3C7", borderRadius: "var(--radius-xs)" }}>
              <div style={{ fontSize: "0.7rem", color: "#92400E", fontWeight: 600, textTransform: "uppercase" }}>
                {concessionType === "Percentage" ? tlf("{0}% Concession", concessionValue) : tl("Concession")}
              </div>
              <div style={{ fontSize: "0.95rem", fontWeight: 800, color: "#B45309", marginTop: "2px" }}>
                {formatCurrency(calculatedDiscount)}
              </div>
            </div>

            <div style={{ color: "#94A3B8", fontWeight: 700 }}>=</div>

            <div style={{ padding: "0.5rem", backgroundColor: "#F0FDF4", borderRadius: "var(--radius-xs)", border: "1px solid #BBF7D0" }}>
              <div style={{ fontSize: "0.7rem", color: "#166534", fontWeight: 700, textTransform: "uppercase" }}>{tl("Final Net Payable")}</div>
              <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "#15803D", marginTop: "2px" }}>
                {formatCurrency(finalPayable)}
              </div>
            </div>
          </div>
        </div>

        <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", lineHeight: 1.4 }}>
          <strong>{tl("Note:")}</strong>  {tl("Applying this concession updates the student's monthly billing profile. Future monthly fee generations and dues will automatically apply this discount.")} </div>
      </form>
    </Modal>
  );
};
