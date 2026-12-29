"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { Expense, ExpenseCategory, ExpenseCreatePayload, ExpenseUpdatePayload } from "@/types/expense";
import { AcademicYear } from "@/types/academic";
import { Receipt, Plus, DollarSign } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

interface ExpenseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: ExpenseCreatePayload | ExpenseUpdatePayload) => Promise<void>;
  initialExpense?: Expense | null;
  categories: ExpenseCategory[];
  academicYears: AcademicYear[];
  onOpenCategoryManager: () => void;
}

export const ExpenseFormModal: React.FC<ExpenseFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialExpense,
  categories,
  academicYears,
  onOpenCategoryManager,
}) => {
  const { tl } = useLanguage();
  const { warning } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form states
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [amount, setAmount] = useState<string>("");
  const [expenseDate, setExpenseDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [vendor, setVendor] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [description, setDescription] = useState("");
  const [academicYearId, setAcademicYearId] = useState<number | "">("");

  const isEditing = Boolean(initialExpense);

  useEffect(() => {
    if (initialExpense) {
      setTitle(initialExpense.title || "");
      setCategoryId(initialExpense.category_id || (categories[0]?.id ?? ""));
      setAmount(String(initialExpense.amount || ""));
      setExpenseDate(initialExpense.expense_date || new Date().toISOString().split("T")[0]);
      setPaymentMethod(initialExpense.payment_method || tl("Cash"));
      setVendor(initialExpense.vendor || "");
      setReferenceNumber(initialExpense.reference_number || "");
      setDescription(initialExpense.description || "");
      setAcademicYearId(initialExpense.academic_year_id || "");
    } else {
      setTitle("");
      setCategoryId(categories.length > 0 ? categories[0].id : "");
      setAmount("");
      setExpenseDate(new Date().toISOString().split("T")[0]);
      setPaymentMethod("Cash");
      setVendor("");
      setReferenceNumber("");
      setDescription("");
      const currentYear = academicYears.find((y) => y.is_current) || academicYears[0];
      setAcademicYearId(currentYear ? currentYear.id : "");
    }
  }, [initialExpense, categories, academicYears, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      warning(tl("Expense Title Required"), tl("Please enter a title for the expense."));
      return;
    }

    if (!categoryId) {
      warning(tl("Category Required"), tl("Please select an expense category."));
      return;
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      warning(tl("Invalid Amount"), tl("Please enter a valid positive expense amount."));
      return;
    }

    if (!expenseDate) {
      warning(tl("Date Required"), tl("Please select the expense transaction date."));
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: ExpenseCreatePayload = {
        title: title.trim(),
        category_id: Number(categoryId),
        amount: numAmount,
        expense_date: expenseDate,
        payment_method: paymentMethod,
        vendor: vendor.trim() || undefined,
        reference_number: referenceNumber.trim() || undefined,
        description: description.trim() || undefined,
        academic_year_id: academicYearId ? Number(academicYearId) : undefined,
      };

      await onSubmit(payload);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Receipt size={18} color="var(--color-primary)" />
          <span>{isEditing ? tl("Edit School Expense") : tl("Record New School Expense")}</span>
        </div>
      }
      maxWidth="560px"
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        
        {/* Title */}
        <div>
          <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
            {tl("Expense Title / Purpose")} <span style={{ color: "var(--color-danger)" }}>*</span>
          </label>
          <Input
            type="text"
            placeholder={tl("e.g. Electricity Bill - Main Campus, Stationery Purchase...")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            autoFocus
          />
        </div>

        {/* Category & Amount Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "0.75rem" }}>
          {/* Category */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.35rem" }}>
              <label style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)" }}>
                {tl("Category")} <span style={{ color: "var(--color-danger)" }}>*</span>
              </label>
              <button
                type="button"
                onClick={onOpenCategoryManager}
                style={{
                  background: "transparent",
                  border: "none",
                  fontSize: "0.7rem",
                  color: "var(--color-primary)",
                  fontWeight: 600,
                  cursor: "pointer",
                  padding: 0,
                  textDecoration: "underline",
                }}
              >
                {tl("+ Manage Categories")} </button>
            </div>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(Number(e.target.value))}
              required
              style={{
                width: "100%",
                padding: "0.5rem 0.75rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                fontSize: "0.875rem",
                backgroundColor: "#FFFFFF",
                color: "var(--color-text)",
                fontWeight: 600,
              }}
            >
              <option value="">{tl("-- Select Category --")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Amount */}
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
              {tl("Amount (Rs.)")} <span style={{ color: "var(--color-danger)" }}>*</span>
            </label>
            <Input
              type="number"
              min="1"
              step="any"
              placeholder={tl("e.g. 45000")}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
        </div>

        {/* Date & Payment Method */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          {/* Date */}
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
              {tl("Expense Date")} <span style={{ color: "var(--color-danger)" }}>*</span>
            </label>
            <Input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
            />
          </div>

          {/* Payment Method */}
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
              {tl("Payment Method")} <span style={{ color: "var(--color-danger)" }}>*</span>
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              style={{
                width: "100%",
                padding: "0.5rem 0.75rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                fontSize: "0.875rem",
                backgroundColor: "#FFFFFF",
                color: "var(--color-text)",
              }}
            >
              <option value="Cash">{tl("Cash")}</option>
              <option value="Bank Transfer">{tl("Bank Transfer")}</option>
              <option value="Cheque">{tl("Cheque")}</option>
              <option value="Online">{tl("Online")}</option>
              <option value="Other">{tl("Other")}</option>
            </select>
          </div>
        </div>

        {/* Vendor & Ref / Invoice # */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
              {tl("Vendor / Payee (Optional)")} </label>
            <Input
              type="text"
              placeholder={tl("e.g. WAPDA, City Stationery, Vendor Name...")}
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
              {tl("Ref / Bill / Invoice # (Optional)")} </label>
            <Input
              type="text"
              placeholder={tl("e.g. INV-10492, CHQ-552...")}
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
            />
          </div>
        </div>

        {/* Academic Year */}
        <div>
          <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
            {tl("Academic Session")} </label>
          <select
            value={academicYearId}
            onChange={(e) => setAcademicYearId(e.target.value ? Number(e.target.value) : "")}
            style={{
              width: "100%",
              padding: "0.5rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.875rem",
              backgroundColor: "#FFFFFF",
              color: "var(--color-text)",
            }}
          >
            <option value="">{tl("-- Associate with Current Session --")}</option>
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name} {y.is_current ? tl("(Current Session)") : ""}
              </option>
            ))}
          </select>
        </div>

        {/* Description / Notes */}
        <div>
          <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
            {tl("Description / Notes (Optional)")} </label>
          <textarea
            rows={2}
            placeholder={tl("Additional details regarding this expense...")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            style={{
              width: "100%",
              padding: "0.5rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.875rem",
              backgroundColor: "#FFFFFF",
              color: "var(--color-text)",
              fontFamily: "inherit",
              resize: "vertical",
            }}
          />
        </div>

        {/* Action Buttons */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            {tl("Cancel")} </Button>
          <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting} disabled={isSubmitting}>
            {isEditing ? tl("Save Changes") : tl("Record Expense")}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
