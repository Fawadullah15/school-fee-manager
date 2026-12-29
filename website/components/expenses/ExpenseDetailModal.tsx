"use client";

import React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Expense } from "@/types/expense";
import { formatDate, sanitizeText } from "@/lib/formatters";
import { Receipt, Calendar, CreditCard, User, Tag, Edit2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

interface ExpenseDetailModalProps {
  expense: Expense | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit?: (expense: Expense) => void;
  canManage: boolean;
}

export const ExpenseDetailModal: React.FC<ExpenseDetailModalProps> = ({
  expense,
  isOpen,
  onClose,
  onEdit,
  canManage,
}) => {
  const { tl } = useLanguage();
  if (!expense) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Receipt size={18} color="var(--color-primary)" />
          <span>{tl("Expense Details #")}{expense.id}</span>
        </div>
      }
      maxWidth="540px"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        {/* Header Summary Banner */}
        <div
          style={{
            padding: "1.25rem",
            backgroundColor: "var(--color-surface)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 700, color: "var(--color-text)" }}>
              {sanitizeText(expense.title)}
            </h3>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.25rem" }}>
              <Badge variant="neutral">{sanitizeText(expense.category_name)}</Badge>
              {expense.academic_year_name && (
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                  {tl("Session:")} <strong>{expense.academic_year_name}</strong>
                </span>
              )}
            </div>
          </div>

          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{tl("Expense Amount")}</div>
            <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "#DC2626" }}>
              {expense.formatted_amount}
            </div>
          </div>
        </div>

        {/* 2-Column Info Grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "0.85rem",
            fontSize: "0.8125rem",
          }}
        >
          <div style={{ padding: "0.75rem 0.85rem", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
            <span style={{ color: "var(--color-text-muted)", display: "block", marginBottom: "2px" }}>{tl("Date:")}</span>
            <strong style={{ color: "var(--color-text)" }}>{formatDate(expense.expense_date)}</strong>
          </div>

          <div style={{ padding: "0.75rem 0.85rem", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
            <span style={{ color: "var(--color-text-muted)", display: "block", marginBottom: "2px" }}>{tl("Payment Method:")}</span>
            <strong style={{ color: "var(--color-text)" }}>{sanitizeText(expense.payment_method)}</strong>
          </div>

          <div style={{ padding: "0.75rem 0.85rem", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
            <span style={{ color: "var(--color-text-muted)", display: "block", marginBottom: "2px" }}>{tl("Vendor / Payee:")}</span>
            <strong style={{ color: "var(--color-text)" }}>{sanitizeText(expense.vendor) || "—"}</strong>
          </div>

          <div style={{ padding: "0.75rem 0.85rem", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
            <span style={{ color: "var(--color-text-muted)", display: "block", marginBottom: "2px" }}>{tl("Ref / Invoice #:")}</span>
            <strong style={{ color: "var(--color-text)", fontFamily: "monospace" }}>
              {sanitizeText(expense.reference_number) || "—"}
            </strong>
          </div>
        </div>

        {/* Description / Notes */}
        {expense.description && (
          <div
            style={{
              padding: "0.75rem 0.85rem",
              backgroundColor: "var(--color-background-subtle, #F8FAFC)",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
            }}
          >
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-secondary)", display: "block", marginBottom: "0.25rem" }}>
              {tl("Notes / Description:")} </span>
            <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--color-text)", whiteSpace: "pre-wrap" }}>
              {sanitizeText(expense.description)}
            </p>
          </div>
        )}

        {/* Footer */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "0.5rem" }}>
          <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
            {expense.created_by_name && <span>{tl("Recorded by:")} {expense.created_by_name} • </span>}
            {expense.created_at && <span>{formatDate(expense.created_at.split("T")[0])}</span>}
          </div>

          <div style={{ display: "flex", gap: "0.5rem" }}>
            {canManage && onEdit && (
              <Button
                variant="primary"
                size="sm"
                icon={<Edit2 size={13} />}
                onClick={() => {
                  onClose();
                  onEdit(expense);
                }}
              >
                {tl("Edit")} </Button>
            )}
            <Button variant="outline" size="sm" onClick={onClose}>
              {tl("Close")} </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
