"use client";

import React, { useState } from "react";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import { useAuth } from "@/lib/auth-context";
import { Payment, PaymentFilterParams } from "@/types/payment";
import {
  Receipt,
  Search,
  RotateCcw,
  Eye,
  ChevronLeft,
  ChevronRight,
  Filter,
  Printer,
} from "lucide-react";

export interface PaymentHistoryTableProps {
  payments: Payment[];
  total: number;
  page: number;
  totalPages: number;
  filters: PaymentFilterParams;
  onFilterChange: (filters: PaymentFilterParams) => void;
  onViewDetails: (payment: Payment) => void;
  onInitiateReversal: (payment: Payment) => void;
  onPrintReceipt: (payment: Payment) => void;
  isLoading?: boolean;
  hideSearchFilter?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}

export const PaymentHistoryTable: React.FC<PaymentHistoryTableProps> = ({
  payments,
  total,
  page,
  totalPages,
  filters,
  onFilterChange,
  onViewDetails,
  onInitiateReversal,
  onPrintReceipt,
  isLoading = false,
  hideSearchFilter = false,
  emptyTitle,
  emptyDescription,
}) => {
  const { canCollectPayment } = useAuth();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      
      {/* Search Bar */}
      {!hideSearchFilter && (
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "0.875rem 1.25rem",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            boxShadow: "var(--shadow-xs)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flex: 1, minWidth: "260px" }}>
            <Input
              placeholder="Search by receipt #, student name, admission ID..."
              value={filters.search || ""}
              onChange={(e) => onFilterChange({ ...filters, search: e.target.value, page: 1 })}
              leftIcon={<Search size={16} />}
              style={{ width: "100%" }}
            />
          </div>
        </div>
      )}

      {/* Table Content */}
      {isLoading ? (
        <div style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <Skeleton height="36px" />
          <Skeleton height="40px" />
          <Skeleton height="40px" />
          <Skeleton height="40px" />
        </div>
      ) : payments.length === 0 ? (
        <div style={{ padding: "3rem 1rem" }}>
          <EmptyState
            icon={<Receipt size={28} />}
            title={emptyTitle || "No payment transactions found"}
            description={emptyDescription || "Recorded cash payments will appear in this ledger."}
          />
        </div>
      ) : (
        <div style={{ width: "100%", overflowX: "auto" }}>
          <Table>
            <Thead>
              <Tr>
                <Th>Receipt #</Th>
                <Th>Payment Date</Th>
                <Th>Student</Th>
                <Th>Class</Th>
                <Th>Fee Period</Th>
                <Th style={{ textAlign: "right" }}>Amount Paid</Th>
                <Th>Status</Th>
                <Th style={{ textAlign: "right" }}>Actions</Th>
              </Tr>
            </Thead>
            <Tbody>
              {payments.map((p) => (
                <Tr
                  key={p.id}
                  style={{
                    backgroundColor: p.is_reversed ? "#FEF2F2" : undefined,
                  }}
                >
                  
                  {/* Receipt # */}
                  <Td>
                    <strong style={{ color: "var(--color-primary)", fontSize: "0.85rem" }}>
                      {p.receipt_number}
                    </strong>
                  </Td>

                  {/* Payment Date */}
                  <Td style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
                    {p.payment_date}
                  </Td>

                  {/* Student */}
                  <Td>
                    <strong style={{ color: "var(--color-text)", fontSize: "0.85rem" }}>
                      {p.student_name}
                    </strong>
                    <div style={{ fontSize: "0.725rem", color: "var(--color-text-secondary)" }}>
                      <code>{p.student_id_code}</code>
                    </div>
                  </Td>

                  {/* Class */}
                  <Td style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
                    {p.class_name}
                  </Td>

                  {/* Fee Month / Period */}
                  <Td style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                    {p.allocations && p.allocations.length > 0
                      ? p.allocations.map((a) => a.billing_period).join(", ")
                      : "Direct Payment"}
                  </Td>

                  {/* Amount Paid */}
                  <Td style={{ textAlign: "right" }}>
                    <strong
                      style={{
                        fontSize: "0.9rem",
                        color: p.is_reversed ? "#DC2626" : "var(--color-success)",
                        textDecoration: p.is_reversed ? "line-through" : "none",
                      }}
                    >
                      {p.formatted_amount}
                    </strong>
                  </Td>

                  {/* Status */}
                  <Td>
                    {p.is_reversed ? (
                      <Badge variant="error">Reversed</Badge>
                    ) : (
                      <Badge variant="success">Received</Badge>
                    )}
                  </Td>

                  {/* Actions */}
                  <Td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                      <button
                        onClick={() => onPrintReceipt(p)}
                        title="Print Receipt"
                        style={{
                          padding: "0.3rem 0.55rem",
                          borderRadius: "var(--radius-xs)",
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-border)",
                          color: "var(--color-primary)",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                        }}
                      >
                        <Printer size={12} />
                        <span>Receipt</span>
                      </button>

                      <button
                        onClick={() => onViewDetails(p)}
                        title="View Details"
                        style={{
                          padding: "0.3rem 0.55rem",
                          borderRadius: "var(--radius-xs)",
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-border)",
                          color: "var(--color-text-secondary)",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.25rem",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                        }}
                      >
                        <Eye size={12} />
                        <span>Details</span>
                      </button>

                      {!p.is_reversed && canCollectPayment && (
                        <button
                          onClick={() => onInitiateReversal(p)}
                          title="Reverse Payment"
                          style={{
                            padding: "0.3rem 0.55rem",
                            borderRadius: "var(--radius-xs)",
                            backgroundColor: "#FEF2F2",
                            border: "1px solid #FECACA",
                            color: "#DC2626",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.25rem",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                          }}
                        >
                          <RotateCcw size={12} />
                          <span>Reverse</span>
                        </button>
                      )}

                    </div>
                  </Td>

                </Tr>
              ))}
            </Tbody>
          </Table>

          {/* Pagination */}
          {totalPages > 1 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0.75rem 1rem",
                borderTop: "1px solid var(--color-border)",
                fontSize: "0.8125rem",
                color: "var(--color-text-secondary)",
              }}
            >
              <span>
                Showing Page {page} of {totalPages} ({total} total transactions)
              </span>

              <div style={{ display: "flex", gap: "0.5rem" }}>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<ChevronLeft size={14} />}
                  onClick={() => onFilterChange({ ...filters, page: page - 1 })}
                  disabled={page <= 1}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<ChevronRight size={14} />}
                  onClick={() => onFilterChange({ ...filters, page: page + 1 })}
                  disabled={page >= totalPages}
                >
                  Next
                </Button>
              </div>
            </div>
          )}

        </div>
      )}

    </div>
  );
};
