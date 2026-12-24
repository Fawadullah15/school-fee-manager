"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { LoadingState } from "@/components/ui/LoadingState";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { ReceiptModal } from "@/components/receipts/ReceiptModal";
import { getStudentFinancialHistory } from "@/lib/api";
import { StudentFinancialHistoryResponse } from "@/types/payment";
import { formatDate } from "@/lib/formatters";
import {
  History,
  Printer,
  Calendar,
  CreditCard,
  AlertCircle,
  CheckCircle2,
  Receipt,
  FileText,
  Tag,
  ChevronDown,
  ChevronUp,
  DollarSign,
  TrendingDown,
  AlertTriangle,
  User,
  GraduationCap,
} from "lucide-react";

export interface StudentFinancialHistoryModalProps {
  studentId: number | null;
  isOpen: boolean;
  onClose: () => void;
}

export const StudentFinancialHistoryModal: React.FC<StudentFinancialHistoryModalProps> = ({
  studentId,
  isOpen,
  onClose,
}) => {
  const [data, setData] = useState<StudentFinancialHistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<"monthly" | "payments" | "ledger">("monthly");

  // Receipt Modal state for viewing/printing receipts directly from history
  const [receiptModalPaymentId, setReceiptModalPaymentId] = useState<number | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState<boolean>(false);

  // Expanded monthly card IDs for accordion fee head & payment details
  const [expandedMonths, setExpandedMonths] = useState<Record<number, boolean>>({});

  useEffect(() => {
    if (isOpen && studentId) {
      setIsLoading(true);
      setError(null);
      getStudentFinancialHistory(studentId)
        .then((res) => {
          setData(res);
          // Default expand all recent months for immediate visibility
          const initExp: Record<number, boolean> = {};
          res.monthly_records.forEach((r, idx) => {
            if (idx < 3) initExp[r.monthly_fee_id] = true;
          });
          setExpandedMonths(initExp);
        })
        .catch((err: any) => {
          console.error("Failed to load student financial history:", err);
          setError(err?.message || "Failed to load student financial history record.");
        })
        .finally(() => {
          setIsLoading(false);
        });
    } else {
      setData(null);
    }
  }, [isOpen, studentId]);

  if (!isOpen) return null;

  const toggleMonthExpand = (monthlyFeeId: number) => {
    setExpandedMonths((prev) => ({
      ...prev,
      [monthlyFeeId]: !prev[monthlyFeeId],
    }));
  };

  const handlePrint = () => {
    window.print();
  };

  const handleOpenReceipt = (paymentId: number) => {
    setReceiptModalPaymentId(paymentId);
    setIsReceiptModalOpen(true);
  };

  const getMethodBadgeVariant = (method: string): "success" | "info" | "warning" | "neutral" => {
    const m = (method || "").toLowerCase();
    if (m === "cash") return "success";
    if (m === "bank" || m === "online") return "info";
    if (m === "easypaisa" || m === "jazzcash") return "warning";
    return "neutral";
  };

  const getStatusBadgeVariant = (status: string): "success" | "warning" | "error" | "neutral" => {
    const s = (status || "").toLowerCase();
    if (s === "paid" || s === "cleared") return "success";
    if (s === "partially paid" || s === "partial") return "warning";
    if (s === "unpaid" || s === "overdue") return "error";
    return "neutral";
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        maxWidth="1050px"
        title={
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", paddingRight: "1rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-secondary)",
                  color: "var(--color-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "1px solid rgba(37, 99, 235, 0.2)",
                }}
              >
                <History size={20} />
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--color-text)" }}>
                    {data ? data.student.full_name : "Student Financial History"}
                  </span>
                  {data && (
                    <Badge variant={data.student.status === "Active" ? "success" : "neutral"}>
                      {data.student.status}
                    </Badge>
                  )}
                </div>
                <div style={{ fontSize: "0.775rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {data
                    ? `${data.student.class_name}${data.student.section && data.student.section !== "—" ? ` (${data.student.section})` : ""} • ID: ${data.student.student_id} • Father: ${data.student.father_name}`
                    : "Complete fee vouchers, payments, and account ledger statements"}
                </div>
              </div>
            </div>

            <div className="no-print" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Button
                variant="outline"
                size="sm"
                icon={<Printer size={14} />}
                onClick={handlePrint}
                disabled={isLoading || !data}
              >
                Print Statement
              </Button>
            </div>
          </div>
        }
        footer={
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
            <div style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>
              {data ? `Showing financial history for ${data.student.full_name} (${data.student.student_id})` : ""}
            </div>
            <Button variant="outline" size="md" onClick={onClose}>
              Close
            </Button>
          </div>
        }
      >
        <div id="printable-financial-history-section" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          {isLoading ? (
            <div style={{ padding: "4rem 0" }}>
              <LoadingState message="Loading complete student financial history..." />
            </div>
          ) : error ? (
            <div
              style={{
                padding: "2rem",
                textAlign: "center",
                backgroundColor: "var(--color-error-light)",
                border: "1px solid var(--color-error-border)",
                borderRadius: "var(--radius-md)",
                color: "var(--color-error)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <AlertCircle size={32} />
              <p style={{ fontWeight: 600, fontSize: "0.875rem" }}>{error}</p>
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          ) : !data ? (
            <div
              style={{
                padding: "3rem",
                textAlign: "center",
                color: "var(--color-text-muted)",
                fontSize: "0.875rem",
              }}
            >
              No financial records found for this student.
            </div>
          ) : (
            <>
              {/* ── 1. Top Summary KPI Metrics Cards ── */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                  gap: "0.75rem",
                }}
              >
                {/* Total Fees Billed */}
                <div
                  style={{
                    backgroundColor: "var(--color-surface)",
                    border: "1px solid var(--color-border)",
                    borderRadius: "var(--radius-md)",
                    padding: "0.875rem 1rem",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 700, color: "var(--color-text-secondary)", letterSpacing: "0.05em" }}>
                    Total Fees Billed
                  </span>
                  <span style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text)", marginTop: "0.25rem" }}>
                    {data.summary.formatted_total_fees_billed}
                  </span>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.25rem" }}>
                    {data.summary.total_vouchers_count} Billing Vouchers
                  </span>
                </div>

                {/* Total Paid */}
                <div
                  style={{
                    backgroundColor: "#F0FDF4",
                    border: "1px solid #BBF7D0",
                    borderRadius: "var(--radius-md)",
                    padding: "0.875rem 1rem",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 700, color: "#15803D", letterSpacing: "0.05em" }}>
                    Total Paid
                  </span>
                  <span style={{ fontSize: "1.25rem", fontWeight: 800, color: "#16A34A", marginTop: "0.25rem" }}>
                    {data.summary.formatted_total_amount_paid}
                  </span>
                  <span style={{ fontSize: "0.75rem", color: "#16A34A", marginTop: "0.25rem" }}>
                    {data.summary.paid_vouchers_count} Vouchers Cleared
                  </span>
                </div>

                {/* Remaining Balance */}
                <div
                  style={{
                    backgroundColor: data.summary.current_outstanding_balance > 0 ? "#FEF2F2" : "#F0FDF4",
                    border: `1px solid ${data.summary.current_outstanding_balance > 0 ? "#FECACA" : "#BBF7D0"}`,
                    borderRadius: "var(--radius-md)",
                    padding: "0.875rem 1rem",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.6875rem",
                      textTransform: "uppercase",
                      fontWeight: 700,
                      color: data.summary.current_outstanding_balance > 0 ? "#B91C1C" : "#15803D",
                      letterSpacing: "0.05em",
                    }}
                  >
                    Remaining Balance
                  </span>
                  <span
                    style={{
                      fontSize: "1.25rem",
                      fontWeight: 800,
                      color: data.summary.current_outstanding_balance > 0 ? "#DC2626" : "#16A34A",
                      marginTop: "0.25rem",
                    }}
                  >
                    {data.summary.formatted_current_balance}
                  </span>
                  <span
                    style={{
                      fontSize: "0.75rem",
                      color: data.summary.current_outstanding_balance > 0 ? "#DC2626" : "#16A34A",
                      marginTop: "0.25rem",
                    }}
                  >
                    {data.summary.unpaid_vouchers_count > 0
                      ? `${data.summary.unpaid_vouchers_count} Unpaid / Partial`
                      : "All Vouchers Cleared"}
                  </span>
                </div>

                {/* Concessions */}
                <div
                  style={{
                    backgroundColor: "#F0F9FF",
                    border: "1px solid #BAE6FD",
                    borderRadius: "var(--radius-md)",
                    padding: "0.875rem 1rem",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 700, color: "#0369A1", letterSpacing: "0.05em" }}>
                    Total Concessions
                  </span>
                  <span style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0284C7", marginTop: "0.25rem" }}>
                    {data.summary.formatted_total_concessions}
                  </span>
                  <span style={{ fontSize: "0.75rem", color: "#0284C7", marginTop: "0.25rem" }}>
                    Discounts Awarded
                  </span>
                </div>

                {/* Penalties */}
                <div
                  style={{
                    backgroundColor: "#FFFBEB",
                    border: "1px solid #FDE68A",
                    borderRadius: "var(--radius-md)",
                    padding: "0.875rem 1rem",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 700, color: "#B45309", letterSpacing: "0.05em" }}>
                    Late Penalties
                  </span>
                  <span style={{ fontSize: "1.25rem", fontWeight: 800, color: "#D97706", marginTop: "0.25rem" }}>
                    {data.summary.formatted_total_penalties}
                  </span>
                  <span style={{ fontSize: "0.75rem", color: "#B45309", marginTop: "0.25rem" }}>
                    Applied Fines
                  </span>
                </div>
              </div>

              {/* ── 2. Sub-View Tabs (Hidden during print) ── */}
              <div
                className="no-print"
                style={{
                  display: "flex",
                  alignItems: "center",
                  borderBottom: "1px solid var(--color-border)",
                  gap: "0.5rem",
                  marginTop: "0.5rem",
                }}
              >
                <button
                  type="button"
                  onClick={() => setActiveSubTab("monthly")}
                  style={{
                    padding: "0.6rem 1rem",
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    borderBottom: activeSubTab === "monthly" ? "2px solid var(--color-primary)" : "2px solid transparent",
                    color: activeSubTab === "monthly" ? "var(--color-primary)" : "var(--color-text-secondary)",
                    backgroundColor: "transparent",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <Calendar size={15} />
                  <span>Month-wise History ({data.monthly_records.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSubTab("payments")}
                  style={{
                    padding: "0.6rem 1rem",
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    borderBottom: activeSubTab === "payments" ? "2px solid var(--color-primary)" : "2px solid transparent",
                    color: activeSubTab === "payments" ? "var(--color-primary)" : "var(--color-text-secondary)",
                    backgroundColor: "transparent",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <Receipt size={15} />
                  <span>All Payments ({data.all_payments.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveSubTab("ledger")}
                  style={{
                    padding: "0.6rem 1rem",
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    borderBottom: activeSubTab === "ledger" ? "2px solid var(--color-primary)" : "2px solid transparent",
                    color: activeSubTab === "ledger" ? "var(--color-primary)" : "var(--color-text-secondary)",
                    backgroundColor: "transparent",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                >
                  <FileText size={15} />
                  <span>Account Statement Ledger ({data.ledger_entries.length})</span>
                </button>
              </div>

              {/* ── 3. View 1: Month-wise Financial Records ── */}
              {(activeSubTab === "monthly" || typeof window !== "undefined") && (
                <div
                  style={{
                    display: activeSubTab === "monthly" ? "flex" : "none",
                    flexDirection: "column",
                    gap: "0.875rem",
                  }}
                >
                  {data.monthly_records.length === 0 ? (
                    <div
                      style={{
                        padding: "2.5rem",
                        textAlign: "center",
                        backgroundColor: "var(--color-surface)",
                        border: "1px solid var(--color-border)",
                        borderRadius: "var(--radius-md)",
                        color: "var(--color-text-secondary)",
                        fontSize: "0.875rem",
                      }}
                    >
                      No monthly fee records generated for this student yet.
                    </div>
                  ) : (
                    data.monthly_records.map((m) => {
                      const isExpanded = expandedMonths[m.monthly_fee_id] ?? false;
                      const isCleared = m.status === "Paid";
                      const isPartial = m.status === "Partially Paid" || m.status === "Partial";

                      return (
                        <div
                          key={m.monthly_fee_id}
                          style={{
                            backgroundColor: "#FFFFFF",
                            border: "1px solid var(--color-border)",
                            borderRadius: "var(--radius-md)",
                            overflow: "hidden",
                            boxShadow: "var(--shadow-xs)",
                          }}
                        >
                          {/* Card Header Bar */}
                          <div
                            style={{
                              padding: "0.75rem 1rem",
                              backgroundColor: "var(--color-surface)",
                              borderBottom: "1px solid var(--color-border)",
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: "0.5rem",
                              cursor: "pointer",
                              userSelect: "none",
                            }}
                            onClick={() => toggleMonthExpand(m.monthly_fee_id)}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                              <div
                                style={{
                                  width: "32px",
                                  height: "32px",
                                  borderRadius: "var(--radius-sm)",
                                  backgroundColor: "#FFFFFF",
                                  border: "1px solid var(--color-border)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontWeight: 800,
                                  fontSize: "0.75rem",
                                  color: "var(--color-text)",
                                }}
                              >
                                {m.billing_month}
                              </div>
                              <div>
                                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                                  <span style={{ fontWeight: 700, fontSize: "0.925rem", color: "var(--color-text)" }}>
                                    {m.billing_period}
                                  </span>
                                  <Badge variant={getStatusBadgeVariant(m.status)}>
                                    {m.status}
                                  </Badge>
                                </div>
                                <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                                  Class: <strong>{m.class_name}</strong> {m.due_date ? `• Due Date: ${formatDate(m.due_date)}` : ""}
                                </div>
                              </div>
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                              <div style={{ textAlign: "right" }}>
                                <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                                  Total: <strong style={{ color: "var(--color-text)" }}>{m.formatted_total_due}</strong> • Paid: <strong style={{ color: "#16A34A" }}>{m.formatted_paid_amount}</strong>
                                </div>
                                <div style={{ fontSize: "0.8rem", fontWeight: 700, marginTop: "2px" }}>
                                  {m.remaining_balance > 0 ? (
                                    <span style={{ color: "#DC2626" }}>Remaining: {m.formatted_remaining_balance}</span>
                                  ) : (
                                    <span style={{ color: "#16A34A", display: "inline-flex", alignItems: "center", gap: "3px" }}>
                                      <CheckCircle2 size={13} /> Cleared
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="no-print" style={{ color: "var(--color-text-muted)" }}>
                                {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                              </div>
                            </div>
                          </div>

                          {/* Card Financial Details Breakdown */}
                          <div style={{ padding: "0.875rem 1rem", display: "flex", flexDirection: "column", gap: "0.875rem" }}>
                            {/* Financial Key Numbers Grid */}
                            <div
                              style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))",
                                gap: "0.5rem",
                                backgroundColor: "var(--color-surface)",
                                padding: "0.75rem",
                                borderRadius: "var(--radius-sm)",
                                border: "1px solid var(--color-border)",
                                fontSize: "0.75rem",
                              }}
                            >
                              <div>
                                <span style={{ color: "var(--color-text-secondary)", display: "block", fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 600 }}>Fee Amount</span>
                                <strong style={{ color: "var(--color-text)" }}>{m.formatted_current_amount}</strong>
                              </div>
                              <div>
                                <span style={{ color: "var(--color-text-secondary)", display: "block", fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 600 }}>Previous Dues</span>
                                <strong style={{ color: "var(--color-text)" }}>{m.formatted_previous_arrears}</strong>
                              </div>
                              <div>
                                <span style={{ color: "var(--color-text-secondary)", display: "block", fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 600 }}>Penalty</span>
                                <span style={{ color: m.late_fee > 0 ? "#DC2626" : "var(--color-text)", fontWeight: m.late_fee > 0 ? 700 : 500 }}>
                                  {m.formatted_late_fee}
                                </span>
                              </div>
                              <div>
                                <span style={{ color: "var(--color-text-secondary)", display: "block", fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 600 }}>Concession</span>
                                <span style={{ color: m.concession_amount > 0 ? "#16A34A" : "var(--color-text)", fontWeight: m.concession_amount > 0 ? 700 : 500 }}>
                                  {m.concession_amount > 0 ? `-${m.formatted_concession_amount}` : "Rs. 0"}
                                </span>
                              </div>
                              <div>
                                <span style={{ color: "var(--color-text-secondary)", display: "block", fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 600 }}>Total Due</span>
                                <strong style={{ color: "var(--color-text)" }}>{m.formatted_total_due}</strong>
                              </div>
                              <div>
                                <span style={{ color: "var(--color-text-secondary)", display: "block", fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 600 }}>Amount Paid</span>
                                <strong style={{ color: "#16A34A" }}>{m.formatted_paid_amount}</strong>
                              </div>
                              <div>
                                <span style={{ color: "var(--color-text-secondary)", display: "block", fontSize: "0.6875rem", textTransform: "uppercase", fontWeight: 600 }}>Remaining</span>
                                <strong style={{ color: m.remaining_balance > 0 ? "#DC2626" : "var(--color-text)" }}>
                                  {m.formatted_remaining_balance}
                                </strong>
                              </div>
                            </div>

                            {/* Fee Heads Breakdown Accordion */}
                            {isExpanded && (
                              <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "0.25rem" }}>
                                {/* Itemized Fee Heads Sub-table */}
                                {m.fee_heads.length > 0 && (
                                  <div>
                                    <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.375rem", display: "flex", alignItems: "center", gap: "0.375rem" }}>
                                      <Tag size={13} color="var(--color-primary)" />
                                      <span>Itemized Fee Heads Breakdown</span>
                                    </div>
                                    <Table style={{ fontSize: "0.8rem" }}>
                                      <Thead>
                                        <Tr>
                                          <Th>Fee Head Name</Th>
                                          <Th>Type</Th>
                                          <Th style={{ textAlign: "right" }}>Base Amount</Th>
                                          <Th style={{ textAlign: "right" }}>Concession</Th>
                                          <Th style={{ textAlign: "right" }}>Net Payable</Th>
                                        </Tr>
                                      </Thead>
                                      <Tbody>
                                        {m.fee_heads.map((h, idx) => (
                                          <Tr key={idx}>
                                            <Td style={{ fontWeight: 600 }}>{h.head_name}</Td>
                                            <Td style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{h.fee_type}</Td>
                                            <Td style={{ textAlign: "right" }}>{h.formatted_amount}</Td>
                                            <Td style={{ textAlign: "right", color: "#16A34A" }}>
                                              {h.concession_amount > 0 ? `-${h.formatted_concession}` : "—"}
                                            </Td>
                                            <Td style={{ textAlign: "right", fontWeight: 700 }}>
                                              {h.formatted_final_amount}
                                            </Td>
                                          </Tr>
                                        ))}
                                      </Tbody>
                                    </Table>
                                  </div>
                                )}

                                {/* Payments Applied to This Month */}
                                <div>
                                  <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.375rem", display: "flex", alignItems: "center", gap: "0.375rem" }}>
                                    <CreditCard size={13} color="#16A34A" />
                                    <span>Payments Allocated to {m.billing_period} ({m.payments.length})</span>
                                  </div>

                                  {m.payments.length === 0 ? (
                                    <div
                                      style={{
                                        padding: "0.625rem 0.875rem",
                                        fontSize: "0.75rem",
                                        backgroundColor: "var(--color-surface)",
                                        border: "1px solid var(--color-border)",
                                        borderRadius: "var(--radius-sm)",
                                        color: "var(--color-text-muted)",
                                        fontStyle: "italic",
                                      }}
                                    >
                                      No payments recorded against this fee voucher yet.
                                    </div>
                                  ) : (
                                    <Table style={{ fontSize: "0.8rem" }}>
                                      <Thead>
                                        <Tr>
                                          <Th>Receipt Number</Th>
                                          <Th>Payment Date</Th>
                                          <Th style={{ textAlign: "center" }}>Method</Th>
                                          <Th style={{ textAlign: "right" }}>Allocated to Month</Th>
                                          <Th>Reference / Notes</Th>
                                          <Th className="no-print" style={{ textAlign: "right" }}>Action</Th>
                                        </Tr>
                                      </Thead>
                                      <Tbody>
                                        {m.payments.map((p) => (
                                          <Tr key={p.payment_id}>
                                            <Td style={{ fontWeight: 700, color: "var(--color-primary)", fontFamily: "monospace" }}>
                                              {p.receipt_number}
                                            </Td>
                                            <Td>{formatDate(p.payment_date)}</Td>
                                            <Td style={{ textAlign: "center" }}>
                                              <Badge variant={getMethodBadgeVariant(p.payment_method)}>
                                                {p.payment_method}
                                              </Badge>
                                            </Td>
                                            <Td style={{ textAlign: "right", fontWeight: 700, color: "#16A34A" }}>
                                              {p.formatted_allocated_amount}
                                            </Td>
                                            <Td style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                                              {p.reference_number ? `Ref: ${p.reference_number}` : ""} {p.notes ? `(${p.notes})` : (p.reference_number ? "" : "—")}
                                            </Td>
                                            <Td className="no-print" style={{ textAlign: "right" }}>
                                              <Button
                                                variant="outline"
                                                size="sm"
                                                icon={<Printer size={12} />}
                                                onClick={() => handleOpenReceipt(p.payment_id)}
                                                style={{ padding: "0.25rem 0.5rem", fontSize: "0.75rem" }}
                                              >
                                                Receipt
                                              </Button>
                                            </Td>
                                          </Tr>
                                        ))}
                                      </Tbody>
                                    </Table>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* ── 4. View 2: All Payment Transactions ── */}
              {activeSubTab === "payments" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  {data.all_payments.length === 0 ? (
                    <div
                      style={{
                        padding: "2.5rem",
                        textAlign: "center",
                        backgroundColor: "var(--color-surface)",
                        border: "1px solid var(--color-border)",
                        borderRadius: "var(--radius-md)",
                        color: "var(--color-text-secondary)",
                        fontSize: "0.875rem",
                      }}
                    >
                      No payment transactions recorded for this student.
                    </div>
                  ) : (
                    <Table>
                      <Thead>
                        <Tr>
                          <Th>Receipt #</Th>
                          <Th>Payment Date</Th>
                          <Th style={{ textAlign: "center" }}>Method</Th>
                          <Th style={{ textAlign: "right" }}>Total Amount</Th>
                          <Th>Reference / Notes</Th>
                          <Th style={{ textAlign: "center" }}>Allocated Periods</Th>
                          <Th className="no-print" style={{ textAlign: "right" }}>Action</Th>
                        </Tr>
                      </Thead>
                      <Tbody>
                        {data.all_payments.map((p) => (
                          <Tr key={p.id}>
                            <Td style={{ fontWeight: 700, color: "var(--color-primary)", fontFamily: "monospace" }}>
                              {p.receipt_number}
                            </Td>
                            <Td>{formatDate(p.payment_date)}</Td>
                            <Td style={{ textAlign: "center" }}>
                              <Badge variant={getMethodBadgeVariant(p.payment_method)}>
                                {p.payment_method}
                              </Badge>
                            </Td>
                            <Td style={{ textAlign: "right", fontWeight: 700, color: "#16A34A" }}>
                              {p.formatted_amount}
                            </Td>
                            <Td style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                              {p.reference_number ? `Ref: ${p.reference_number}` : ""} {p.notes ? `(${p.notes})` : (p.reference_number ? "" : "—")}
                            </Td>
                            <Td style={{ textAlign: "center", fontSize: "0.75rem", color: "var(--color-text)", fontWeight: 600 }}>
                              {p.allocations?.map((a) => a.billing_period).join(", ") || "—"}
                            </Td>
                            <Td className="no-print" style={{ textAlign: "right" }}>
                              <Button
                                variant="outline"
                                size="sm"
                                icon={<Printer size={12} />}
                                onClick={() => handleOpenReceipt(p.id)}
                                style={{ padding: "0.25rem 0.6rem", fontSize: "0.75rem" }}
                              >
                                Receipt
                              </Button>
                            </Td>
                          </Tr>
                        ))}
                      </Tbody>
                    </Table>
                  )}
                </div>
              )}

              {/* ── 5. View 3: Account Statement & Ledger ── */}
              {activeSubTab === "ledger" && (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  {data.ledger_entries.length === 0 ? (
                    <div
                      style={{
                        padding: "2.5rem",
                        textAlign: "center",
                        backgroundColor: "var(--color-surface)",
                        border: "1px solid var(--color-border)",
                        borderRadius: "var(--radius-md)",
                        color: "var(--color-text-secondary)",
                        fontSize: "0.875rem",
                      }}
                    >
                      No ledger statement entries available.
                    </div>
                  ) : (
                    <Table>
                      <Thead>
                        <Tr>
                          <Th>Date</Th>
                          <Th>Type</Th>
                          <Th>Description</Th>
                          <Th>Reference</Th>
                          <Th style={{ textAlign: "right" }}>Debit (Billed)</Th>
                          <Th style={{ textAlign: "right" }}>Credit (Paid)</Th>
                          <Th style={{ textAlign: "right" }}>Running Balance</Th>
                        </Tr>
                      </Thead>
                      <Tbody>
                        {data.ledger_entries.map((entry, idx) => (
                          <Tr key={idx}>
                            <Td>{formatDate(entry.date)}</Td>
                            <Td>
                              <Badge
                                variant={
                                  entry.is_reversed
                                    ? "error"
                                    : entry.credit
                                    ? "success"
                                    : "neutral"
                                }
                              >
                                {entry.is_reversed ? "REVERSED" : entry.credit ? "PAYMENT" : "FEE CHARGE"}
                              </Badge>
                            </Td>
                            <Td style={{ fontWeight: 600, color: "var(--color-text)" }}>
                              {entry.description}
                            </Td>
                            <Td style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", fontFamily: "monospace" }}>
                              {entry.reference || "—"}
                            </Td>
                            <Td style={{ textAlign: "right", color: "#DC2626", fontWeight: entry.debit ? 700 : 400 }}>
                              {entry.formatted_debit}
                            </Td>
                            <Td style={{ textAlign: "right", color: "#16A34A", fontWeight: entry.credit ? 700 : 400 }}>
                              {entry.formatted_credit}
                            </Td>
                            <Td style={{ textAlign: "right", fontWeight: 800, color: "var(--color-text)" }}>
                              {entry.formatted_balance}
                            </Td>
                          </Tr>
                        ))}
                      </Tbody>
                    </Table>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </Modal>

      {/* Integrated Receipt Modal for immediate receipt printing */}
      <ReceiptModal
        paymentId={receiptModalPaymentId}
        isOpen={isReceiptModalOpen}
        onClose={() => {
          setIsReceiptModalOpen(false);
          setReceiptModalPaymentId(null);
        }}
      />
    </>
  );
};
