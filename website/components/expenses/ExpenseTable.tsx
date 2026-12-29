"use client";

import React, { useState } from "react";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { ListSkeleton } from "@/components/ui/LoadingState";
import { Pagination } from "@/components/ui/Pagination";
import { Expense } from "@/types/expense";
import { formatDate, sanitizeText } from "@/lib/formatters";
import { Eye, Edit2, Trash2, Receipt, AlertCircle } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

interface ExpenseTableProps {
  expenses: Expense[];
  isLoading: boolean;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  onPageChange: (newPage: number) => void;
  onView: (expense: Expense) => void;
  onEdit: (expense: Expense) => void;
  onDelete: (id: number) => Promise<void>;
  canManage: boolean;
}

export const ExpenseTable: React.FC<ExpenseTableProps> = ({
  expenses,
  isLoading,
  totalCount,
  page,
  pageSize,
  totalPages,
  onPageChange,
  onView,
  onEdit,
  onDelete,
  canManage,
}) => {
  const { tl , tlf } = useLanguage();
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteConfirm = async () => {
    if (!deletingExpense) return;
    setIsDeleting(true);
    try {
      await onDelete(deletingExpense.id);
      setDeletingExpense(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const getPaymentMethodBadgeVariant = (method: string): "neutral" | "info" | "success" | "warning" => {
    const m = (method || "").toLowerCase();
    if (m.includes("cash")) return "success";
    if (m.includes("bank") || m.includes("online")) return "info";
    if (m.includes("cheque")) return "warning";
    return "neutral";
  };

  return (
    <div
      style={{
        background: "var(--color-card)",
        borderRadius: "var(--radius-md)",
        border: "1px solid var(--color-border)",
        boxShadow: "var(--shadow-sm)",
        overflow: "hidden",
      }}
    >
      <div style={{ overflowX: "auto" }}>
        <Table>
          <Thead>
            <Tr>
              <Th style={{ width: "105px" }}>{tl("Date")}</Th>
              <Th>{tl("Expense Title & Details")}</Th>
              <Th style={{ width: "160px" }}>{tl("Category")}</Th>
              <Th style={{ width: "130px", textAlign: "right" }}>{tl("Amount")}</Th>
              <Th style={{ width: "130px" }}>{tl("Payment Method")}</Th>
              <Th style={{ width: "140px" }}>{tl("Vendor / Payee")}</Th>
              <Th style={{ width: "110px" }}>{tl("Ref / Inv #")}</Th>
              <Th style={{ width: "110px", textAlign: "center" }}>{tl("Actions")}</Th>
            </Tr>
          </Thead>

          <Tbody>
            {isLoading ? (
              <Tr>
                <Td colSpan={8} style={{ padding: 0 }}>
                  <ListSkeleton rows={4} label={tl("Loading expenses")} />
                </Td>
              </Tr>
            ) : expenses.length === 0 ? (
              <Tr>
                <Td colSpan={8} style={{ textAlign: "center", padding: "3.5rem 1rem" }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.5rem" }}>
                    <div
                      style={{
                        width: "44px",
                        height: "44px",
                        borderRadius: "50%",
                        backgroundColor: "var(--color-background-subtle, #F1F5F9)",
                        color: "var(--color-text-muted)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Receipt size={22} />
                    </div>
                    <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--color-text)" }}>
                      {tl("No expenses found")} </div>
                    <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", maxWidth: "340px", margin: 0 }}>
                      {tl("No expense records match the current filter criteria. Use \"+ Add Expense\" to record a new school expense.")} </p>
                  </div>
                </Td>
              </Tr>
            ) : (
              expenses.map((item) => (
                <Tr key={item.id}>
                  {/* Date */}
                  <Td style={{ fontSize: "0.8125rem", color: "var(--color-text)", whiteSpace: "nowrap" }}>
                    {formatDate(item.expense_date)}
                  </Td>

                  {/* Title & Notes */}
                  <Td>
                    <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)" }}>
                      {sanitizeText(item.title)}
                    </div>
                    {item.description && (
                      <div
                        style={{
                          fontSize: "0.75rem",
                          color: "var(--color-text-muted)",
                          marginTop: "2px",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          maxWidth: "320px",
                        }}
                      >
                        {sanitizeText(item.description)}
                      </div>
                    )}
                  </Td>

                  {/* Category */}
                  <Td>
                    <Badge variant="neutral">
                      {sanitizeText(item.category_name)}
                    </Badge>
                  </Td>

                  {/* Amount */}
                  <Td style={{ textAlign: "right", fontWeight: 700, fontSize: "0.9rem", color: "#DC2626" }}>
                    {item.formatted_amount}
                  </Td>

                  {/* Payment Method */}
                  <Td>
                    <Badge variant={getPaymentMethodBadgeVariant(item.payment_method)}>
                      {sanitizeText(item.payment_method)}
                    </Badge>
                  </Td>

                  {/* Vendor / Payee */}
                  <Td style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                    {sanitizeText(item.vendor) || "—"}
                  </Td>

                  {/* Ref # */}
                  <Td style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", fontFamily: "monospace" }}>
                    {sanitizeText(item.reference_number) || "—"}
                  </Td>

                  {/* Actions */}
                  <Td style={{ textAlign: "center" }}>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
                      <button
                        type="button"
                        onClick={() => onView(item)}
                        title={tl("View Details")}
                        style={{
                          padding: "0.3rem",
                          borderRadius: "var(--radius-xs)",
                          border: "none",
                          background: "transparent",
                          color: "var(--color-text-secondary)",
                          cursor: "pointer",
                        }}
                      >
                        <Eye size={15} />
                      </button>

                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            title={tl("Edit Expense")}
                            style={{
                              padding: "0.3rem",
                              borderRadius: "var(--radius-xs)",
                              border: "none",
                              background: "transparent",
                              color: "var(--color-primary)",
                              cursor: "pointer",
                            }}
                          >
                            <Edit2 size={15} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingExpense(item)}
                            title={tl("Delete Expense")}
                            style={{
                              padding: "0.3rem",
                              borderRadius: "var(--radius-xs)",
                              border: "none",
                              background: "transparent",
                              color: "var(--color-danger)",
                              cursor: "pointer",
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </Td>
                </Tr>
              ))
            )}
          </Tbody>
        </Table>
      </div>

      {/* Pagination Footer */}
      <div style={{ padding: "0 1.25rem", borderTop: "1px solid var(--color-border)", background: "var(--color-surface)" }}>
        <Pagination page={page} totalPages={totalPages} total={totalCount} itemLabel={tl("expenses")}
          isLoading={isLoading} onPageChange={onPageChange} />
      </div>

      {/* Confirmation Dialog before Delete */}
      <ConfirmationDialog
        isOpen={Boolean(deletingExpense)}
        onClose={() => setDeletingExpense(null)}
        onConfirm={handleDeleteConfirm}
        title={tl("Delete Expense Record")}
        message={tlf("Are you sure you want to delete the expense '{0}' for {1}? This will permanently remove this expense record. Existing student fees, vouchers, and payment records remain completely unaffected.", deletingExpense?.title, deletingExpense?.formatted_amount)}
        confirmLabel={tl("Yes, Delete Expense")}
        cancelLabel={tl("Cancel")}
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
};
