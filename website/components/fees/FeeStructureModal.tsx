"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import {
  FeeHead,
  FeeStructure,
  FeeStructureFormData,
  FeeStructureItemFormData,
} from "@/types/fee_structure";
import { formatCurrency } from "@/lib/formatters";
import { Plus, Trash2, AlertCircle, Calculator } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface FeeStructureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: FeeStructureFormData) => Promise<void>;
  initialData?: FeeStructure | null;
  availableClasses?: string[];
  availableFeeHeads?: FeeHead[];
  availableStructures?: FeeStructure[];
  isLoading?: boolean;
}

const DEFAULT_STRUCTURE: FeeStructureFormData = {
  class_name: "Class 1",
  name: "Standard Fee Schedule 2026-2027",
  effective_from: new Date().toISOString().split("T")[0],
  effective_to: "",
  is_active: true,
  remarks: "",
  items: [],
};

export const FeeStructureModal: React.FC<FeeStructureModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  availableClasses = ["Class 1", "Class 2", "Class 3", "Class 4", "Class 5", "Class 6", "Class 7", "Class 8", "Class 9", "Class 10"],
  availableFeeHeads = [],
  availableStructures = [],
  isLoading = false,
}) => {
  const { tl } = useLanguage();
  const [formData, setFormData] = useState<FeeStructureFormData>(DEFAULT_STRUCTURE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const isEditing = Boolean(initialData);

  useEffect(() => {
    if (initialData) {
      setFormData({
        class_name: initialData.class_name,
        name: initialData.name,
        effective_from: initialData.effective_from,
        effective_to: initialData.effective_to || "",
        is_active: initialData.is_active,
        remarks: initialData.remarks || "",
        items: initialData.items.map((it) => ({
          fee_head_id: it.fee_head_id,
          amount: it.amount,
        })),
      });
    } else {
      // Default: Add Tuition Fee head if available
      const defaultTuition = availableFeeHeads.find((h) => h.name.toLowerCase().includes("tuition"));
      const defaultExam = availableFeeHeads.find((h) => h.name.toLowerCase().includes("exam"));
      
      const initialItems: FeeStructureItemFormData[] = [];
      if (defaultTuition) {
        initialItems.push({ fee_head_id: defaultTuition.id, amount: defaultTuition.default_amount });
      }
      if (defaultExam) {
        initialItems.push({ fee_head_id: defaultExam.id, amount: defaultExam.default_amount });
      }

      setFormData({
        ...DEFAULT_STRUCTURE,
        items: initialItems.length > 0 ? initialItems : [{ fee_head_id: availableFeeHeads[0]?.id || 1, amount: 5000 }],
      });
    }
    setErrors({});
    setServerError(null);
  }, [initialData, isOpen, availableFeeHeads]);

  const handleFieldChange = (field: keyof FeeStructureFormData, value: any) => {
    if (field === "class_name" && !initialData) {
      // In create mode: if the chosen class already has an active structure, pre-fill its existing fee items and details
      const existingMatch = availableStructures.find(
        (s) => s.class_name.trim().toLowerCase() === String(value).trim().toLowerCase() && s.is_active
      );

      if (existingMatch && existingMatch.items.length > 0) {
        setFormData((prev) => ({
          ...prev,
          class_name: value,
          name: existingMatch.name || prev.name,
          remarks: existingMatch.remarks || prev.remarks,
          items: existingMatch.items.map((it) => ({
            fee_head_id: it.fee_head_id,
            amount: it.amount,
          })),
        }));
        setServerError(null);
        return;
      }
    }

    setFormData((prev) => ({ ...prev, [field]: value }));
    setServerError(null);
  };

  const handleAddItem = () => {
    const selectedHeadIds = formData.items.map((it) => it.fee_head_id);
    const remainingHead = availableFeeHeads.find((h) => !selectedHeadIds.includes(h.id));
    const newHeadId = remainingHead ? remainingHead.id : availableFeeHeads[0]?.id || 1;
    const defaultAmt = remainingHead ? remainingHead.default_amount : 0;

    setFormData((prev) => ({
      ...prev,
      items: [...prev.items, { fee_head_id: newHeadId, amount: defaultAmt }],
    }));
  };

  const handleRemoveItem = (index: number) => {
    if (formData.items.length <= 1) {
      setServerError(tl("A fee structure must contain at least one fee head."));
      return;
    }
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  const handleItemChange = (index: number, field: "fee_head_id" | "amount", value: any) => {
    setFormData((prev) => {
      const nextItems = [...prev.items];
      if (field === "fee_head_id") {
        const head = availableFeeHeads.find((h) => h.id === Number(value));
        nextItems[index] = {
          fee_head_id: Number(value),
          amount: head ? head.default_amount : nextItems[index].amount,
        };
      } else {
        nextItems[index] = {
          ...nextItems[index],
          amount: Number(value) || 0,
        };
      }
      return { ...prev, items: nextItems };
    });
    setServerError(null);
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!formData.name?.trim()) newErrors.name = tl("Structure title is required.");
    if (!formData.class_name?.trim()) newErrors.class_name = tl("Class / Grade is required.");
    if (!formData.effective_from) newErrors.effective_from = tl("Effective start date is required.");

    if (!formData.items || formData.items.length === 0) {
      newErrors.items = tl("Please add at least one fee head item.");
    }

    const headIds = formData.items.map((it) => it.fee_head_id);
    if (new Set(headIds).size !== headIds.length) {
      setServerError(tl("A fee head cannot be selected more than once in the same fee structure."));
      return false;
    }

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
        name: formData.name.trim(),
        class_name: formData.class_name.trim(),
        items: formData.items.map((it) => ({
          fee_head_id: Number(it.fee_head_id),
          amount: Number(it.amount) || 0,
        })),
      });
      onClose();
    } catch (err: any) {
      setServerError(err?.message || tl("Failed to save class fee structure."));
    }
  };

  // Calculation calculations
  const recurringTotal = formData.items.reduce((sum, item) => {
    const head = availableFeeHeads.find((h) => h.id === item.fee_head_id);
    if (!head || head.fee_type === "Recurring") {
      return sum + (Number(item.amount) || 0);
    }
    return sum;
  }, 0);

  const grandTotal = formData.items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div>
          <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>
            {isEditing ? tl("Edit Class Fee Structure") : tl("Create Class Fee Structure")}
          </div>
          <div style={{ fontSize: "0.75rem", fontWeight: 400, color: "var(--color-text-secondary)", marginTop: "2px" }}>
            {tl("Configure class-specific tuition, exam, lab, and transport charges.")} </div>
        </div>
      }
      maxWidth="680px"
      footer={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "0.75rem", width: "100%" }}>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            {tl("Cancel")} </Button>
          <Button variant="primary" onClick={handleSubmit} isLoading={isLoading}>
            {isEditing ? tl("Save Changes") : tl("Save Fee Structure")}
          </Button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        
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

        {/* Basic Structure Info */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <Select
            label={tl("Target Class / Grade")}
            value={formData.class_name}
            onChange={(e) => handleFieldChange("class_name", e.target.value)}
            options={availableClasses.map((c) => ({ value: c, label: c }))}
            error={errors.class_name}
            required
          />

          <Input
            label={tl("Structure Title")}
            placeholder={tl("e.g. Class 5 Standard Fee 2026-2027")}
            value={formData.name}
            onChange={(e) => handleFieldChange("name", e.target.value)}
            error={errors.name}
            required
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <Input
            label={tl("Effective From")}
            type="date"
            value={formData.effective_from}
            onChange={(e) => handleFieldChange("effective_from", e.target.value)}
            error={errors.effective_from}
            required
          />

          <Input
            label={tl("Effective To (Optional)")}
            type="date"
            value={formData.effective_to || ""}
            onChange={(e) => handleFieldChange("effective_to", e.target.value)}
            helperText={tl("Leave blank for ongoing schedule")}
          />
        </div>

        {/* Dynamic Fee Item Rows */}
        <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.75rem" }}>
            <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
              {tl("Fee Head Breakdown")} </strong>
            <Button
              type="button"
              variant="outline"
              size="sm"
              icon={<Plus size={14} />}
              onClick={handleAddItem}
            >
              {tl("+ Add Fee Head")} </Button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
            {formData.items.map((item, idx) => {
              const head = availableFeeHeads.find((h) => h.id === item.fee_head_id);
              return (
                <div
                  key={idx}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "2fr 1.5fr 36px",
                    gap: "0.5rem",
                    alignItems: "center",
                  }}
                >
                  <Select
                    value={String(item.fee_head_id)}
                    onChange={(e) => handleItemChange(idx, "fee_head_id", e.target.value)}
                    options={availableFeeHeads.map((h) => ({
                      value: String(h.id),
                      label: `${h.name} (${h.fee_type})`,
                    }))}
                  />

                  <Input
                    type="number"
                    min={0}
                    placeholder={tl("Amount in PKR")}
                    value={item.amount}
                    onChange={(e) => handleItemChange(idx, "amount", e.target.value)}
                  />

                  <button
                    type="button"
                    onClick={() => handleRemoveItem(idx)}
                    title={tl("Remove item")}
                    style={{
                      width: "36px",
                      height: "36px",
                      borderRadius: "var(--radius-xs)",
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                      color: "var(--color-error)",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Calculation Preview Box */}
        <div
          style={{
            padding: "1rem",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--color-secondary)",
            border: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-primary)" }}>
            <Calculator size={18} />
            <div>
              <strong style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
                {tl("Recurring Monthly Total:")} </strong>
              <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                {tl("Excludes one-time registration charges")} </div>
            </div>
          </div>

          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--color-primary)" }}>
              {formatCurrency(recurringTotal)}  {tl("/ month")} </div>
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
              {tl("Total Structure Sum:")} {formatCurrency(grandTotal)}
            </div>
          </div>
        </div>

      </form>
    </Modal>
  );
};
