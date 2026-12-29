"use client";

import React, { useState, useEffect, useRef } from "react";
import { AppShell } from "@/components/layout/AppShell";


import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Skeleton } from "@/components/ui/LoadingState";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import { ReceiptModal } from "@/components/receipts/ReceiptModal";
import {
  FeeCollectionDashboard,
  FeeCollectionDashboardRef,
} from "@/components/fee-submission/FeeCollectionDashboard";
import { PaymentReceiptsSection } from "@/components/fee-submission/PaymentReceiptsSection";

import {
  getStudents,
  getStudentById,
  getStudentOutstandingFees,
  recordPayment,
  newIdempotencyKey,
  getPayments,
} from "@/lib/api";

import { Student } from "@/types/student";
import {
  StudentOutstandingSummary,
  Payment,
  PaymentCreate,
  PaymentMethod,
} from "@/types/payment";
import { formatCurrency, formatDate } from "@/lib/formatters";
import {
  Search,
  User,
  CreditCard,
  CheckCircle2,
  Calendar,
  AlertCircle,
  Clock,
  Printer,
  History,
  Receipt,
  Check,
  X,
  Layers,
  ArrowRight,
  ShieldAlert,
} from "lucide-react";

export default function FeeSubmissionPage() {
  const { canCollectPayment, isLoading: isAuthLoading } = useAuth();
  const { t, language, tl , tlf } = useLanguage();
  const { success, error: toastError } = useToast();


  // Search State
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [searchResults, setSearchResults] = useState<Student[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [showDropdown, setShowDropdown] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Selected Student & Outstanding Dues
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [outstandingData, setOutstandingData] = useState<StudentOutstandingSummary | null>(null);
  const [isLoadingOutstanding, setIsLoadingOutstanding] = useState<boolean>(false);

  // Student Recent Payment History
  const [recentPayments, setRecentPayments] = useState<Payment[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState<boolean>(false);

  // Form Fields
  const todayIso = new Date().toISOString().split("T")[0];
  const [amountReceived, setAmountReceived] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Cash");
  const [paymentDate, setPaymentDate] = useState<string>(todayIso);
  const [referenceNumber, setReferenceNumber] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);

  // Submission & Dialogs
  const [isConfirmOpen, setIsConfirmOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  // One Idempotency-Key per payment attempt: reused if the same form
  // is retried after a failure, regenerated when the payload changes.
  const paymentAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);


  // Success State & Receipt
  const [completedPayment, setCompletedPayment] = useState<Payment | null>(null);
  const [receiptPaymentId, setReceiptPaymentId] = useState<number | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState<boolean>(false);

  // Fee Collection Dashboard Ref
  const dashboardRef = useRef<FeeCollectionDashboardRef>(null);

  // Tab State: Fee Collection Counter vs Payment Receipts
  const [activeTab, setActiveTab] = useState<"counter" | "receipts">("counter");



  // Close search dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Debounced search for students
  useEffect(() => {
    if (!searchTerm.trim()) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        const res = await getStudents({ search: searchTerm.trim(), page_size: 6 });
        setSearchResults(res.items);
        setShowDropdown(true);
      } catch (err) {
        console.error(tl("Student search error:"), err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Load student financial profile
  const handleSelectStudent = async (student: Student) => {
    setSelectedStudent(student);
    setSearchTerm(`${student.first_name} ${student.last_name || ""} (${student.student_id})`.trim());
    setShowDropdown(false);
    setFormError(null);
    setCompletedPayment(null);
    setIsConfirmOpen(false);
    setPaymentMethod("Cash");

    try {
      setIsLoadingOutstanding(true);
      setIsLoadingHistory(true);

      const [summary, history] = await Promise.all([
        getStudentOutstandingFees(student.id),
        getPayments({ student_id: student.id, page: 1, page_size: 5 }),
      ]);

      setOutstandingData(summary);
      setRecentPayments(history.items);

      if (summary.total_outstanding > 0) {
        setAmountReceived(String(summary.total_outstanding));
      } else {
        setAmountReceived("");
      }
    } catch (err: any) {
      console.error(tl("Failed to load student fees:"), err);
      setFormError(err?.message || tl("Failed to load student financial summary."));
    } finally {
      setIsLoadingOutstanding(false);
      setIsLoadingHistory(false);
    }
  };

  // Preselect student if studentId is passed via URL (e.g. from Global Search)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const queryStudentId = params.get("studentId");
      if (queryStudentId) {
        const sId = parseInt(queryStudentId, 10);
        if (!isNaN(sId)) {
          getStudentById(sId)
            .then((st) => {
              if (st) handleSelectStudent(st);
            })
            .catch((err) => console.error("Could not preselect student:", err));
        }
      }
    }
  }, []);



  // Calculate Real-time Allocation & Remaining Balance
  const parsedAmount = parseFloat(amountReceived) || 0;
  const totalOutstanding = outstandingData?.total_outstanding || 0;
  const projectedRemaining = Math.max(0, totalOutstanding - parsedAmount);

  // Compute itemized voucher allocation breakdown
  const computedAllocations: { voucher: any; allocated: number; remainingAfter: number }[] = [];
  if (outstandingData && outstandingData.unpaid_vouchers) {
    let unallocatedAmount = parsedAmount;
    for (const v of outstandingData.unpaid_vouchers) {
      if (unallocatedAmount <= 0) {
        computedAllocations.push({
          voucher: v,
          allocated: 0,
          remainingAfter: v.outstanding_amount,
        });
      } else {
        const alloc = Math.min(unallocatedAmount, v.outstanding_amount);
        computedAllocations.push({
          voucher: v,
          allocated: alloc,
          remainingAfter: Math.max(0, v.outstanding_amount - alloc),
        });
        unallocatedAmount -= alloc;
      }
    }
  }

  // Pre-submission Validation
  const handleInitiatePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) {
      setFormError(tl("Please search and select a student first."));
      return;
    }

    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setFormError(tl("Please enter a valid payment amount greater than zero."));
      return;
    }

    if (parsedAmount > totalOutstanding + 0.01) {
      setFormError(
        tlf("Payment amount cannot exceed the total outstanding balance ({0}).", outstandingData?.formatted_total_outstanding)
      );
      return;
    }

    setFormError(null);
    setIsConfirmOpen(true);
  };

  // Final Confirmed Execution with Double-Submit Guard
  const handleConfirmSubmit = async () => {
    if (isSubmittingRef.current || isSubmitting) return;

    if (!selectedStudent) return;

    try {
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setFormError(null);

      const payload: PaymentCreate = {
        student_id: selectedStudent.id,
        amount: parsedAmount,
        payment_method: paymentMethod,
        payment_date: paymentDate,
        reference_number: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      };


      const fingerprint = JSON.stringify(payload);
      if (paymentAttemptRef.current?.fingerprint !== fingerprint) {
        paymentAttemptRef.current = { fingerprint, key: newIdempotencyKey() };
      }
      const result = await recordPayment(payload, paymentAttemptRef.current.key);
      paymentAttemptRef.current = null;

      setCompletedPayment(result);
      setIsConfirmOpen(false);
      success(tl("Payment Recorded"), tlf("Payment of {0} recorded successfully.", result.formatted_amount));

      // Refresh student financial status
      const [updatedSummary, updatedHistory] = await Promise.all([
        getStudentOutstandingFees(selectedStudent.id),
        getPayments({ student_id: selectedStudent.id, page: 1, page_size: 5 }),
      ]);

      setOutstandingData(updatedSummary);
      setRecentPayments(updatedHistory.items);
      setAmountReceived(updatedSummary.total_outstanding > 0 ? String(updatedSummary.total_outstanding) : "");

      // Refresh Fee Collection Dashboard metrics
      dashboardRef.current?.refresh().catch(() => {});
    } catch (err: any) {
      console.error("Payment submission failed:", err);
      setFormError(err?.message || tl("Failed to record payment transaction."));
      toastError(tl("Payment Failed"), err?.message || tl("Payment transaction could not be completed."));
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const handlePrintReceipt = (paymentId: number) => {
    setReceiptPaymentId(paymentId);
    setIsReceiptModalOpen(true);
  };

  if (!isAuthLoading && !canCollectPayment) {
    return (
      <AppShell>
        <div style={{ padding: "4rem 1.5rem", textAlign: "center", backgroundColor: "#FFFFFF", borderRadius: "var(--radius-lg)", border: "1px solid var(--color-border)", margin: "2rem auto", maxWidth: "600px" }}>
          <div style={{ width: "56px", height: "56px", borderRadius: "50%", backgroundColor: "#FEF2F2", color: "#DC2626", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem auto" }}>
            <ShieldAlert size={28} />
          </div>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
            {tl("Access Restricted")} </h2>
          <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", lineHeight: 1.5 }}>
            {language === "ur" ? tl("آپ کے اکاؤنٹ کا کردار ناظر (Viewer) ہے اور آپ کو فیس وصولی کاؤنٹر تک رسائی کی اجازت نہیں ہے۔") : <>{tl("Your account has a")}{' '}<strong>{tl("Viewer")}</strong>{' '}{tl("role and does not have permission to access the Fee Collection counter.")}</>}
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>

      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", maxWidth: "1200px", margin: "0 auto" }}>
        
        {/* Page Banner */}
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "1.25rem 1.5rem",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            boxShadow: "var(--shadow-xs)",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <div
                style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "#111827",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <CreditCard size={20} color="#FFFFFF" />
              </div>
              <h1 style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text)", margin: 0 }}>
                {t("feeSubmissionCollection")}
              </h1>
            </div>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "4px", margin: 0 }}>
              {tl("Rapid student fee collection counter. Record full or partial payments, review previous arrears, and print official fee receipts.")} </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Button
              variant={activeTab === "receipts" ? "primary" : "secondary"}
              size="md"
              icon={<Receipt size={16} />}
              onClick={() => setActiveTab(activeTab === "counter" ? "receipts" : "counter")}
              style={{ fontWeight: 600 }}
            >
              {activeTab === "counter" ? t("paymentReceiptsBulkPrint") : t("feeCollectionCounter")}
            </Button>
            <Badge variant="info">{t("counterCashierMode")}</Badge>
          </div>
        </div>

        {/* Tab Toggle Navigation */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            borderBottom: "1px solid var(--color-border)",
            paddingBottom: "0.5rem",
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab("counter")}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: activeTab === "counter" ? "var(--color-primary)" : "transparent",
              color: activeTab === "counter" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              transition: "all 0.15s ease",
            }}
          >
            <CreditCard size={15} />
            <span>{t("feeCollectionCounter")}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("receipts")}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: activeTab === "receipts" ? "var(--color-primary)" : "transparent",
              color: activeTab === "receipts" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              transition: "all 0.15s ease",
            }}
          >
            <Receipt size={15} />
            <span>{t("paymentReceiptsBulkPrint")}</span>
          </button>
        </div>

        {activeTab === "receipts" && (
          <PaymentReceiptsSection />
        )}

        {activeTab === "counter" && (
          <>
            {/* ── Fee Collection Dashboard ── */}
            <FeeCollectionDashboard ref={dashboardRef} />



        {/* Success Alert with Print Receipt Button */}
        {completedPayment && (
          <div
            style={{
              backgroundColor: "#F0FDF4",
              border: "1px solid #BBF7D0",
              borderRadius: "var(--radius-md)",
              padding: "1.25rem",
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
              boxShadow: "var(--shadow-xs)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <div
                  style={{
                    width: "40px",
                    height: "40px",
                    borderRadius: "50%",
                    backgroundColor: "#16A34A",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <Check size={24} color="#FFFFFF" />
                </div>
                <div>
                  <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "#166534" }}>
                    {tl("Payment Submitted Successfully")} </div>
                  <div style={{ fontSize: "0.8125rem", color: "#15803D" }}>
                    {tl("Receipt")} <strong>{completedPayment.receipt_number}</strong>  {tl("• Amount:")} <strong>{completedPayment.formatted_amount}</strong> ({tl(String(completedPayment.payment_method ?? ""))})
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: "0.75rem" }}>
                <Button
                  variant="primary"
                  size="md"
                  icon={<Printer size={16} />}
                  onClick={() => handlePrintReceipt(completedPayment.id)}
                  style={{ backgroundColor: "#16A34A", borderColor: "#16A34A" }}
                >
                  {tl("Print Payment Receipt")} </Button>
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => setCompletedPayment(null)}
                >
                  {tl("Dismiss")} </Button>
              </div>
            </div>
          </div>
        )}

        {/* 1. Student Search & Quick Selector */}
        <Card>
          <CardHeader
            title={
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Search size={18} color="var(--color-primary)" />
                <span style={{ fontSize: "1.05rem", fontWeight: 700 }}>{t("searchSelectStudent")}</span>
              </div>
            }
            subtitle={tl("Look up student by full name, admission ID (e.g. ST-1001), or class")}
          />
          <CardBody>
            <div ref={searchContainerRef} style={{ position: "relative" }}>
              <Input
                label={tl("Student Lookup")}
                placeholder={tl("Type name, student ID, or guardian phone...")}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                leftIcon={<Search size={18} />}
                autoComplete="off"
              />

              {/* Suggestions Dropdown */}
              {showDropdown && searchResults.length > 0 && (
                <div
                  style={{
                    position: "absolute",
                    top: "100%",
                    left: 0,
                    right: 0,
                    zIndex: 100,
                    backgroundColor: "#FFFFFF",
                    border: "1px solid var(--color-border)",
                    borderRadius: "var(--radius-sm)",
                    boxShadow: "var(--shadow-lg)",
                    marginTop: "4px",
                    maxHeight: "260px",
                    overflowY: "auto",
                  }}
                >
                  {searchResults.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => handleSelectStudent(s)}
                      style={{
                        padding: "0.75rem 1rem",
                        cursor: "pointer",
                        borderBottom: "1px solid var(--color-border)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontSize: "0.875rem",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--color-surface)")}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                    >
                      <div>
                        <strong style={{ color: "var(--color-text)" }}>
                          {s.first_name} {s.last_name || ""}
                        </strong>
                        <span style={{ color: "var(--color-text-secondary)", fontSize: "0.75rem", marginLeft: "6px" }}>
                          ({s.student_id})
                        </span>
                        <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
                          {tl("Father:")} {s.father_name}  {tl("• Phone:")} {s.guardian_phone}
                        </div>
                      </div>
                      <Badge variant="neutral">{s.class_name}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardBody>
        </Card>

        {/* 2. Selected Student Financial Overview */}
        {selectedStudent && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1.25rem" }}>
            
            {/* Student Profile Card */}
            <Card>
              <CardHeader
                title={<span style={{ fontSize: "1rem", fontWeight: 700 }}>{tl("Student Information")}</span>}
              />
              <CardBody style={{ paddingTop: 0 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", fontSize: "0.85rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Student Name:")}</span>
                    <strong style={{ color: "var(--color-text)" }}>{selectedStudent.first_name} {selectedStudent.last_name || ""}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Student ID / Code:")}</span>
                    <code>{selectedStudent.student_id}</code>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Class & Section:")}</span>
                    <strong style={{ color: "var(--color-text)" }}>{selectedStudent.class_name}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Father / Guardian:")}</span>
                    <span>{selectedStudent.father_name}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Guardian Contact:")}</span>
                    <span>{selectedStudent.guardian_phone || "—"}</span>
                  </div>
                </div>
              </CardBody>
            </Card>

            {/* Financial Status Summary Card */}
            <Card>
              <CardHeader
                title={<span style={{ fontSize: "1rem", fontWeight: 700 }}>{tl("Outstanding Balance")}</span>}
              />
              <CardBody style={{ paddingTop: 0 }}>
                {isLoadingOutstanding ? (
                  <Skeleton height="100px" />
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                      <span style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>{tl("Total Outstanding Dues:")}</span>
                      <span
                        style={{
                          fontSize: "1.5rem",
                          fontWeight: 800,
                          color: totalOutstanding > 0 ? "var(--color-error)" : "var(--color-success)",
                        }}
                      >
                        {outstandingData?.formatted_total_outstanding || tl("Rs. 0")}
                      </span>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem", color: "var(--color-text-secondary)", borderTop: "1px solid var(--color-border)", paddingTop: "0.5rem" }}>
                      <span>{tl("Outstanding Vouchers:")}</span>
                      <strong>{outstandingData?.unpaid_vouchers.length || 0}  {tl("Month(s)")}</strong>
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                      <span>{tl("Status:")}</span>
                      <Badge variant={totalOutstanding > 0 ? "error" : "success"}>
                        {totalOutstanding > 0 ? tl("Payment Due") : tl("All Fees Cleared")}
                      </Badge>
                    </div>
                  </div>
                )}
              </CardBody>
            </Card>
          </div>
        )}

        {/* 3. Outstanding Vouchers Breakdown Table */}
        {selectedStudent && outstandingData && outstandingData.unpaid_vouchers.length > 0 && (
          <Card>
            <CardHeader
              title={<span style={{ fontSize: "1rem", fontWeight: 700 }}>{tl("Unpaid Monthly Fee Vouchers")}</span>}
              subtitle={tl("Payments are automatically allocated starting from the oldest billing period")}
            />
            <CardBody style={{ paddingTop: 0 }}>
              <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", overflow: "hidden" }}>
                <Table>
                  <Thead>
                    <Tr>
                      <Th>{tl("Billing Period")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Current Fee")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Arrears Included")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Total Payable")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Paid So Far")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Outstanding Dues")}</Th>
                      <Th style={{ textAlign: "center" }}>{tl("Status")}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {outstandingData.unpaid_vouchers.map((v) => (
                      <Tr key={v.monthly_fee_id}>
                        <Td>
                          <strong style={{ color: "var(--color-text)" }}>{v.billing_period}</strong>
                        </Td>
                        <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                          {formatCurrency(v.current_amount)}
                        </Td>
                        <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                          {formatCurrency(v.previous_arrears)}
                        </Td>
                        <Td style={{ textAlign: "right" }}>
                          <strong>{v.formatted_total_due}</strong>
                        </Td>
                        <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                          {v.formatted_paid_amount}
                        </Td>
                        <Td style={{ textAlign: "right" }}>
                          <strong style={{ color: "var(--color-error)" }}>{v.formatted_outstanding}</strong>
                        </Td>
                        <Td style={{ textAlign: "center" }}>
                          <Badge variant={v.status === "Partially Paid" ? "warning" : "error"}>
                            {v.status}
                          </Badge>
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </div>
            </CardBody>
          </Card>
        )}

        {/* 4. Payment Submission Form */}
        {selectedStudent && totalOutstanding > 0 && (
          <Card>
            <CardHeader
              title={
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <CreditCard size={18} color="#0284C7" />
                  <span style={{ fontSize: "1.05rem", fontWeight: 700 }}>{tl("Fee Submission & Cash Receipt")}</span>
                </div>
              }
              subtitle={tl("Enter the amount received from the student/guardian. Full and partial amounts are supported.")}
            />
            <CardBody>
              <form onSubmit={handleInitiatePayment} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                
                {formError && (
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
                      fontSize: "0.85rem",
                    }}
                  >
                    <AlertCircle size={16} style={{ flexShrink: 0 }} />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Primary Payment Inputs */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
                  
                  {/* Amount Received Input */}
                  <div>
                    <Input
                      label={tl("Amount Received (PKR)")}
                      type="number"
                      step="any"
                      min="1"
                      placeholder={tl("e.g. 5000")}
                      value={amountReceived}
                      onChange={(e) => setAmountReceived(e.target.value)}
                      required
                      helperText={tl("Supports full or partial payment")}
                    />

                    {/* Quick Pre-fill Shortcuts */}
                    <div style={{ display: "flex", gap: "0.4rem", marginTop: "6px" }}>
                      <button
                        type="button"
                        onClick={() => setAmountReceived(String(totalOutstanding))}
                        style={{
                          fontSize: "0.725rem",
                          padding: "2px 8px",
                          borderRadius: "var(--radius-xs)",
                          border: "1px solid var(--color-border)",
                          backgroundColor: "#FFFFFF",
                          cursor: "pointer",
                          color: "var(--color-primary)",
                          fontWeight: 600,
                        }}
                      >{tl("Full Pay (")}{formatCurrency(totalOutstanding)})
                      </button>
                      {totalOutstanding > 1000 && (
                        <button
                          type="button"
                          onClick={() => setAmountReceived(String(Math.round(totalOutstanding / 2)))}
                          style={{
                            fontSize: "0.725rem",
                            padding: "2px 8px",
                            borderRadius: "var(--radius-xs)",
                            border: "1px solid var(--color-border)",
                            backgroundColor: "#FFFFFF",
                            cursor: "pointer",
                            color: "var(--color-text-secondary)",
                            fontWeight: 600,
                          }}
                        >{tl("Half Pay (")}{formatCurrency(Math.round(totalOutstanding / 2))})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Payment Method Selector */}
                  <Select
                    label={tl("Payment Method")}
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    options={[
                      { value: "Cash", label: tl("Cash") },
                      { value: "Bank", label: tl("Bank") },
                      { value: "Easypaisa", label: tl("Easypaisa") },
                      { value: "Other", label: tl("Other") },
                    ]}
                    required
                  />

                  {/* Payment Date */}
                  <Input
                    label={tl("Payment Date")}
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    required
                  />

                  {/* Reference # */}
                  <Input
                    label={tl("Receipt Reference / Book Slip # (Optional)")}
                    placeholder={tl("e.g. Receipt book serial # or slip #")}
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    helperText={tl("Optional reference number for physical receipt tracking")}
                  />
                </div>


                {/* Notes */}
                <Input
                  label={tl("Cashier Remarks / Notes (Optional)")}
                  placeholder={tl("e.g. Received in cash from student's father")}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />

                {/* Real-time Calculation Summary Bar */}
                {parsedAmount > 0 && (
                  <div
                    style={{
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                      borderRadius: "var(--radius-sm)",
                      padding: "1rem",
                      display: "flex",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "1rem",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{tl("Total Outstanding:")}</div>
                      <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--color-text)" }}>{formatCurrency(totalOutstanding)}</div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center" }}>
                      <ArrowRight size={18} color="var(--color-text-muted)" />
                    </div>

                    <div>
                      <div style={{ fontSize: "0.75rem", color: "#166534" }}>{tl("Amount Being Paid:")}</div>
                      <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "#16A34A" }}>{formatCurrency(parsedAmount)}</div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center" }}>
                      <ArrowRight size={18} color="var(--color-text-muted)" />
                    </div>

                    <div>
                      <div style={{ fontSize: "0.75rem", color: projectedRemaining > 0 ? "var(--color-error)" : "var(--color-text-secondary)" }}>
                        {tl("Remaining Balance:")} </div>
                      <div style={{ fontSize: "1.1rem", fontWeight: 700, color: projectedRemaining > 0 ? "var(--color-error)" : "var(--color-success)" }}>
                        {formatCurrency(projectedRemaining)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Submit Action */}
                <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "0.75rem", borderTop: "1px solid var(--color-border)" }}>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    icon={<CreditCard size={18} />}
                    isLoading={isSubmitting}
                    disabled={isSubmitting || parsedAmount <= 0 || parsedAmount > totalOutstanding}
                  >
                    {isSubmitting ? tl("Processing Payment...") : tlf("Submit Fee Payment ({0})", formatCurrency(parsedAmount))}
                  </Button>
                </div>

              </form>
            </CardBody>
          </Card>
        )}

        {/* 5. Confirmation Dialog Modal */}
        {isConfirmOpen && (
          <div
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 1000,
              backgroundColor: "rgba(0, 0, 0, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "1rem",
            }}
          >
            <div
              style={{
                backgroundColor: "#FFFFFF",
                borderRadius: "var(--radius-md)",
                boxShadow: "var(--shadow-xl)",
                maxWidth: "540px",
                width: "100%",
                padding: "1.5rem",
                display: "flex",
                flexDirection: "column",
                gap: "1.25rem",
              }}
            >
              <div>
                <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--color-text)" }}>
                  {tl("Confirm Payment Submission")} </div>
                <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {tl("Please review the transaction summary before finalizing the fee submission.")} </div>
              </div>

              <div
                style={{
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  padding: "1rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem",
                  fontSize: "0.85rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--color-text-secondary)" }}>{tl("Student:")}</span>
                  <strong>{selectedStudent?.first_name} {selectedStudent?.last_name || ""} ({selectedStudent?.student_id})</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--color-text-secondary)" }}>{tl("Total Outstanding:")}</span>
                  <span>{formatCurrency(totalOutstanding)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--color-text-secondary)" }}>{tl("Amount Received:")}</span>
                  <strong style={{ color: "#16A34A", fontSize: "1rem" }}>{formatCurrency(parsedAmount)}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--color-text-secondary)" }}>{tl("Payment Method:")}</span>
                  <Badge variant="info">{paymentMethod}</Badge>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "var(--color-text-secondary)" }}>{tl("Remaining Balance:")}</span>
                  <strong style={{ color: projectedRemaining > 0 ? "var(--color-error)" : "var(--color-success)" }}>
                    {formatCurrency(projectedRemaining)}
                  </strong>
                </div>
                {referenceNumber && (
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--color-text-secondary)" }}>{tl("Reference #:")}</span>
                    <code>{referenceNumber}</code>
                  </div>
                )}

              </div>

              {/* Itemized Allocation Review */}
              <div>
                <div style={{ fontSize: "0.775rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "4px" }}>
                  {tl("Payment Allocation Breakdown:")} </div>
                <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-xs)", overflow: "hidden" }}>
                  {computedAllocations.map(({ voucher, allocated, remainingAfter }, idx) => (
                    <div
                      key={voucher.monthly_fee_id}
                      style={{
                        padding: "0.4rem 0.75rem",
                        fontSize: "0.775rem",
                        display: "flex",
                        justifyContent: "space-between",
                        borderBottom: idx < computedAllocations.length - 1 ? "1px solid var(--color-border)" : "none",
                        backgroundColor: allocated > 0 ? "#F0FDF4" : "#FFFFFF",
                      }}
                    >
                      <span>{voucher.billing_period}:</span>
                      <span>
                        {tl("Allocated:")} <strong>{formatCurrency(allocated)}</strong>{' '}{tl("(Remaining:")}{' '}{formatCurrency(remainingAfter)})
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
                <Button
                  variant="outline"
                  onClick={() => setIsConfirmOpen(false)}
                  disabled={isSubmitting}
                >
                  {tl("Cancel")} </Button>
                <Button
                  variant="primary"
                  onClick={handleConfirmSubmit}
                  isLoading={isSubmitting}
                  disabled={isSubmitting}
                  style={{ backgroundColor: "#16A34A", borderColor: "#16A34A" }}
                >
                  {isSubmitting ? tl("Processing Payment...") : tl("Confirm Payment")}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* 6. Recent Payment History */}
        {selectedStudent && recentPayments.length > 0 && (
          <Card>
            <CardHeader
              title={
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <History size={18} color="var(--color-primary)" />
                  <span style={{ fontSize: "1rem", fontWeight: 700 }}>{tl("Recent Payment History")}</span>
                </div>
              }
              subtitle={tl("Past transactions and receipts recorded for this student")}
            />
            <CardBody style={{ paddingTop: 0 }}>
              <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", overflow: "hidden" }}>
                <Table>
                  <Thead>
                    <Tr>
                      <Th>{tl("Receipt #")}</Th>
                      <Th>{tl("Payment Date")}</Th>
                      <Th>{tl("Method")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Amount")}</Th>
                      <Th>{tl("Reference")}</Th>
                      <Th style={{ textAlign: "center" }}>{tl("Receipt")}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {recentPayments.map((p) => (
                      <Tr key={p.id}>
                        <Td>
                          <code style={{ fontWeight: 700 }}>{p.receipt_number}</code>
                        </Td>
                        <Td>{formatDate(p.payment_date)}</Td>
                        <Td>
                          <Badge variant="neutral">{p.payment_method}</Badge>
                        </Td>
                        <Td style={{ textAlign: "right" }}>
                          <strong style={{ color: "#16A34A" }}>{p.formatted_amount}</strong>
                        </Td>
                        <Td style={{ color: "var(--color-text-secondary)" }}>{p.reference_number || "—"}</Td>
                        <Td style={{ textAlign: "center" }}>
                          <Button
                            variant="outline"
                            size="sm"
                            icon={<Printer size={14} />}
                            onClick={() => handlePrintReceipt(p.id)}
                          >
                            {tl("Print")} </Button>
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </div>
            </CardBody>
          </Card>
        )}
        </>
        )}

        {/* Printable Receipt Modal */}
        <ReceiptModal
          isOpen={isReceiptModalOpen}
          onClose={() => {
            setIsReceiptModalOpen(false);
            setReceiptPaymentId(null);
          }}
          paymentId={receiptPaymentId}
        />

      </div>
    </AppShell>
  );
}
