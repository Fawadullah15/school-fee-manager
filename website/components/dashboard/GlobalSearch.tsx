"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { LoadingState } from "@/components/ui/LoadingState";
import { StudentProfileModal } from "@/components/students/StudentProfileModal";
import { StudentFinancialHistoryModal } from "@/components/payments/StudentFinancialHistoryModal";
import { ReceiptModal } from "@/components/receipts/ReceiptModal";
import { PaymentDetailModal } from "@/components/payments/PaymentDetailModal";
import { searchGlobal, getStudentById, getPayments } from "@/lib/api";
import {
  GlobalSearchResponse,
  SearchStudentResult,
  SearchClassResult,
  SearchPaymentResult,
  SearchFeeResult,
  SearchExpenseResult,
  SearchParentResult,
} from "@/types/dashboard";
import { Student } from "@/types/student";
import { Payment } from "@/types/payment";
import {
  Search,
  X,
  Users,
  GraduationCap,
  CreditCard,
  Receipt,
  FileSpreadsheet,
  Layers,
  Sparkles,
  Printer,
  History,
  Phone,
  User,
  ArrowRight,
  ChevronDown,
  DollarSign,
  Calendar,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  MessageSquare,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface GlobalSearchProps {
  onSearchActiveChange?: (isActive: boolean) => void;
}

type SearchCategory = "all" | "students" | "classes" | "payments" | "fees" | "expenses" | "parents";

export const GlobalSearch: React.FC<GlobalSearchProps> = ({ onSearchActiveChange }) => {
  const { tl , tlf } = useLanguage();
  const router = useRouter();
  const [query, setQuery] = useState<string>("");
  const [activeCategory, setActiveCategory] = useState<SearchCategory>("all");
  const [results, setResults] = useState<GlobalSearchResponse | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Dropdown menus state for "More ▼" buttons per row
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);

  // Modal states for context actions
  const [profileStudent, setProfileStudent] = useState<Student | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);

  const [financialHistoryStudentId, setFinancialHistoryStudentId] = useState<number | null>(null);
  const [isFinancialHistoryModalOpen, setIsFinancialHistoryModalOpen] = useState<boolean>(false);

  const [receiptPaymentId, setReceiptPaymentId] = useState<number | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState<boolean>(false);

  const [detailPayment, setDetailPayment] = useState<Payment | null>(null);
  const [isPaymentDetailModalOpen, setIsPaymentDetailModalOpen] = useState<boolean>(false);

  // Close dropdown on click outside
  useEffect(() => {
    const handleOutsideClick = () => setOpenDropdownId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);

  // Debounced search
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      setHasSearched(false);
      setError(null);
      if (onSearchActiveChange) onSearchActiveChange(false);
      return;
    }

    if (onSearchActiveChange) onSearchActiveChange(true);

    const timer = setTimeout(async () => {
      try {
        setIsSearching(true);
        setError(null);
        const data = await searchGlobal(trimmed);
        setResults(data);
        setHasSearched(true);
      } catch (err: any) {
        console.error(tl("Global search failed:"), err);
        setError(tl("Unable to complete search. Please try again."));
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [query, onSearchActiveChange]);

  const handleClear = () => {
    setQuery("");
    setResults(null);
    setHasSearched(false);
    setError(null);
    if (onSearchActiveChange) onSearchActiveChange(false);
  };

  // ── Action Handlers ──

  const handleOpenStudentProfile = async (studentId: number) => {
    try {
      const student = await getStudentById(studentId);
      setProfileStudent(student);
      setIsProfileModalOpen(true);
    } catch (err) {
      console.error(tl("Failed to load student profile:"), err);
      router.push(`/students?studentId=${studentId}`);
    }
  };

  const handleOpenFinancialHistory = (studentId: number) => {
    setFinancialHistoryStudentId(studentId);
    setIsFinancialHistoryModalOpen(true);
  };

  const handleReceivePayment = (studentId: number) => {
    router.push(`/fee-submission?studentId=${studentId}`);
  };

  const handleOpenReceipt = (paymentId: number) => {
    setReceiptPaymentId(paymentId);
    setIsReceiptModalOpen(true);
  };

  const handleOpenPaymentDetail = async (paymentId: number) => {
    try {
      const res = await getPayments({ page: 1, page_size: 1 });
      // If we can find payment directly or construct fallback
      setReceiptPaymentId(paymentId);
      setIsReceiptModalOpen(true);
    } catch {
      setReceiptPaymentId(paymentId);
      setIsReceiptModalOpen(true);
    }
  };

  const toggleDropdown = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setOpenDropdownId((prev) => (prev === id ? null : id));
  };

  const totalResultsCount = results ? results.total_results : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* ── 1. Global Search Input Bar ── */}
      <Card>
        <CardBody>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <Search size={18} color="var(--color-primary)" />
                <span style={{ fontSize: "1rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {tl("Global Search")} </span>
              </div>
              {hasSearched && results && (
                <Badge variant={totalResultsCount > 0 ? "info" : "neutral"}>
                  {totalResultsCount} {totalResultsCount === 1 ? tl("match found") : tl("matches found")}
                </Badge>
              )}
            </div>

            <div style={{ position: "relative", width: "100%" }}>
              <div
                style={{
                  position: "absolute",
                  left: "14px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--color-text-secondary)",
                  display: "flex",
                  alignItems: "center",
                  pointerEvents: "none",
                }}
              >
                <Search size={17} />
              </div>

              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tl("Search student, receipt, payment, fee, class, expense...")}
                style={{
                  width: "100%",
                  padding: "0.75rem 2.5rem 0.75rem 2.6rem",
                  fontSize: "0.925rem",
                  color: "var(--color-text)",
                  backgroundColor: "#FFFFFF",
                  border: "1.5px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  outline: "none",
                  boxSizing: "border-box",
                  boxShadow: "var(--shadow-xs)",
                  transition: "border-color 0.15s ease",
                }}
                onFocus={(e) => (e.target.style.borderColor = "var(--color-primary)")}
                onBlur={(e) => (e.target.style.borderColor = "var(--color-border)")}
              />

              {query && (
                <button
                  type="button"
                  onClick={handleClear}
                  style={{
                    position: "absolute",
                    right: "12px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "var(--color-text-secondary)",
                    display: "flex",
                    alignItems: "center",
                    padding: "4px",
                  }}
                  title={tl("Clear search")}
                >
                  <X size={16} />
                </button>
              )}
            </div>
          </div>
        </CardBody>
      </Card>

      {/* ── 2. Search States & Grouped Results ── */}
      {isSearching ? (
        <Card>
          <CardBody>
            <div style={{ padding: "3rem 0" }}>
              <LoadingState message={tlf("Searching records for \"{0}\"...", query)} />
            </div>
          </CardBody>
        </Card>
      ) : error ? (
        <Card>
          <CardBody>
            <div
              style={{
                padding: "2.5rem 1rem",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.75rem",
                color: "var(--color-error)",
              }}
            >
              <AlertCircle size={28} />
              <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>{tl(String(error ?? ""))}</div>
              <Button variant="secondary" size="sm" onClick={handleClear}>
                {tl("Clear")} </Button>
            </div>
          </CardBody>
        </Card>
      ) : hasSearched && results && totalResultsCount === 0 ? (
        <Card>
          <CardBody>
            <div
              style={{
                padding: "3rem 1.5rem",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <div
                style={{
                  width: "48px",
                  height: "48px",
                  borderRadius: "50%",
                  backgroundColor: "var(--color-bg-subtle)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--color-text-secondary)",
                }}
              >
                <Search size={24} />
              </div>
              <div style={{ fontWeight: 700, fontSize: "1rem", color: "var(--color-text)" }}>
                {tl("No results found.")} </div>
              <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", maxWidth: "420px", margin: 0 }}>{tl("No records matched &quot;")}{query}{tl("&quot;. Try another student name, ID, receipt number, fee, class, or expense.")}</p>
              <Button variant="secondary" size="sm" onClick={handleClear}>
                {tl("Clear Search")} </Button>
            </div>
          </CardBody>
        </Card>
      ) : hasSearched && results && totalResultsCount > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          {/* Category Filter Pills */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              flexWrap: "wrap",
              borderBottom: "1px solid var(--color-border)",
              paddingBottom: "0.65rem",
            }}
          >
            <button
              type="button"
              onClick={() => setActiveCategory("all")}
              style={{
                padding: "0.4rem 0.85rem",
                borderRadius: "var(--radius-sm)",
                backgroundColor: activeCategory === "all" ? "var(--color-primary)" : "transparent",
                color: activeCategory === "all" ? "#FFFFFF" : "var(--color-text-secondary)",
                fontWeight: 600,
                fontSize: "0.8rem",
                border: "none",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "0.35rem",
              }}
            >
              <span>{tl("All Results (")}{totalResultsCount})</span>
            </button>

            {results.students.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveCategory("students")}
                style={{
                  padding: "0.4rem 0.85rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: activeCategory === "students" ? "var(--color-primary)" : "transparent",
                  color: activeCategory === "students" ? "#FFFFFF" : "var(--color-text-secondary)",
                  fontWeight: 600,
                  fontSize: "0.8rem",
                  border: "none",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                }}
              >
                <Users size={13} />
                <span>{tl("Students (")}{results.students.length})</span>
              </button>
            )}

            {results.parents.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveCategory("parents")}
                style={{
                  padding: "0.4rem 0.85rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: activeCategory === "parents" ? "var(--color-primary)" : "transparent",
                  color: activeCategory === "parents" ? "#FFFFFF" : "var(--color-text-secondary)",
                  fontWeight: 600,
                  fontSize: "0.8rem",
                  border: "none",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                }}
              >
                <User size={13} />
                <span>{tl("Parents (")}{results.parents.length})</span>
              </button>
            )}

            {results.payments.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveCategory("payments")}
                style={{
                  padding: "0.4rem 0.85rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: activeCategory === "payments" ? "var(--color-primary)" : "transparent",
                  color: activeCategory === "payments" ? "#FFFFFF" : "var(--color-text-secondary)",
                  fontWeight: 600,
                  fontSize: "0.8rem",
                  border: "none",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                }}
              >
                <Receipt size={13} />
                <span>{tl("Payments & Receipts (")}{results.payments.length})</span>
              </button>
            )}

            {results.fees.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveCategory("fees")}
                style={{
                  padding: "0.4rem 0.85rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: activeCategory === "fees" ? "var(--color-primary)" : "transparent",
                  color: activeCategory === "fees" ? "#FFFFFF" : "var(--color-text-secondary)",
                  fontWeight: 600,
                  fontSize: "0.8rem",
                  border: "none",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                }}
              >
                <FileSpreadsheet size={13} />
                <span>{tl("Fee Vouchers (")}{results.fees.length})</span>
              </button>
            )}

            {results.classes.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveCategory("classes")}
                style={{
                  padding: "0.4rem 0.85rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: activeCategory === "classes" ? "var(--color-primary)" : "transparent",
                  color: activeCategory === "classes" ? "#FFFFFF" : "var(--color-text-secondary)",
                  fontWeight: 600,
                  fontSize: "0.8rem",
                  border: "none",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                }}
              >
                <GraduationCap size={13} />
                <span>{tl("Classes (")}{results.classes.length})</span>
              </button>
            )}

            {results.expenses.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveCategory("expenses")}
                style={{
                  padding: "0.4rem 0.85rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: activeCategory === "expenses" ? "var(--color-primary)" : "transparent",
                  color: activeCategory === "expenses" ? "#FFFFFF" : "var(--color-text-secondary)",
                  fontWeight: 600,
                  fontSize: "0.8rem",
                  border: "none",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                }}
              >
                <CreditCard size={13} />
                <span>{tl("Expenses (")}{results.expenses.length})</span>
              </button>
            )}
          </div>

          {/* ── GROUP 1: STUDENTS ── */}
          {(activeCategory === "all" || activeCategory === "students") && results.students.length > 0 && (
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Users size={16} color="var(--color-primary)" />
                    <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>{tl("Students (")}{results.students.length})</span>
                  </div>
                }
              />
              <div style={{ width: "100%", overflowX: "auto" }}>
                <Table>
                  <Thead>
                    <Tr>
                      <Th style={{ width: "115px" }}>{tl("ID")}</Th>
                      <Th>{tl("Student Name")}</Th>
                      <Th>{tl("Class & Section")}</Th>
                      <Th>{tl("Father / Phone")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Current Balance")}</Th>
                      <Th style={{ textAlign: "center" }}>{tl("Status")}</Th>
                      <Th style={{ textAlign: "right", minWidth: "320px" }}>{tl("Actions")}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {results.students.map((st) => {
                      const isDropdownOpen = openDropdownId === `student-${st.id}`;

                      return (
                        <Tr key={st.id}>
                          <Td>
                            <code
                              style={{
                                fontSize: "0.8rem",
                                fontWeight: 700,
                                color: "var(--color-primary)",
                                backgroundColor: "var(--color-secondary)",
                                padding: "0.2rem 0.45rem",
                                borderRadius: "var(--radius-xs)",
                              }}
                            >
                              {st.student_id}
                            </code>
                          </Td>
                          <Td>
                            <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
                              <div
                                style={{
                                  width: "28px",
                                  height: "28px",
                                  borderRadius: "var(--radius-full)",
                                  backgroundColor: "var(--color-secondary)",
                                  color: "var(--color-primary)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: "0.725rem",
                                  fontWeight: 700,
                                  flexShrink: 0,
                                }}
                              >
                                {`${st.first_name?.[0] || ""}${st.last_name?.[0] || ""}`.toUpperCase()}
                              </div>
                              <div style={{ fontWeight: 600, color: "var(--color-text)", fontSize: "0.85rem" }}>
                                {st.full_name}
                              </div>
                            </div>
                          </Td>
                          <Td>
                            <span style={{ fontWeight: 600, color: "var(--color-text)", fontSize: "0.8rem" }}>
                              {st.class_name}
                            </span>
                            {st.section && st.section !== "—" && (
                              <span style={{ color: "var(--color-text-secondary)", fontSize: "0.75rem", marginLeft: "0.3rem" }}>
                                ({st.section})
                              </span>
                            )}
                          </Td>
                          <Td style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>
                            <div>{st.father_name || "—"}</div>
                            {st.guardian_phone && (
                              <div style={{ fontSize: "0.725rem", color: "var(--color-text-muted)" }}>{st.guardian_phone}</div>
                            )}
                          </Td>
                          <Td style={{ textAlign: "right" }}>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: "0.85rem",
                                color: st.current_balance > 0 ? "var(--color-error)" : "var(--color-success)",
                              }}
                            >
                              {st.formatted_current_balance}
                            </div>
                            <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
                              {st.fee_status}
                            </div>
                          </Td>
                          <Td style={{ textAlign: "center" }}>
                            <Badge variant={st.status === "Active" ? "success" : "neutral"}>
                              {st.status}
                            </Badge>
                          </Td>
                          <Td style={{ textAlign: "right" }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", position: "relative" }}>
                              {/* 1. Open Student Profile */}
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handleOpenStudentProfile(st.id)}
                                style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                              >
                                {tl("Profile")} </Button>

                              {/* 2. Financial History */}
                              <Button
                                variant="secondary"
                                size="sm"
                                icon={<History size={12} />}
                                onClick={() => handleOpenFinancialHistory(st.id)}
                                style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                              >
                                {tl("History")} </Button>

                              {/* 3. Receive Payment */}
                              <Button
                                variant="primary"
                                size="sm"
                                icon={<CreditCard size={12} />}
                                onClick={() => handleReceivePayment(st.id)}
                                style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem", fontWeight: 600 }}
                              >
                                {tl("Pay Fee")} </Button>

                              {/* 4. More Actions Dropdown */}
                              <div style={{ position: "relative" }}>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => toggleDropdown(e, `student-${st.id}`)}
                                  style={{ padding: "0.3rem 0.45rem", fontSize: "0.75rem" }}
                                  title={tl("More actions")}
                                >
                                  <ChevronDown size={12} />
                                </Button>

                                {isDropdownOpen && (
                                  <div
                                    style={{
                                      position: "absolute",
                                      right: 0,
                                      top: "100%",
                                      marginTop: "4px",
                                      backgroundColor: "#FFFFFF",
                                      border: "1px solid var(--color-border)",
                                      borderRadius: "var(--radius-sm)",
                                      boxShadow: "var(--shadow-md)",
                                      minWidth: "170px",
                                      zIndex: 100,
                                      padding: "0.35rem 0",
                                      textAlign: "left",
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenDropdownId(null);
                                        router.push(`/fee-generation?class=${encodeURIComponent(st.class_name)}&tab=vouchers`);
                                      }}
                                      style={{
                                        width: "100%",
                                        padding: "0.45rem 0.85rem",
                                        fontSize: "0.775rem",
                                        color: "var(--color-text)",
                                        backgroundColor: "transparent",
                                        border: "none",
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "0.5rem",
                                        textAlign: "left",
                                      }}
                                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#F8FAFC")}
                                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                                    >
                                      <Printer size={13} color="var(--color-primary)" />
                                      <span>{tl("Print Class Voucher")}</span>
                                    </button>

                                    {st.last_payment_id && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenDropdownId(null);
                                          handleOpenReceipt(st.last_payment_id!);
                                        }}
                                        style={{
                                          width: "100%",
                                          padding: "0.45rem 0.85rem",
                                          fontSize: "0.775rem",
                                          color: "var(--color-text)",
                                          backgroundColor: "transparent",
                                          border: "none",
                                          cursor: "pointer",
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "0.5rem",
                                          textAlign: "left",
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#F8FAFC")}
                                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                                      >
                                        <Receipt size={13} color="#059669" />
                                        <span>{tl("Print Latest Receipt")}</span>
                                      </button>
                                    )}

                                    {st.guardian_phone && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenDropdownId(null);
                                          router.push(`/whatsapp?phone=${encodeURIComponent(st.guardian_phone || "")}`);
                                        }}
                                        style={{
                                          width: "100%",
                                          padding: "0.45rem 0.85rem",
                                          fontSize: "0.775rem",
                                          color: "var(--color-text)",
                                          backgroundColor: "transparent",
                                          border: "none",
                                          cursor: "pointer",
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "0.5rem",
                                          textAlign: "left",
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#F8FAFC")}
                                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                                      >
                                        <MessageSquare size={13} color="#25D366" />
                                        <span>{tl("Send WhatsApp")}</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </Td>
                        </Tr>
                      );
                    })}
                  </Tbody>
                </Table>
              </div>
            </Card>
          )}

          {/* ── GROUP 2: PARENTS ── */}
          {(activeCategory === "all" || activeCategory === "parents") && results.parents.length > 0 && (
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <User size={16} color="var(--color-primary)" />
                    <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>{tl("Parents & Guardians (")}{results.parents.length})</span>
                  </div>
                }
              />
              <div style={{ width: "100%", overflowX: "auto" }}>
                <Table>
                  <Thead>
                    <Tr>
                      <Th>{tl("Father / Guardian Name")}</Th>
                      <Th>{tl("Phone Number")}</Th>
                      <Th>{tl("Enrolled Children")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Actions")}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {results.parents.map((pr, idx) => (
                      <Tr key={idx}>
                        <Td>
                          <strong style={{ color: "var(--color-text)", fontSize: "0.85rem" }}>{pr.father_name}</strong>
                        </Td>
                        <Td style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>
                          {pr.guardian_phone || "—"}
                        </Td>
                        <Td>
                          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                            {pr.children.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => handleOpenStudentProfile(c.id)}
                                style={{
                                  padding: "0.2rem 0.5rem",
                                  borderRadius: "var(--radius-xs)",
                                  backgroundColor: "#F1F5F9",
                                  border: "1px solid var(--color-border)",
                                  fontSize: "0.75rem",
                                  fontWeight: 600,
                                  color: "var(--color-text)",
                                  cursor: "pointer",
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "0.3rem",
                                }}
                                title={tl("Click to view child profile")}
                              >
                                <span>{c.full_name}</span>
                                <span style={{ color: "var(--color-primary)", fontWeight: 700 }}>({c.class_name})</span>
                              </button>
                            ))}
                          </div>
                        </Td>
                        <Td style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "0.35rem" }}>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => router.push(`/students?search=${encodeURIComponent(pr.father_name)}`)}
                              style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                            >
                              {tl("View Students")} </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => router.push("/siblings")}
                              style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                            >
                              {tl("Siblings")} </Button>
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </div>
            </Card>
          )}

          {/* ── GROUP 3: PAYMENTS & RECEIPTS ── */}
          {(activeCategory === "all" || activeCategory === "payments") && results.payments.length > 0 && (
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Receipt size={16} color="#059669" />
                    <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>{tl("Payments & Receipts (")}{results.payments.length})
                    </span>
                  </div>
                }
              />
              <div style={{ width: "100%", overflowX: "auto" }}>
                <Table>
                  <Thead>
                    <Tr>
                      <Th style={{ width: "180px" }}>{tl("Receipt #")}</Th>
                      <Th>{tl("Student Name")}</Th>
                      <Th>{tl("Class")}</Th>
                      <Th>{tl("Payment Date")}</Th>
                      <Th style={{ textAlign: "center" }}>{tl("Method")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Amount")}</Th>
                      <Th style={{ textAlign: "right", minWidth: "260px" }}>{tl("Actions")}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {results.payments.map((p) => (
                      <Tr key={p.id}>
                        <Td>
                          <code
                            style={{
                              fontSize: "0.8rem",
                              fontWeight: 700,
                              color: "var(--color-primary)",
                              fontFamily: "monospace",
                            }}
                          >
                            {p.receipt_number}
                          </code>
                        </Td>
                        <Td>
                          <strong style={{ color: "var(--color-text)", fontSize: "0.85rem" }}>{p.student_name}</strong>
                          <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginLeft: "0.35rem" }}>
                            ({p.student_id_code})
                          </span>
                        </Td>
                        <Td style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>{p.class_name}</Td>
                        <Td style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>
                          {p.formatted_payment_date}
                        </Td>
                        <Td style={{ textAlign: "center" }}>
                          <Badge
                            variant={
                              p.payment_method === "Cash"
                                ? "success"
                                : p.payment_method === "Bank"
                                ? "info"
                                : p.payment_method === "Easypaisa"
                                ? "warning"
                                : "neutral"
                            }
                          >
                            {p.payment_method}
                          </Badge>
                        </Td>
                        <Td style={{ textAlign: "right", fontWeight: 700, color: "#059669", fontSize: "0.875rem" }}>
                          {p.formatted_amount}
                        </Td>
                        <Td style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "0.35rem" }}>
                            <Button
                              variant="primary"
                              size="sm"
                              icon={<Printer size={12} />}
                              onClick={() => handleOpenReceipt(p.id)}
                              style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem", fontWeight: 600 }}
                            >
                              {tl("Receipt")} </Button>

                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleOpenFinancialHistory(p.student_id)}
                              style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                            >
                              {tl("History")} </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenStudentProfile(p.student_id)}
                              style={{ padding: "0.3rem 0.5rem", fontSize: "0.75rem" }}
                            >
                              {tl("Student")} </Button>
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </div>
            </Card>
          )}

          {/* ── GROUP 4: FEE VOUCHERS ── */}
          {(activeCategory === "all" || activeCategory === "fees") && results.fees.length > 0 && (
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <FileSpreadsheet size={16} color="var(--color-primary)" />
                    <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>{tl("Fee Vouchers (")}{results.fees.length})
                    </span>
                  </div>
                }
              />
              <div style={{ width: "100%", overflowX: "auto" }}>
                <Table>
                  <Thead>
                    <Tr>
                      <Th>{tl("Billing Period")}</Th>
                      <Th>{tl("Student Name")}</Th>
                      <Th>{tl("Class")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Total Due")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Paid Amount")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Remaining")}</Th>
                      <Th style={{ textAlign: "center" }}>{tl("Status")}</Th>
                      <Th style={{ textAlign: "right", minWidth: "260px" }}>{tl("Actions")}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {results.fees.map((f) => (
                      <Tr key={f.id}>
                        <Td>
                          <strong style={{ color: "var(--color-text)", fontSize: "0.85rem" }}>{f.billing_period}</strong>
                        </Td>
                        <Td>
                          <span style={{ fontWeight: 600, color: "var(--color-text)", fontSize: "0.85rem" }}>
                            {f.student_name}
                          </span>
                          <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginLeft: "0.35rem" }}>
                            ({f.student_id_code})
                          </span>
                        </Td>
                        <Td style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>{f.class_name}</Td>
                        <Td style={{ textAlign: "right", fontWeight: 700, fontSize: "0.825rem" }}>
                          {f.formatted_total_due}
                        </Td>
                        <Td style={{ textAlign: "right", color: "#059669", fontWeight: 600, fontSize: "0.825rem" }}>
                          {f.formatted_paid_amount}
                        </Td>
                        <Td
                          style={{
                            textAlign: "right",
                            fontWeight: 700,
                            color: f.remaining_balance > 0 ? "var(--color-error)" : "#059669",
                            fontSize: "0.825rem",
                          }}
                        >
                          {f.formatted_remaining_balance}
                        </Td>
                        <Td style={{ textAlign: "center" }}>
                          <Badge
                            variant={
                              f.status === "Paid"
                                ? "success"
                                : f.status === "Partially Paid"
                                ? "warning"
                                : "error"
                            }
                          >
                            {f.status}
                          </Badge>
                        </Td>
                        <Td style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "0.35rem" }}>
                            {f.remaining_balance > 0 && (
                              <Button
                                variant="primary"
                                size="sm"
                                icon={<CreditCard size={12} />}
                                onClick={() => handleReceivePayment(f.student_id)}
                                style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem", fontWeight: 600 }}
                              >
                                {tl("Receive")} </Button>
                            )}

                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleOpenFinancialHistory(f.student_id)}
                              style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                            >
                              {tl("History")} </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => router.push(`/fee-generation?class=${encodeURIComponent(f.class_name)}&tab=vouchers`)}
                              style={{ padding: "0.3rem 0.5rem", fontSize: "0.75rem" }}
                              title={tl("Print class voucher")}
                            >
                              <Printer size={12} />
                            </Button>
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </div>
            </Card>
          )}

          {/* ── GROUP 5: CLASSES ── */}
          {(activeCategory === "all" || activeCategory === "classes") && results.classes.length > 0 && (
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <GraduationCap size={16} color="var(--color-primary)" />
                    <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>{tl("Classes (")}{results.classes.length})</span>
                  </div>
                }
              />
              <div style={{ width: "100%", overflowX: "auto" }}>
                <Table>
                  <Thead>
                    <Tr>
                      <Th>{tl("Class Name")}</Th>
                      <Th>{tl("Sections")}</Th>
                      <Th style={{ textAlign: "center" }}>{tl("Enrolled Students")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Total Billed")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Total Collected")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Outstanding Dues")}</Th>
                      <Th style={{ textAlign: "right", minWidth: "300px" }}>{tl("Actions")}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {results.classes.map((c, idx) => (
                      <Tr key={idx}>
                        <Td>
                          <strong style={{ color: "var(--color-text)", fontSize: "0.9rem" }}>{c.name}</strong>
                        </Td>
                        <Td style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>
                          {c.sections.length > 0 ? c.sections.join(", ") : "—"}
                        </Td>
                        <Td style={{ textAlign: "center" }}>
                          <span style={{ fontWeight: 700, color: "var(--color-primary)" }}>{c.active_student_count}</span>
                          <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginLeft: "0.25rem" }}>{tl("active (")}{c.student_count}{' '}{tl("total)")}</span>
                        </Td>
                        <Td style={{ textAlign: "right", fontWeight: 600, fontSize: "0.825rem" }}>{c.formatted_total_billed}</Td>
                        <Td style={{ textAlign: "right", fontWeight: 600, color: "#059669", fontSize: "0.825rem" }}>
                          {c.formatted_total_collected}
                        </Td>
                        <Td
                          style={{
                            textAlign: "right",
                            fontWeight: 700,
                            color: c.total_outstanding > 0 ? "var(--color-error)" : "#059669",
                            fontSize: "0.825rem",
                          }}
                        >
                          {c.formatted_total_outstanding}
                        </Td>
                        <Td style={{ textAlign: "right" }}>
                          <div style={{ display: "inline-flex", gap: "0.35rem" }}>
                            {/* 1. View Students in Class */}
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => router.push(`/students?class_name=${encodeURIComponent(c.name)}`)}
                              style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                            >
                              {tl("Students")} </Button>

                            {/* 2. Generate Fees */}
                            <Button
                              variant="primary"
                              size="sm"
                              icon={<Sparkles size={12} />}
                              onClick={() => router.push(`/fee-generation?class=${encodeURIComponent(c.name)}`)}
                              style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem", fontWeight: 600 }}
                            >
                              {tl("Generate")} </Button>

                            {/* 3. Print Vouchers */}
                            <Button
                              variant="outline"
                              size="sm"
                              icon={<Printer size={12} />}
                              onClick={() => router.push(`/fee-generation?class=${encodeURIComponent(c.name)}&tab=vouchers`)}
                              style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                            >
                              {tl("Vouchers")} </Button>
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </div>
            </Card>
          )}

          {/* ── GROUP 6: EXPENSES ── */}
          {(activeCategory === "all" || activeCategory === "expenses") && results.expenses.length > 0 && (
            <Card>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <CreditCard size={16} color="var(--color-primary)" />
                    <span style={{ fontWeight: 700, fontSize: "0.95rem" }}>{tl("Expenses (")}{results.expenses.length})</span>
                  </div>
                }
              />
              <div style={{ width: "100%", overflowX: "auto" }}>
                <Table>
                  <Thead>
                    <Tr>
                      <Th>{tl("Expense Title")}</Th>
                      <Th>{tl("Category")}</Th>
                      <Th>{tl("Date")}</Th>
                      <Th>{tl("Method")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Amount")}</Th>
                      <Th>{tl("Vendor / Notes")}</Th>
                      <Th style={{ textAlign: "right" }}>{tl("Actions")}</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {results.expenses.map((e) => (
                      <Tr key={e.id}>
                        <Td>
                          <strong style={{ color: "var(--color-text)", fontSize: "0.85rem" }}>{e.title}</strong>
                        </Td>
                        <Td>
                          <Badge variant="neutral">{e.category_name}</Badge>
                        </Td>
                        <Td style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>{e.formatted_date}</Td>
                        <Td style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>{tl(String(e.payment_method ?? ""))}</Td>
                        <Td style={{ textAlign: "right", fontWeight: 700, color: "var(--color-text)", fontSize: "0.85rem" }}>
                          {e.formatted_amount}
                        </Td>
                        <Td style={{ fontSize: "0.775rem", color: "var(--color-text-muted)" }}>
                          {e.vendor ? tlf("Vendor: {0}", e.vendor) : ""} {e.description ? `(${e.description})` : (e.vendor ? "" : "—")}
                        </Td>
                        <Td style={{ textAlign: "right" }}>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => router.push("/expenses")}
                            style={{ padding: "0.3rem 0.6rem", fontSize: "0.75rem" }}
                          >
                            {tl("View Expenses")} </Button>
                        </Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </div>
            </Card>
          )}
        </div>
      ) : null}

      {/* ── Context Modals ── */}
      <StudentProfileModal
        student={profileStudent}
        isOpen={isProfileModalOpen}
        onClose={() => {
          setIsProfileModalOpen(false);
          setProfileStudent(null);
        }}
        onEdit={() => {}}
        onArchive={() => {}}
      />

      <StudentFinancialHistoryModal
        studentId={financialHistoryStudentId}
        isOpen={isFinancialHistoryModalOpen}
        onClose={() => {
          setIsFinancialHistoryModalOpen(false);
          setFinancialHistoryStudentId(null);
        }}
      />

      <ReceiptModal
        paymentId={receiptPaymentId}
        isOpen={isReceiptModalOpen}
        onClose={() => {
          setIsReceiptModalOpen(false);
          setReceiptPaymentId(null);
        }}
      />

      <PaymentDetailModal
        payment={detailPayment}
        isOpen={isPaymentDetailModalOpen}
        onClose={() => {
          setIsPaymentDetailModalOpen(false);
          setDetailPayment(null);
        }}
        onPrintReceipt={(p) => {
          setReceiptPaymentId(p.id);
          setIsReceiptModalOpen(true);
        }}
      />
    </div>
  );
};
