"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Skeleton } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { Student } from "@/types/student";
import { Payment } from "@/types/payment";
import { MonthlyFee } from "@/types/monthly_fee";
import { StudentOutstandingSummary } from "@/types/payment";
import {
  getPayments,
  getStudentMonthlyFees,
  getStudentOutstandingFees,
  getPaymentReceipt,
} from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/formatters";
import {
  User,
  GraduationCap,
  CreditCard,
  Receipt,
  FileText,
  AlertCircle,
  RotateCcw,
  LogOut,
  Printer,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface ArchivedStudentProfileModalProps {
  student: Student | null;
  isOpen: boolean;
  onClose: () => void;
  onRestore: (student: Student) => void;
}

type ProfileTab = "overview" | "payments" | "fees" | "dues";

export const ArchivedStudentProfileModal: React.FC<ArchivedStudentProfileModalProps> = ({
  student,
  isOpen,
  onClose,
  onRestore,
}) => {
  const { tl , tlf } = useLanguage();
  const [activeTab, setActiveTab] = useState<ProfileTab>("overview");

  // Data states
  const [payments, setPayments] = useState<Payment[]>([]);
  const [fees, setFees] = useState<MonthlyFee[]>([]);
  const [duesSummary, setDuesSummary] = useState<StudentOutstandingSummary | null>(null);

  // Loading & Error states
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Selected receipt for printing preview
  const [receiptModalOpen, setReceiptModalOpen] = useState<boolean>(false);
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);

  useEffect(() => {
    if (student && isOpen) {
      setActiveTab("overview");
      setIsLoadingData(true);
      setLoadError(null);

      Promise.all([
        getPayments({ student_id: student.id, page_size: 100 }),
        getStudentMonthlyFees(student.id),
        getStudentOutstandingFees(student.id).catch(() => null),
      ])
        .then(([pmtRes, feeRes, duesRes]) => {
          setPayments(pmtRes.items || []);
          setFees(feeRes || []);
          setDuesSummary(duesRes);
        })
        .catch((err: any) => {
          console.error("Error loading archived student history:", err);
          setLoadError(err?.message || tl("Could not load complete historical financial records."));
        })
        .finally(() => {
          setIsLoadingData(false);
        });
    }
  }, [student, isOpen]);

  if (!student) return null;

  const initials = `${student.first_name?.[0] || ""}${student.last_name?.[0] || ""}`.toUpperCase();
  const isGraduated = student.archive_reason === "Graduated" || (student.status as string) === "Graduated";

  const handleViewReceipt = async (paymentId: number) => {

    try {
      const receiptData = await getPaymentReceipt(paymentId);
      setSelectedReceipt(receiptData);
      setReceiptModalOpen(true);
    } catch (err: any) {
      alert(tl("Unable to load receipt: ") + (err?.message || tl("Unknown error")));
    }
  };

  const totalPaid = payments.filter((p) => !p.is_reversed).reduce((acc, p) => acc + p.amount, 0);
  const totalBilled = fees.reduce((acc, f) => acc + f.current_amount, 0);
  const outstandingBal = duesSummary?.total_outstanding || Math.max(0, totalBilled - totalPaid);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={tl("Archived Student Profile & History")}
        maxWidth="840px"
        footer={
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
            <Button
              variant="outline"
              size="md"
              icon={<RotateCcw size={14} />}
              onClick={() => onRestore(student)}
              style={{ color: "var(--color-success)", borderColor: "var(--color-success)" }}
            >
              {tl("Restore Student to Active")} </Button>
            <Button variant="secondary" size="md" onClick={onClose}>
              {tl("Close")} </Button>
          </div>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          
          {/* Header Card */}
          <div
            style={{
              padding: "1.25rem 1.5rem",
              backgroundColor: "var(--color-secondary)",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
              <div
                style={{
                  width: "52px",
                  height: "52px",
                  borderRadius: "50%",
                  backgroundColor: isGraduated ? "#FEF3C7" : "#F1F5F9",
                  color: isGraduated ? "#92400E" : "#475569",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.1rem",
                  fontWeight: 700,
                  border: `2px solid ${isGraduated ? "#FDE68A" : "#CBD5E1"}`,
                }}
              >
                {initials || tl("ST")}
              </div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <h3 style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
                    {student.full_name}
                  </h3>
                  <code style={{ fontSize: "0.75rem", fontWeight: 700, padding: "0.15rem 0.4rem", backgroundColor: "#fff", border: "1px solid var(--color-border)", borderRadius: "4px" }}>
                    {student.student_id}
                  </code>
                </div>
                <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem" }}>
                  {student.class_name} {student.section ? tlf("• Section {0}", student.section) : ""}  {tl("• Father:")} {student.father_name}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              {isGraduated ? (
                <Badge variant="warning" icon={<GraduationCap size={13} />}>
                  {tl("Graduated")} </Badge>
              ) : (
                <Badge variant="neutral" icon={<LogOut size={13} />}>
                  {tl("Left School")} </Badge>
              )}
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem" }}>
            <div style={{ padding: "0.75rem 1rem", backgroundColor: "#FFFFFF", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", textAlign: "center" }}>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", fontWeight: 500 }}>{tl("Total Billed Fees")}</div>
              <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--color-text)", marginTop: "0.2rem" }}>
                {formatCurrency(totalBilled)}
              </div>
            </div>
            <div style={{ padding: "0.75rem 1rem", backgroundColor: "#FFFFFF", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", textAlign: "center" }}>
              <div style={{ fontSize: "0.75rem", color: "var(--color-success)", fontWeight: 500 }}>{tl("Total Paid")}</div>
              <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--color-success)", marginTop: "0.2rem" }}>
                {formatCurrency(totalPaid)}
              </div>
            </div>
            <div style={{ padding: "0.75rem 1rem", backgroundColor: "#FFFFFF", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", textAlign: "center" }}>
              <div style={{ fontSize: "0.75rem", color: outstandingBal > 0 ? "var(--color-error)" : "var(--color-text-secondary)", fontWeight: 500 }}>{tl("Historical Dues")}</div>
              <div style={{ fontSize: "1.05rem", fontWeight: 700, color: outstandingBal > 0 ? "var(--color-error)" : "var(--color-text)", marginTop: "0.2rem" }}>
                {formatCurrency(outstandingBal)}
              </div>
            </div>
          </div>

          {/* Tab Navigation */}
          <div style={{ display: "flex", borderBottom: "1px solid var(--color-border)", gap: "0.5rem" }}>
            <button
              onClick={() => setActiveTab("overview")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.5rem 1rem",
                borderBottom: `2px solid ${activeTab === "overview" ? "var(--color-primary)" : "transparent"}`,
                color: activeTab === "overview" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontWeight: activeTab === "overview" ? 700 : 500,
                fontSize: "0.8125rem",
                background: "none",
                border: "none",
                cursor: "pointer",
              }}
            >
              <User size={14} />
              {tl("Profile Details")} </button>
            <button
              onClick={() => setActiveTab("payments")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.5rem 1rem",
                borderBottom: `2px solid ${activeTab === "payments" ? "var(--color-primary)" : "transparent"}`,
                color: activeTab === "payments" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontWeight: activeTab === "payments" ? 700 : 500,
                fontSize: "0.8125rem",
                background: "none",
                border: "none",
                cursor: "pointer",
              }}
            >
              <CreditCard size={14} />{tl("Payment History (")}{payments.length})
            </button>
            <button
              onClick={() => setActiveTab("fees")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.5rem 1rem",
                borderBottom: `2px solid ${activeTab === "fees" ? "var(--color-primary)" : "transparent"}`,
                color: activeTab === "fees" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontWeight: activeTab === "fees" ? 700 : 500,
                fontSize: "0.8125rem",
                background: "none",
                border: "none",
                cursor: "pointer",
              }}
            >
              <FileText size={14} />{tl("Fee Vouchers (")}{fees.length})
            </button>
            <button
              onClick={() => setActiveTab("dues")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.5rem 1rem",
                borderBottom: `2px solid ${activeTab === "dues" ? "var(--color-primary)" : "transparent"}`,
                color: activeTab === "dues" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontWeight: activeTab === "dues" ? 700 : 500,
                fontSize: "0.8125rem",
                background: "none",
                border: "none",
                cursor: "pointer",
              }}
            >
              <AlertCircle size={14} />
              {tl("Historical Dues")} </button>
          </div>

          {/* TAB 1: OVERVIEW */}
          {activeTab === "overview" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              
              {/* Personal Details */}
              <div style={{ backgroundColor: "#FFFFFF", padding: "1rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
                <h4 style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <User size={14} color="var(--color-primary)" />  {tl("Personal & Family")} </h4>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", fontSize: "0.8125rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Full Name:")}</span>
                    <strong style={{ color: "var(--color-text)" }}>{student.full_name}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Father / Guardian:")}</span>
                    <span style={{ color: "var(--color-text)" }}>{student.father_name}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Phone:")}</span>
                    <span style={{ color: "var(--color-text)" }}>{student.guardian_phone || "—"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Emergency Contact:")}</span>
                    <span style={{ color: "var(--color-text)" }}>{student.emergency_contact || "—"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Gender:")}</span>
                    <span style={{ color: "var(--color-text)" }}>{student.gender || "—"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Date of Birth:")}</span>
                    <span style={{ color: "var(--color-text)" }}>{student.date_of_birth ? formatDate(student.date_of_birth) : "—"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Address:")}</span>
                    <span style={{ color: "var(--color-text)", maxWidth: "200px", textAlign: "right" }}>{student.address || "—"}</span>
                  </div>
                </div>
              </div>

              {/* Academic & Archival Details */}
              <div style={{ backgroundColor: "#FFFFFF", padding: "1rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
                <h4 style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <GraduationCap size={14} color="var(--color-primary)" />  {tl("Academic & Archival")} </h4>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", fontSize: "0.8125rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Student ID / Roll:")}</span>
                    <strong style={{ color: "var(--color-text)" }}>{student.student_id}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Last Enrolled Class:")}</span>
                    <span style={{ color: "var(--color-text)" }}>{student.class_name} {student.section ? `(${student.section})` : ""}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Admission Date:")}</span>
                    <span style={{ color: "var(--color-text)" }}>{formatDate(student.admission_date)}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Archive Reason:")}</span>
                    <strong style={{ color: isGraduated ? "#D97706" : "var(--color-text)" }}>{student.archive_reason || tl("Archived")}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Archive Date:")}</span>
                    <span style={{ color: "var(--color-text)" }}>{student.archived_at ? formatDate(student.archived_at) : "—"}</span>
                  </div>
                  {student.remarks && (
                    <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px dashed var(--color-border)", paddingTop: "0.4rem" }}>
                      <span style={{ color: "var(--color-text-secondary)" }}>{tl("Remarks:")}</span>
                      <span style={{ color: "var(--color-text)", maxWidth: "200px", textAlign: "right" }}>{student.remarks}</span>
                    </div>
                  )}
                </div>
              </div>

            </div>
          )}

          {/* TAB 2: PAYMENT HISTORY */}
          {activeTab === "payments" && (
            <div>
              {isLoadingData ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                  <Skeleton height="36px" />
                  <Skeleton height="36px" />
                  <Skeleton height="36px" />
                </div>
              ) : payments.length === 0 ? (
                <EmptyState
                  icon={<Receipt size={24} />}
                  title={tl("No payment records found")}
                  description={tl("There are no historical payment transactions recorded for this student.")}
                />
              ) : (
                <div style={{ maxHeight: "320px", overflowY: "auto" }}>
                  <Table>
                    <Thead>
                      <Tr>
                        <Th>{tl("Receipt #")}</Th>
                        <Th>{tl("Payment Date")}</Th>
                        <Th>{tl("Amount Paid")}</Th>
                        <Th>{tl("Method")}</Th>
                        <Th>{tl("Status")}</Th>
                        <Th style={{ textAlign: "right" }}>{tl("Receipt")}</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {payments.map((p) => (
                        <Tr key={p.id}>
                          <Td>
                            <code style={{ fontSize: "0.75rem", fontWeight: 600 }}>{p.receipt_number}</code>
                          </Td>
                          <Td style={{ fontSize: "0.8125rem" }}>{formatDate(p.payment_date)}</Td>
                          <Td style={{ fontWeight: 600, color: p.is_reversed ? "var(--color-text-muted)" : "var(--color-success)" }}>
                            {formatCurrency(p.amount)}
                          </Td>
                          <Td style={{ fontSize: "0.8125rem" }}>{tl(String(p.payment_method ?? ""))}</Td>
                          <Td>
                            {p.is_reversed ? (
                              <Badge variant="error">{tl("Reversed")}</Badge>
                            ) : (
                              <Badge variant="success">{tl("Completed")}</Badge>
                            )}
                          </Td>
                          <Td style={{ textAlign: "right" }}>
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<Printer size={12} />}
                              onClick={() => handleViewReceipt(p.id)}
                            >
                              {tl("View")} </Button>
                          </Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: FEE VOUCHERS */}
          {activeTab === "fees" && (
            <div>
              {isLoadingData ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                  <Skeleton height="36px" />
                  <Skeleton height="36px" />
                  <Skeleton height="36px" />
                </div>
              ) : fees.length === 0 ? (
                <EmptyState
                  icon={<FileText size={24} />}
                  title={tl("No fee vouchers found")}
                  description={tl("No monthly billing vouchers were generated for this student during their enrollment.")}
                />
              ) : (
                <div style={{ maxHeight: "320px", overflowY: "auto" }}>
                  <Table>
                    <Thead>
                      <Tr>
                        <Th>{tl("Billing Period")}</Th>
                        <Th>{tl("Due Date")}</Th>
                        <Th>{tl("Current Fee")}</Th>
                        <Th>{tl("Total Due")}</Th>
                        <Th>{tl("Paid Amount")}</Th>
                        <Th>{tl("Remaining")}</Th>
                        <Th>{tl("Status")}</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {fees.map((f) => (
                        <Tr key={f.id}>
                          <Td style={{ fontWeight: 600 }}>{f.billing_period}</Td>
                          <Td style={{ fontSize: "0.8125rem" }}>{formatDate(f.due_date)}</Td>
                          <Td style={{ fontSize: "0.8125rem" }}>{formatCurrency(f.current_amount)}</Td>
                          <Td style={{ fontWeight: 600 }}>{formatCurrency(f.total_due)}</Td>
                          <Td style={{ color: "var(--color-success)" }}>{formatCurrency(f.paid_amount)}</Td>
                          <Td style={{ color: f.remaining_balance > 0 ? "var(--color-error)" : "var(--color-text-muted)", fontWeight: 600 }}>
                            {formatCurrency(f.remaining_balance)}
                          </Td>
                          <Td>
                            {f.status === "Paid" ? (
                              <Badge variant="success">{tl("Paid")}</Badge>
                            ) : f.status === "Partially Paid" ? (
                              <Badge variant="warning">{tl("Partial")}</Badge>
                            ) : (
                              <Badge variant="error">{tl("Unpaid")}</Badge>
                            )}
                          </Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: HISTORICAL DUES */}
          {activeTab === "dues" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div
                style={{
                  padding: "1rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: outstandingBal > 0 ? "#FEF2F2" : "#F0FDF4",
                  border: `1px solid ${outstandingBal > 0 ? "#FCA5A5" : "#86EFAC"}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <h4 style={{ fontSize: "0.9rem", fontWeight: 700, color: outstandingBal > 0 ? "#991B1B" : "#166534", margin: 0 }}>
                    {outstandingBal > 0 ? tl("Pending Historical Balance") : tl("Account Fully Settled")}
                  </h4>
                  <p style={{ fontSize: "0.8125rem", color: outstandingBal > 0 ? "#B91C1C" : "#15803D", margin: "0.2rem 0 0 0" }}>
                    {outstandingBal > 0
                      ? tl("This student has outstanding arrears from past billing periods before being archived.")
                      : tl("All historical fees for this student have been completely cleared.")}
                  </p>
                </div>
                <div style={{ fontSize: "1.25rem", fontWeight: 800, color: outstandingBal > 0 ? "#DC2626" : "#16A34A" }}>
                  {formatCurrency(outstandingBal)}
                </div>
              </div>

              {duesSummary?.unpaid_vouchers && duesSummary.unpaid_vouchers.length > 0 && (
                <div>
                  <h5 style={{ fontSize: "0.8125rem", fontWeight: 700, marginBottom: "0.5rem", color: "var(--color-text)" }}>
                    {tl("Unpaid / Partial Vouchers Breakdown")} </h5>
                  <div style={{ maxHeight: "200px", overflowY: "auto" }}>
                    <Table>
                      <Thead>
                        <Tr>
                          <Th>{tl("Voucher Period")}</Th>
                          <Th>{tl("Total Due")}</Th>
                          <Th>{tl("Paid")}</Th>
                          <Th>{tl("Outstanding")}</Th>
                        </Tr>
                      </Thead>
                      <Tbody>
                        {duesSummary.unpaid_vouchers.map((v) => (
                          <Tr key={v.monthly_fee_id}>
                            <Td style={{ fontWeight: 600 }}>{v.billing_period}</Td>
                            <Td>{formatCurrency(v.total_due)}</Td>
                            <Td style={{ color: "var(--color-success)" }}>{formatCurrency(v.paid_amount)}</Td>
                            <Td style={{ fontWeight: 700, color: "var(--color-error)" }}>{formatCurrency(v.outstanding_amount)}</Td>
                          </Tr>
                        ))}
                      </Tbody>
                    </Table>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </Modal>

      {/* Printable Receipt Preview Modal */}
      {selectedReceipt && (
        <Modal
          isOpen={receiptModalOpen}
          onClose={() => setReceiptModalOpen(false)}
          title={tlf("Receipt #{0}", selectedReceipt.receipt_number)}
          maxWidth="560px"
          footer={
            <div style={{ display: "flex", justifyContent: "space-between", width: "100%" }}>
              <Button
                variant="primary"
                icon={<Printer size={14} />}
                onClick={() => window.print()}
              >
                {tl("Print Receipt")} </Button>
              <Button variant="secondary" onClick={() => setReceiptModalOpen(false)}>
                {tl("Close")} </Button>
            </div>
          }
        >
          <div style={{ padding: "1rem", backgroundColor: "#fff", border: "1px dashed var(--color-border)", borderRadius: "6px" }}>
            <div style={{ textAlign: "center", borderBottom: "1px solid var(--color-border)", paddingBottom: "0.75rem", marginBottom: "0.75rem" }}>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700, margin: 0 }}>{selectedReceipt.school_name}</h3>
              <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", margin: "0.2rem 0 0 0" }}>{tl("Official Payment Receipt")}</p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem", fontSize: "0.8125rem", marginBottom: "0.75rem" }}>
              <div><strong>{tl("Student:")}</strong> {selectedReceipt.student_name}</div>
              <div><strong>{tl("ID:")}</strong> {selectedReceipt.admission_no}</div>
              <div><strong>{tl("Class:")}</strong> {selectedReceipt.student_class}</div>
              <div><strong>{tl("Date:")}</strong> {formatDate(selectedReceipt.payment_date)}</div>
              <div><strong>{tl("Method:")}</strong> {tl(String(selectedReceipt.payment_method ?? ""))}</div>
              <div><strong>{tl("Amount:")}</strong> <span style={{ color: "var(--color-success)", fontWeight: 700 }}>{selectedReceipt.formatted_amount}</span></div>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
