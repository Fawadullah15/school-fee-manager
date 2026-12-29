"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { PaymentHistoryTable } from "@/components/payments/PaymentHistoryTable";
import { PaymentDetailModal } from "@/components/payments/PaymentDetailModal";
import { PaymentReversalModal } from "@/components/payments/PaymentReversalModal";
import { ReceiptModal } from "@/components/receipts/ReceiptModal";
import { StudentFinancialHistoryTab } from "@/components/payments/StudentFinancialHistoryTab";
import {
  getPayments,
  reversePayment,
  getSchoolClasses,
  getStudents,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Payment, PaymentFilterParams } from "@/types/payment";
import { SchoolClass } from "@/types/academic";
import { Student } from "@/types/student";
import { formatCurrency } from "@/lib/formatters";
import {
  History,
  Building,
  GraduationCap,
  User,
  Calendar,
  Search,
  Receipt,
  X,
  CreditCard,
  Sparkles,
  Layers,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

type MainTab = "payment_history" | "financial_history";
type HistoryTab = "overall" | "class_wise" | "individual";
type DateFilterPreset = "all" | "today" | "this_month" | "this_year" | "custom";

export default function PaymentHistoryPage() {
  const { tl , tlf } = useLanguage();
  const { isAuthenticated } = useAuth();
  const { success: showSuccessToast, error: showErrorToast } = useToast();

  // 0. Main Section Tab (Payment History vs Student Financial History)
  const [mainTab, setMainTab] = useState<MainTab>("payment_history");

  // 1. Payment History Sub-Tab
  const [activeTab, setActiveTab] = useState<HistoryTab>("overall");


  // 2. Date Filter States
  const [datePreset, setDatePreset] = useState<DateFilterPreset>("this_month");
  const [customFrom, setCustomFrom] = useState<string>("");
  const [customTo, setCustomTo] = useState<string>("");

  // 3. Class Filter State
  const [classesList, setClassesList] = useState<SchoolClass[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>("All");

  // 4. Individual Student Search State
  const [studentSearchTerm, setStudentSearchTerm] = useState<string>("");
  const [studentSearchResults, setStudentSearchResults] = useState<Student[]>([]);
  const [isSearchingStudents, setIsSearchingStudents] = useState<boolean>(false);
  const [showStudentDropdown, setShowStudentDropdown] = useState<boolean>(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const studentSearchContainerRef = useRef<HTMLDivElement>(null);

  // 5. Payment Records & Pagination State
  const [payments, setPayments] = useState<Payment[]>([]);
  const [totalPayments, setTotalPayments] = useState<number>(0);
  const [totalCollected, setTotalCollected] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // 6. Modal States
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);
  const [paymentToReverse, setPaymentToReverse] = useState<Payment | null>(null);
  const [isReversalModalOpen, setIsReversalModalOpen] = useState<boolean>(false);
  const [isReversing, setIsReversing] = useState<boolean>(false);
  const [receiptPaymentId, setReceiptPaymentId] = useState<number | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState<boolean>(false);

  // Helper to compute date strings from preset
  const getDateRange = useCallback((preset: DateFilterPreset, from: string, to: string) => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const todayStr = `${year}-${month}-${day}`;

    if (preset === "today") {
      return { date_from: todayStr, date_to: todayStr };
    }
    if (preset === "this_month") {
      const firstDay = `${year}-${month}-01`;
      const lastDay = new Date(year, now.getMonth() + 1, 0).getDate();
      const lastDayStr = `${year}-${month}-${String(lastDay).padStart(2, "0")}`;
      return { date_from: firstDay, date_to: lastDayStr };
    }
    if (preset === "this_year") {
      const firstDay = `${year}-01-01`;
      const lastDay = `${year}-12-31`;
      return { date_from: firstDay, date_to: lastDay };
    }
    if (preset === "custom") {
      return {
        date_from: from || undefined,
        date_to: to || undefined,
      };
    }
    return { date_from: undefined, date_to: undefined };
  }, []);

  // Load Classes on mount
  useEffect(() => {
    if (!isAuthenticated) return;
    getSchoolClasses(true)
      .then((cls) => {
        setClassesList(cls);
        if (cls.length > 0 && selectedClass === "All" && activeTab === "class_wise") {
          setSelectedClass(cls[0].name);
        }
      })
      .catch((err) => console.error(tl("Failed to load classes:"), err));
  }, [activeTab, selectedClass, isAuthenticated]);

  // Close Student Search Dropdown on Click Outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        studentSearchContainerRef.current &&
        !studentSearchContainerRef.current.contains(e.target as Node)
      ) {
        setShowStudentDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Debounced Student Search
  useEffect(() => {
    if (!isAuthenticated || activeTab !== "individual") return;
    if (!studentSearchTerm.trim()) {
      setStudentSearchResults([]);
      setShowStudentDropdown(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingStudents(true);
      try {
        const res = await getStudents({
          search: studentSearchTerm.trim(),
          page_size: 8,
        });
        setStudentSearchResults(res.items);
        setShowStudentDropdown(true);
      } catch (err) {
        console.error(tl("Student search error:"), err);
      } finally {
        setIsSearchingStudents(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [studentSearchTerm, activeTab, isAuthenticated]);

  // Fetch Payments Core Query
  const fetchPaymentHistory = useCallback(async () => {
    if (!isAuthenticated) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const { date_from, date_to } = getDateRange(datePreset, customFrom, customTo);

      const params: PaymentFilterParams = {
        page,
        page_size: pageSize,
        date_from,
        date_to,
      };

      if (activeTab === "overall") {
        if (searchQuery.trim()) params.search = searchQuery.trim();
      } else if (activeTab === "class_wise") {
        if (selectedClass && selectedClass !== "All") {
          params.class_name = selectedClass;
        }
        if (searchQuery.trim()) params.search = searchQuery.trim();
      } else if (activeTab === "individual") {
        if (selectedStudent) {
          params.student_id = selectedStudent.id;
        } else {
          // If no student selected yet, return empty list cleanly
          setPayments([]);
          setTotalPayments(0);
          setTotalCollected(0);
          setTotalPages(1);
          setIsLoading(false);
          return;
        }
      }

      const res = await getPayments(params);
      setPayments(res.items || []);
      setTotalPayments(res.total || 0);
      setTotalCollected(res.total_collected || 0);
      setTotalPages(res.total_pages || 1);
    } catch (err: any) {
      console.error(tl("Failed to load payments:"), err);
      showErrorToast(tl("Unable to load payment history. Please try again."));
    } finally {
      setIsLoading(false);
    }
  }, [
    activeTab,
    datePreset,
    customFrom,
    customTo,
    selectedClass,
    selectedStudent,
    searchQuery,
    page,
    pageSize,
    getDateRange,
    showErrorToast,
    isAuthenticated,
  ]);

  // Refetch when filters or tab change
  useEffect(() => {
    if (isAuthenticated) {
      fetchPaymentHistory();
    }
  }, [fetchPaymentHistory, isAuthenticated]);


  // Tab Change Handler
  const handleTabChange = (tab: HistoryTab) => {
    setActiveTab(tab);
    setPage(1);
    setSearchQuery("");
    if (tab === "class_wise" && selectedClass === "All" && classesList.length > 0) {
      setSelectedClass(classesList[0].name);
    }
  };

  // Student Selection Handlers
  const handleSelectStudent = (student: Student) => {
    setSelectedStudent(student);
    setShowStudentDropdown(false);
    setStudentSearchTerm(`${student.first_name} ${student.last_name || ""} (${student.student_id})`);
    setPage(1);
  };

  const handleClearStudent = () => {
    setSelectedStudent(null);
    setStudentSearchTerm("");
    setPage(1);
  };

  // Payment Reversal Handler
  const handleConfirmReversal = async (paymentId: number, reason: string) => {
    try {
      setIsReversing(true);
      const reversed = await reversePayment(paymentId, reason);
      showSuccessToast(tlf("Payment {0} reversed successfully.", reversed.receipt_number));
      setIsReversalModalOpen(false);
      setPaymentToReverse(null);
      fetchPaymentHistory();
    } catch (err: any) {
      console.error("Reversal error:", err);
      showErrorToast(err?.message || tl("Unable to reverse payment. Please try again."));
    } finally {
      setIsReversing(false);
    }
  };

  return (
    <AppShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        
        {/* ── 1. Header Bar ── */}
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
            <h1 style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--color-text)", letterSpacing: "-0.01em", margin: 0 }}>
              {mainTab === "payment_history" ? tl("Payment History") : tl("Student Financial History")}
            </h1>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", margin: 0 }}>
              {mainTab === "payment_history"
                ? tl("View and audit fee payment logs across school, individual classes, or specific student records.")
                : tl("Search and inspect complete student billing records, fee vouchers, concessions, penalties, and account statements.")}
            </p>
          </div>
        </div>

        {/* ── 2. Primary Navigation Tabs: Payment History vs Student Financial History ── */}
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
            onClick={() => setMainTab("payment_history")}
            style={{
              padding: "0.55rem 1.15rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: mainTab === "payment_history" ? "var(--color-primary)" : "transparent",
              color: mainTab === "payment_history" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.45rem",
              transition: "all 0.15s ease",
            }}
          >
            <Receipt size={15} />
            <span>{tl("Payment History")}</span>
          </button>

          <button
            type="button"
            onClick={() => setMainTab("financial_history")}
            style={{
              padding: "0.55rem 1.15rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: mainTab === "financial_history" ? "var(--color-primary)" : "transparent",
              color: mainTab === "financial_history" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.45rem",
              transition: "all 0.15s ease",
            }}
          >
            <History size={15} />
            <span>{tl("Student Financial History")}</span>
          </button>
        </div>

        {/* ── Tab Content ── */}
        {mainTab === "financial_history" ? (
          <StudentFinancialHistoryTab />
        ) : (
          <>
            {/* ── Payment History 3-Sub-Tab Structure ── */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <button
                type="button"
                onClick={() => handleTabChange("overall")}
                style={{
                  padding: "0.45rem 0.95rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: activeTab === "overall" ? "var(--color-primary-subtle, #E0F2FE)" : "transparent",
                  color: activeTab === "overall" ? "var(--color-primary)" : "var(--color-text-secondary)",
                  fontWeight: 600,
                  fontSize: "0.825rem",
                  border: "1px solid",
                  borderColor: activeTab === "overall" ? "var(--color-primary)" : "var(--color-border)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  transition: "all 0.15s ease",
                }}
              >
                <Building size={14} />
                <span>{tl("Overall History")}</span>
              </button>

              <button
                type="button"
                onClick={() => handleTabChange("class_wise")}
                style={{
                  padding: "0.45rem 0.95rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: activeTab === "class_wise" ? "var(--color-primary-subtle, #E0F2FE)" : "transparent",
                  color: activeTab === "class_wise" ? "var(--color-primary)" : "var(--color-text-secondary)",
                  fontWeight: 600,
                  fontSize: "0.825rem",
                  border: "1px solid",
                  borderColor: activeTab === "class_wise" ? "var(--color-primary)" : "var(--color-border)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  transition: "all 0.15s ease",
                }}
              >
                <GraduationCap size={14} />
                <span>{tl("Class-Wise")}</span>
              </button>

              <button
                type="button"
                onClick={() => handleTabChange("individual")}
                style={{
                  padding: "0.45rem 0.95rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: activeTab === "individual" ? "var(--color-primary-subtle, #E0F2FE)" : "transparent",
                  color: activeTab === "individual" ? "var(--color-primary)" : "var(--color-text-secondary)",
                  fontWeight: 600,
                  fontSize: "0.825rem",
                  border: "1px solid",
                  borderColor: activeTab === "individual" ? "var(--color-primary)" : "var(--color-border)",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  transition: "all 0.15s ease",
                }}
              >
                <User size={14} />
                <span>{tl("Individual Student Log")}</span>
              </button>
            </div>

            {/* ── Filters & Scope Selector Card ── */}
            <Card>

          <CardBody>
            <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
              
              {/* Top Row: Scope Selection (Class or Student Search) */}
              {activeTab === "class_wise" && (
                <div style={{ display: "flex", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
                  <div style={{ minWidth: "240px" }}>
                    <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.35rem" }}>
                      {tl("Select Class / Grade")} </label>
                    <Select
                      value={selectedClass}
                      onChange={(e) => {
                        setSelectedClass(e.target.value);
                        setPage(1);
                      }}
                      options={[
                        { value: "All", label: tl("All Classes") },
                        ...classesList.map((c) => ({ value: c.name, label: c.name })),
                      ]}
                    />
                  </div>
                </div>
              )}

              {activeTab === "individual" && (
                <div ref={studentSearchContainerRef} style={{ position: "relative", maxWidth: "480px" }}>
                  <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.35rem" }}>
                    {tl("Search & Select Student")} </label>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <div style={{ flex: 1 }}>
                      <Input
                        placeholder={tl("Search student by name, admission ID, father name...")}
                        value={studentSearchTerm}
                        onChange={(e) => {
                          setStudentSearchTerm(e.target.value);
                          if (selectedStudent) setSelectedStudent(null);
                        }}
                        leftIcon={<Search size={16} />}
                      />
                    </div>
                    {selectedStudent && (
                      <Button variant="outline" size="md" onClick={handleClearStudent} icon={<X size={14} />}>
                        {tl("Clear")} </Button>
                    )}
                  </div>

                  {/* Dropdown search results */}
                  {showStudentDropdown && studentSearchResults.length > 0 && (
                    <div
                      style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        right: 0,
                        zIndex: 50,
                        backgroundColor: "#FFFFFF",
                        border: "1px solid var(--color-border)",
                        borderRadius: "var(--radius-md)",
                        marginTop: "4px",
                        boxShadow: "var(--shadow-lg)",
                        maxHeight: "260px",
                        overflowY: "auto",
                      }}
                    >
                      {studentSearchResults.map((st) => (
                        <div
                          key={st.id}
                          onClick={() => handleSelectStudent(st)}
                          style={{
                            padding: "0.75rem 1rem",
                            cursor: "pointer",
                            borderBottom: "1px solid #F1F5F9",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#F8FAFC")}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                        >
                          <div>
                            <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)" }}>
                              {st.first_name} {st.last_name || ""}
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                              {tl("Father:")} {st.father_name}  {tl("• Class:")} {st.class_name}
                            </div>
                          </div>
                          <Badge variant="neutral">{st.student_id}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Bottom Row: Date Filter Buttons & Custom Range */}
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "1rem",
                  borderTop: activeTab !== "overall" ? "1px solid #F1F5F9" : "none",
                  paddingTop: activeTab !== "overall" ? "0.75rem" : "0",
                }}
              >
                {/* Date Filter Buttons */}
                <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginRight: "0.4rem" }}>
                    {tl("Payment Date:")} </span>

                  {[
                    { id: "today", label: tl("Today") },
                    { id: "this_month", label: tl("This Month") },
                    { id: "this_year", label: tl("This Year") },
                    { id: "custom", label: tl("Custom Range") },
                    { id: "all", label: tl("All Time") },
                  ].map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setDatePreset(preset.id as DateFilterPreset);
                        setPage(1);
                      }}
                      style={{
                        padding: "0.35rem 0.75rem",
                        borderRadius: "var(--radius-sm)",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                        backgroundColor: datePreset === preset.id ? "#111827" : "#F1F5F9",
                        color: datePreset === preset.id ? "#FFFFFF" : "var(--color-text-secondary)",
                        border: "1px solid",
                        borderColor: datePreset === preset.id ? "#111827" : "transparent",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      {tl(preset.label)}
                    </button>
                  ))}
                </div>

                {/* Custom Date Pickers */}
                {datePreset === "custom" && (
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.25rem", fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>
                      <span>{tl("From:")}</span>
                      <input
                        type="date"
                        value={customFrom}
                        onChange={(e) => {
                          setCustomFrom(e.target.value);
                          setPage(1);
                        }}
                        style={{
                          padding: "0.35rem 0.55rem",
                          borderRadius: "var(--radius-sm)",
                          border: "1px solid var(--color-border)",
                          fontSize: "0.8rem",
                          color: "var(--color-text)",
                        }}
                      />
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "0.25rem", fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>
                      <span>{tl("To:")}</span>
                      <input
                        type="date"
                        value={customTo}
                        onChange={(e) => {
                          setCustomTo(e.target.value);
                          setPage(1);
                        }}
                        style={{
                          padding: "0.35rem 0.55rem",
                          borderRadius: "var(--radius-sm)",
                          border: "1px solid var(--color-border)",
                          fontSize: "0.8rem",
                          color: "var(--color-text)",
                        }}
                      />
                    </div>
                  </div>
                )}

              </div>

            </div>
          </CardBody>
        </Card>

        {/* ── 4. Simple Summary Bar ── */}
        <div
          style={{
            backgroundColor: "#F8FAFC",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "1rem 1.5rem",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1.5rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "1.5rem" }}>
            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 700 }}>
                {activeTab === "individual" ? tl("Payments") : tl("Total Payments")}
              </div>
              <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginTop: "2px" }}>
                {totalPayments}
              </div>
            </div>

            <div style={{ width: "1px", height: "30px", backgroundColor: "var(--color-border)" }} />

            <div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 700 }}>
                {activeTab === "individual" ? tl("Total Paid") : tl("Total Collected")}
              </div>
              <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "#059669", marginTop: "2px" }}>{tl("Rs.")}{' '}{totalCollected.toLocaleString()}
              </div>
            </div>
          </div>

          {activeTab === "individual" && selectedStudent && (
            <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>{tl("Viewing records for")}{' '}<strong>{selectedStudent.first_name} {selectedStudent.last_name || ""}</strong> ({selectedStudent.student_id})
            </div>
          )}
        </div>

        {/* ── 5. Payment Records Table ── */}
        {activeTab === "individual" && !selectedStudent ? (
          <Card>
            <CardBody>
              <div style={{ padding: "3.5rem 1.5rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
                <User size={36} color="#94A3B8" style={{ margin: "0 auto 0.75rem auto" }} />
                <div style={{ fontSize: "0.95rem", fontWeight: 600, color: "var(--color-text)" }}>
                  {tl("No Student Selected")} </div>
                <div style={{ fontSize: "0.8125rem", marginTop: "0.25rem" }}>
                  {tl("Please search and select a student above to view their individualized payment history.")} </div>
              </div>
            </CardBody>
          </Card>
        ) : (
          <PaymentHistoryTable
            payments={payments}
            total={totalPayments}
            page={page}
            totalPages={totalPages}
            filters={{
              search: searchQuery,
              page,
              page_size: pageSize,
            }}
            onFilterChange={(f) => {
              if (f.search !== undefined) setSearchQuery(f.search);
              if (f.page !== undefined) setPage(f.page);
            }}
            onViewDetails={(p) => {
              setSelectedPayment(p);
              setIsDetailModalOpen(true);
            }}
            onInitiateReversal={(p) => {
              setPaymentToReverse(p);
              setIsReversalModalOpen(true);
            }}
            onPrintReceipt={(p) => {
              setReceiptPaymentId(p.id);
              setIsReceiptModalOpen(true);
            }}
            isLoading={isLoading}
            hideSearchFilter={activeTab === "individual"}
            emptyTitle={activeTab === "individual" && selectedStudent ? tl("No payments found for this period.") : undefined}
            emptyDescription={activeTab === "individual" && selectedStudent ? tl("This student has no recorded payments for the selected time range. Switch time tabs above to view other periods.") : undefined}
          />
        )}
      </>
    )}

        {/* Payment Detail Modal */}

        <PaymentDetailModal
          payment={selectedPayment}
          isOpen={isDetailModalOpen}
          onClose={() => {
            setIsDetailModalOpen(false);
            setSelectedPayment(null);
          }}
          onPrintReceipt={(p) => {
            setReceiptPaymentId(p.id);
            setIsReceiptModalOpen(true);
          }}
        />

        {/* Payment Reversal Modal */}
        <PaymentReversalModal
          payment={paymentToReverse}
          isOpen={isReversalModalOpen}
          onClose={() => {
            setIsReversalModalOpen(false);
            setPaymentToReverse(null);
          }}
          onConfirm={handleConfirmReversal}
          isLoading={isReversing}
        />

        {/* Printable Receipt Modal */}
        <ReceiptModal
          paymentId={receiptPaymentId}
          isOpen={isReceiptModalOpen}
          onClose={() => {
            setIsReceiptModalOpen(false);
            setReceiptPaymentId(null);
          }}
        />

      </div>
    </AppShell>
  );
}

