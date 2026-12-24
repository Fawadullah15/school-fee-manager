"use client";

import React, { useState } from "react";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { Expense } from "@/types/expense";
import { formatDate, sanitizeText } from "@/lib/formatters";
import { Eye, Edit2, Trash2, Receipt, AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";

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
              <Th style={{ width: "105px" }}>Date</Th>
              <Th>Expense Title & Details</Th>
              <Th style={{ width: "160px" }}>Category</Th>
              <Th style={{ width: "130px", textAlign: "right" }}>Amount</Th>
              <Th style={{ width: "130px" }}>Payment Method</Th>
              <Th style={{ width: "140px" }}>Vendor / Payee</Th>
              <Th style={{ width: "110px" }}>Ref / Inv #</Th>
              <Th style={{ width: "110px", textAlign: "center" }}>Actions</Th>
            </Tr>
          </Thead>

          <Tbody>
            {isLoading ? (
              <Tr>
                <Td colSpan={8} style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--color-text-secondary)" }}>
                  Loading school expense records...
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
                      No expenses found
                    </div>
                    <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", maxWidth: "340px", margin: 0 }}>
                      No expense records match the current filter criteria. Use "+ Add Expense" to record a new school expense.
                    </p>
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
                        title="View Details"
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
                            title="Edit Expense"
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
                            title="Delete Expense"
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
      {totalPages > 1 && (
        <div
          style={{
            padding: "0.75rem 1.25rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid var(--color-border)",
            background: "var(--color-surface)",
            fontSize: "0.8125rem",
            color: "var(--color-text-secondary)",
          }}
        >
          <div>
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount)} of {totalCount} expenses
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronLeft size={14} />}
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              Previous
            </Button>
            <span style={{ fontWeight: 600, color: "var(--color-text)" }}>
              Page {page} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronRight size={14} />}
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Confirmation Dialog before Delete */}
      <ConfirmationDialog
        isOpen={Boolean(deletingExpense)}
        onClose={() => setDeletingExpense(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Expense Record"
        message={`Are you sure you want to delete the expense '${deletingExpense?.title}' for ${deletingExpense?.formatted_amount}? This will permanently remove this expense record. Existing student fees, vouchers, and payment records remain completely unaffected.`}
        confirmLabel="Yes, Delete Expense"
        cancelLabel="Cancel"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
};
