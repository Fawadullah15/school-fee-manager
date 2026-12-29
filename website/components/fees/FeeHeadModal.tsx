"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { FeeHead, FeeHeadFormData, FeeType } from "@/types/fee_structure";
import { AlertCircle } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface FeeHeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: FeeHeadFormData) => Promise<void>;
  initialData?: FeeHead | null;
  isLoading?: boolean;
}

const DEFAULT_HEAD: FeeHeadFormData = {
  name: "",
  description: "",
  fee_type: "Recurring",
  default_amount: 0,
  is_active: true,
};

export const FeeHeadModal: React.FC<FeeHeadModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  isLoading = false,
}) => {
  const { tl } = useLanguage();
  const [formData, setFormData] = useState<FeeHeadFormData>(DEFAULT_HEAD);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const isEditing = Boolean(initialData);

  useEffect(() => {
    if (initialData) {
      setFormData({
        name: initialData.name,
        description: initialData.description || "",
        fee_type: initialData.fee_type,
        default_amount: initialData.default_amount,
        is_active: initialData.is_active,
      });
    } else {
      setFormData(DEFAULT_HEAD);
    }
    setErrors({});
    setServerError(null);
  }, [initialData, isOpen]);

  const handleChange = (field: keyof FeeHeadFormData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    setServerError(null);
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!formData.name?.trim()) newErrors.name = tl("Fee head name is required.");
    if (Number(formData.default_amount) < 0) newErrors.default_amount = tl("Amount cannot be negative.");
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
        default_amount: Number(formData.default_amount) || 0,
      });
      onClose();
    } catch (err: any) {
      setServerError(err?.message || tl("Failed to save fee head."));
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div>
          <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>
            {isEditing ? tl("Edit Fee Head") : tl("Add New Fee Head")}
          </div>
          <div style={{ fontSize: "0.75rem", fontWeight: 400, color: "var(--color-text-secondary)", marginTop: "2px" }}>
            {tl("Configure a customizable fee category such as Tuition, Exam, Transport, or Lab charges.")} </div>
        </div>
      }
      maxWidth="520px"
      footer={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "0.75rem", width: "100%" }}>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            {tl("Cancel")} </Button>
          <Button variant="primary" onClick={handleSubmit} isLoading={isLoading}>
            {isEditing ? tl("Save Changes") : tl("Create Fee Head")}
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

        <Input
          label={tl("Fee Head Name")}
          placeholder={tl("e.g. Tuition Fee, Exam Fee, Transport")}
          value={formData.name}
          onChange={(e) => handleChange("name", e.target.value)}
          error={errors.name}
          required
        />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <Select
            label={tl("Fee Classification")}
            value={formData.fee_type}
            onChange={(e) => handleChange("fee_type", e.target.value as FeeType)}
            options={[
              { value: "Recurring", label: tl("Recurring (Monthly)") },
              { value: "One-Time", label: tl("One-Time (Admission/Reg)") },
              { value: "Optional", label: tl("Optional (Transport/Activity)") },
            ]}
          />

          <Input
            label={tl("Default Amount (PKR)")}
            type="number"
            min={0}
            placeholder="5000"
            value={formData.default_amount}
            onChange={(e) => handleChange("default_amount", Number(e.target.value))}
            error={errors.default_amount}
            helperText={tl("Can be customized per class")}
            required
          />
        </div>

        <Input
          label={tl("Description / Purpose (Optional)")}
          placeholder={tl("Brief explanation of what this fee covers")}
          value={formData.description || ""}
          onChange={(e) => handleChange("description", e.target.value)}
        />

        <Select
          label={tl("Active Status")}
          value={formData.is_active ? "true" : "false"}
          onChange={(e) => handleChange("is_active", e.target.value === "true")}
          options={[
            { value: "true", label: tl("Active (Available for structures)") },
            { value: "false", label: tl("Inactive (Archived)") },
          ]}
        />

      </form>
    </Modal>
  );
};
