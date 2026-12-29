"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Student } from "@/types/student";
import {
  FeeHead,
  StudentConcession,
  StudentConcessionFormData,
  ConcessionType,
} from "@/types/fee_structure";
import { formatCurrency } from "@/lib/formatters";
import { AlertCircle, Tag, Calculator } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface ConcessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: StudentConcessionFormData) => Promise<void>;
  initialData?: StudentConcession | null;
  students?: Student[];
  feeHeads?: FeeHead[];
  preselectedStudentId?: number;
  isLoading?: boolean;
}

const DEFAULT_CONCESSION: StudentConcessionFormData = {
  student_id: 0,
  fee_head_id: 0,
  concession_type: "Percentage",
  value: 20,
  effective_from: new Date().toISOString().split("T")[0],
  effective_to: "",
  reason: "",
  is_active: true,
};

export const ConcessionModal: React.FC<ConcessionModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  students = [],
  feeHeads = [],
  preselectedStudentId,
  isLoading = false,
}) => {
  const { tl , tlf } = useLanguage();
  const [formData, setFormData] = useState<StudentConcessionFormData>(DEFAULT_CONCESSION);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const isEditing = Boolean(initialData);

  useEffect(() => {
    if (initialData) {
      setFormData({
        student_id: initialData.student_id,
        fee_head_id: initialData.fee_head_id,
        concession_type: initialData.concession_type,
        value: initialData.value,
        effective_from: initialData.effective_from,
        effective_to: initialData.effective_to || "",
        reason: initialData.reason || "",
        is_active: initialData.is_active,
      });
    } else {
      setFormData({
        ...DEFAULT_CONCESSION,
        student_id: preselectedStudentId || students[0]?.id || 0,
        fee_head_id: feeHeads[0]?.id || 0,
      });
    }
    setErrors({});
    setServerError(null);
  }, [initialData, isOpen, preselectedStudentId, students, feeHeads]);

  const handleChange = (field: keyof StudentConcessionFormData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setServerError(null);
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!formData.student_id) newErrors.student_id = tl("Please select a student.");
    if (!formData.fee_head_id) newErrors.fee_head_id = tl("Please select a fee head.");
    if (Number(formData.value) <= 0) newErrors.value = tl("Concession value must be greater than zero.");
    if (formData.concession_type === "Percentage" && Number(formData.value) > 100) {
      newErrors.value = tl("Percentage discount cannot exceed 100%.");
    }
    if (!formData.effective_from) newErrors.effective_from = tl("Effective start date is required.");

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    try {
      setServerError(null);
      await onSubmit({
        ...formData,
        student_id: Number(formData.student_id),
        fee_head_id: Number(formData.fee_head_id),
        value: Number(formData.value) || 0,
      });
      onClose();
    } catch (err: any) {
      setServerError(err?.message || tl("Failed to grant student concession."));
    }
  };

  const selectedStudent = students.find((s) => s.id === Number(formData.student_id));
  const selectedHead = feeHeads.find((h) => h.id === Number(formData.fee_head_id));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div>
          <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>
            {isEditing ? tl("Edit Concession Rule") : tl("Grant Student Fee Concession")}
          </div>
          <div style={{ fontSize: "0.75rem", fontWeight: 400, color: "var(--color-text-secondary)", marginTop: "2px" }}>
            {tl("Attach a customized scholarship, sibling discount, or financial relief rule.")} </div>
        </div>
      }
      maxWidth="560px"
      footer={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "0.75rem", width: "100%" }}>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            {tl("Cancel")} </Button>
          <Button variant="primary" onClick={handleSubmit} isLoading={isLoading}>
            {isEditing ? tl("Save Changes") : tl("Grant Concession")}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        
        {serverError && (
          <div
            style={{
              padding: "0.75rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-error-light)",
              border: "1px solid var(--color-error-border)",
              color: "var(--color-error)",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              fontSize: "0.8125rem",
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{serverError}</span>
          </div>
        )}

        {/* Student Selector */}
        <Select
          label={tl("Select Student")}
          value={String(formData.student_id)}
          onChange={(e) => handleChange("student_id", Number(e.target.value))}
          options={students.map((s) => ({
            value: String(s.id),
            label: `${s.full_name} (${s.student_id} • ${s.class_name})`,
          }))}
          error={errors.student_id}
          required
        />

        {/* Fee Head Selector */}
        <Select
          label={tl("Applicable Fee Head")}
          value={String(formData.fee_head_id)}
          onChange={(e) => handleChange("fee_head_id", Number(e.target.value))}
          options={feeHeads.map((h) => ({
            value: String(h.id),
            label: tlf("{0} ({1}) - Standard {2}", h.name, h.fee_type, h.formatted_default_amount),
          }))}
          error={errors.fee_head_id}
          required
        />

        {/* Concession Type & Value */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <Select
            label={tl("Concession Type")}
            value={formData.concession_type}
            onChange={(e) => handleChange("concession_type", e.target.value as ConcessionType)}
            options={[
              { value: "Percentage", label: tl("Percentage (%)") },
              { value: "Fixed Amount", label: tl("Fixed Amount (PKR)") },
            ]}
          />

          <Input
            label={formData.concession_type === "Percentage" ? tl("Discount Percentage (%)") : tl("Discount Amount (PKR)")}
            type="number"
            min={1}
            max={formData.concession_type === "Percentage" ? 100 : undefined}
            placeholder={formData.concession_type === "Percentage" ? "20" : "1000"}
            value={formData.value}
            onChange={(e) => handleChange("value", Number(e.target.value))}
            error={errors.value}
            required
          />
        </div>

        {/* Dates */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <Input
            label={tl("Effective From")}
            type="date"
            value={formData.effective_from}
            onChange={(e) => handleChange("effective_from", e.target.value)}
            error={errors.effective_from}
            required
          />

          <Input
            label={tl("Effective To (Optional)")}
            type="date"
            value={formData.effective_to || ""}
            onChange={(e) => handleChange("effective_to", e.target.value)}
            helperText={tl("Leave blank for ongoing concession")}
          />
        </div>

        {/* Reason */}
        <Input
          label={tl("Reason / Justification")}
          placeholder={tl("e.g. Sibling concession approved by principal")}
          value={formData.reason || ""}
          onChange={(e) => handleChange("reason", e.target.value)}
        />

        {/* Preview Summary */}
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--color-surface)",
            border: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            fontSize: "0.8rem",
            color: "var(--color-text-secondary)",
          }}
        >
          <Tag size={15} color="var(--color-primary)" />
          <span>
            <strong>{tl("Concession Preview:")}</strong>  {tl("Student")} {selectedStudent?.full_name || tl("selected student")}{' '}{tl("will receive a")}{" "}
            <strong>{formData.concession_type === "Percentage" ? `${formData.value}%` : formatCurrency(formData.value)}</strong>{' '}{tl("discount on")}{" "}
            {selectedHead?.name || tl("the selected fee head")}.
          </span>
        </div>

      </form>
    </Modal>
  );
};
