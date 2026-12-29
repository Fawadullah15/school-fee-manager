"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { LoadingState } from "@/components/ui/LoadingState";
import { useToast } from "@/components/ui/Toast";
import { ReceiptModal } from "@/components/receipts/ReceiptModal";
import { BulkReceiptPrintModal } from "@/components/receipts/BulkReceiptPrintModal";
import {
  getPayments,
  updatePayment,
  getAvailableClasses,
  getStudents,
  getBulkPaymentReceipts,
} from "@/lib/api";
import {
  Payment,
  PaymentMethod,
  BulkPaymentReceiptsResponse,
  BulkReceiptsRequest,
} from "@/types/payment";
import { formatCurrency, formatDate } from "@/lib/formatters";
import {
  Receipt,
  Search,
  Printer,
  Calendar,
  Layers,
  Filter,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  FileSpreadsheet,
  CheckSquare,
  Square,
  Users,
  Eye,
  Edit,
  Save,
  X,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export const PaymentReceiptsSection: React.FC = () => {
  const { tl , tlf } = useLanguage();
  const { success: toastSuccess, error: toastError } = useToast();



  // Date & Period Filter State
  const [datePreset, setDatePreset] = useState<string>("this_month");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  // Academic Class, Section & Payment Method Filters
  const [selectedClass, setSelectedClass] = useState<string>("All");
  const [selectedSection, setSelectedSection] = useState<string>("All");
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<string>("All");
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [availableSections, setAvailableSections] = useState<string[]>([]);

  // Search & Pagination
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);

  // Payments List Data
  const [payments, setPayments] = useState<Payment[]>([]);
  const [totalPayments, setTotalPayments] = useState<number>(0);
  const [totalCollected, setTotalCollected] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Checkbox Selection for Bulk Print
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<number[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);

  // Single Receipt Modal
  const [singleReceiptPaymentId, setSingleReceiptPaymentId] = useState<number | null>(null);
  const [isSingleReceiptOpen, setIsSingleReceiptOpen] = useState<boolean>(false);

  // Bulk Receipt Modal
  const [bulkData, setBulkData] = useState<BulkPaymentReceiptsResponse | null>(null);
  const [bulkRequestPayload, setBulkRequestPayload] = useState<BulkReceiptsRequest | null>(null);
  const [isBulkReceiptOpen, setIsBulkReceiptOpen] = useState<boolean>(false);
  const [bulkModalTitle, setBulkModalTitle] = useState<string>("Bulk Payment Receipts");
  const [isPreparingBulk, setIsPreparingBulk] = useState<boolean>(false);
  const [bulkErrorNotice, setBulkErrorNotice] = useState<string | null>(null);

  // Payment Edit Modal State
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [editMethod, setEditMethod] = useState<PaymentMethod>("Cash");
  const [editReference, setEditReference] = useState<string>("");
  const [editNotes, setEditNotes] = useState<string>("");
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const [editModalError, setEditModalError] = useState<string | null>(null);


  // Initial Load of Classes & Sections
  useEffect(() => {
    getAvailableClasses()
      .then((cls) => setAvailableClasses(cls))
      .catch(() => {});

    getStudents({ page: 1, page_size: 500, status: "Active" })
      .then((res) => {
        const secSet = new Set<string>();
        res.items.forEach((s) => {
          if (s.section && s.section.trim()) secSet.add(s.section.trim());
        });
        setAvailableSections(Array.from(secSet).sort());
      })
      .catch(() => {});
  }, []);

  // Compute actual dateFrom/dateTo based on preset
  const resolveDates = useCallback(() => {
    const today = new Date();
    const todayStr = today.toISOString().split("T")[0];

    if (datePreset === "today") {
      return { dFrom: todayStr, dTo: todayStr };
    } else if (datePreset === "this_week") {
      const day = today.getDay();
      const diff = today.getDate() - day + (day === 0 ? -6 : 1);
      const startOfWeek = new Date(today.setDate(diff));
      const endOfWeek = new Date(startOfWeek);
      endOfWeek.setDate(startOfWeek.getDate() + 6);
      return {
        dFrom: startOfWeek.toISOString().split("T")[0],
        dTo: endOfWeek.toISOString().split("T")[0],
      };
    } else if (datePreset === "this_month") {
      const year = today.getFullYear();
      const month = today.getMonth();
      const startOfMonth = new Date(year, month, 1);
      const endOfMonth = new Date(year, month + 1, 0);
      return {
        dFrom: startOfMonth.toISOString().split("T")[0],
        dTo: endOfMonth.toISOString().split("T")[0],
      };
    } else if (datePreset === "custom") {
      return { dFrom: dateFrom || undefined, dTo: dateTo || undefined };
    }
    return { dFrom: undefined, dTo: undefined };
  }, [datePreset, dateFrom, dateTo]);

  // Fetch Payments List
  const fetchPayments = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const { dFrom, dTo } = resolveDates();

      const res = await getPayments({
        class_name: selectedClass !== "All" ? selectedClass : undefined,
        payment_method: selectedPaymentMethod !== "All" ? selectedPaymentMethod : undefined,
        search: searchQuery.trim() || undefined,
        date_from: dFrom,
        date_to: dTo,
        is_reversed: false,
        page: currentPage,
        page_size: pageSize,
      });

      setPayments(res.items);
      setTotalPayments(res.total);
      setTotalCollected(res.total_collected || 0);
    } catch (err: any) {
      console.error(tl("Failed to load payments:"), err);
      setError(err?.message || tl("Failed to load payment transactions."));
    } finally {
      setIsLoading(false);
    }
  }, [selectedClass, selectedSection, selectedPaymentMethod, searchQuery, resolveDates, currentPage, pageSize]);

  useEffect(() => {
    fetchPayments();
  }, [fetchPayments]);

  // Payment Edit Handlers
  const handleOpenEditPayment = (payment: Payment) => {
    setEditingPayment(payment);
    const m = payment.payment_method;
    const validMethods: PaymentMethod[] = ["Cash", "Bank", "Easypaisa", "Other"];
    const matched = validMethods.find((vm) => vm.toLowerCase() === (m || "").toLowerCase());
    setEditMethod(matched || "Cash");
    setEditReference(payment.reference_number || "");
    setEditNotes(payment.notes || "");
    setEditModalError(null);
  };

  const handleCloseEditPayment = () => {
    setEditingPayment(null);
    setEditModalError(null);
  };

  const handleSaveEditPayment = async () => {
    if (!editingPayment) return;
    try {
      setIsSavingEdit(true);
      setEditModalError(null);

      const updated = await updatePayment(editingPayment.id, {
        payment_method: editMethod,
        reference_number: editReference.trim() || undefined,
        notes: editNotes.trim() || undefined,
      });

      toastSuccess(tl("Payment Updated"), tlf("Payment {0} updated to {1}.", updated.receipt_number, updated.payment_method));
      handleCloseEditPayment();
      fetchPayments();
    } catch (err: any) {
      console.error(tl("Failed to update payment:"), err);
      setEditModalError(err?.message || tl("Failed to update payment."));
      toastError(tl("Update Failed"), err?.message || tl("Could not update payment transaction."));
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Selection Handlers
  const handleToggleSelectAll = () => {
    if (selectedPaymentIds.length === payments.length) {
      setSelectedPaymentIds([]);
      setSelectedStudentIds([]);
    } else {
      setSelectedPaymentIds(payments.map((p) => p.id));
      setSelectedStudentIds(Array.from(new Set(payments.map((p) => p.student_id))));
    }
  };

  const handleToggleSelectRow = (payment: Payment) => {
    setSelectedPaymentIds((prev) => {
      const exists = prev.includes(payment.id);
      if (exists) {
        return prev.filter((id) => id !== payment.id);
      } else {
        return [...prev, payment.id];
      }
    });

    setSelectedStudentIds((prev) => {
      if (prev.includes(payment.student_id)) {
        return prev;
      }
      return [...prev, payment.student_id];
    });
  };


  const handleClearSelection = () => {
    setSelectedPaymentIds([]);
    setSelectedStudentIds([]);
  };

  // Open Single Receipt
  const handleOpenSingleReceipt = (paymentId: number) => {
    setSingleReceiptPaymentId(paymentId);
    setIsSingleReceiptOpen(true);
  };

  // 1. Bulk Action: Print Selected Receipts
  const handlePrintSelected = async () => {
    if (selectedPaymentIds.length === 0) return;
    try {
      setIsPreparingBulk(true);
      setBulkErrorNotice(null);

      const payload: BulkReceiptsRequest = {
        payment_ids: selectedPaymentIds,
        sort_by: "date_desc",
      };

      const res = await getBulkPaymentReceipts(payload);
      if (res.total_receipts === 0) {
        setBulkErrorNotice(tl("None of the selected students have a recorded payment in this period."));
        return;
      }

      setBulkData(res);
      setBulkRequestPayload(payload);
      setBulkModalTitle(tlf("Selected Payment Receipts ({0})", res.total_receipts));
      setIsBulkReceiptOpen(true);
    } catch (err: any) {
      console.error(tl("Failed to prepare selected receipts:"), err);
      setBulkErrorNotice(err?.message || tl("Failed to prepare receipts."));
    } finally {
      setIsPreparingBulk(false);
    }
  };

  // 2. Bulk Action: Print Class Receipts
  const handlePrintClassReceipts = async () => {
    try {
      setIsPreparingBulk(true);
      setBulkErrorNotice(null);
      const { dFrom, dTo } = resolveDates();

      const payload: BulkReceiptsRequest = {
        class_name: selectedClass !== "All" ? selectedClass : undefined,
        section: selectedSection !== "All" ? selectedSection : undefined,
        date_from: dFrom,
        date_to: dTo,
        sort_by: "class",
      };

      const res = await getBulkPaymentReceipts(payload);
      if (res.total_receipts === 0) {
        setBulkErrorNotice(tlf("No payments found for {0} during the selected date period.", selectedClass !== "All" ? selectedClass : "any class"));
        return;
      }

      setBulkData(res);
      setBulkRequestPayload(payload);
      setBulkModalTitle(
        tlf("Class Receipts - {0} {1} ({2})", selectedClass !== "All" ? selectedClass : "All Classes", selectedSection !== "All" ? tlf("(Sec {0})", selectedSection) : "", res.total_receipts)
      );
      setIsBulkReceiptOpen(true);
    } catch (err: any) {
      console.error(tl("Failed to prepare class receipts:"), err);
      setBulkErrorNotice(err?.message || tl("Failed to prepare class receipts."));
    } finally {
      setIsPreparingBulk(false);
    }
  };

  // 3. Bulk Action: Print All Paid Receipts (Whole School)
  const handlePrintAllPaidReceipts = async () => {
    try {
      setIsPreparingBulk(true);
      setBulkErrorNotice(null);
      const { dFrom, dTo } = resolveDates();

      const payload: BulkReceiptsRequest = {
        date_from: dFrom,
        date_to: dTo,
        sort_by: "class",
      };

      const res = await getBulkPaymentReceipts(payload);
      if (res.total_receipts === 0) {
        setBulkErrorNotice(tl("No payment transactions found across the school for the selected date period."));
        return;
      }

      setBulkData(res);
      setBulkRequestPayload(payload);
      setBulkModalTitle(tlf("All School Paid Receipts ({0})", res.total_receipts));
      setIsBulkReceiptOpen(true);
    } catch (err: any) {
      console.error(tl("Failed to prepare whole-school receipts:"), err);
      setBulkErrorNotice(err?.message || tl("Failed to prepare receipts."));
    } finally {
      setIsPreparingBulk(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      
      {/* ── Filters & Bulk Actions Card ── */}
      <Card>
        <CardHeader
          title={
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Receipt size={18} color="var(--color-primary)" />
              <span style={{ fontSize: "1.05rem", fontWeight: 700 }}>
                {tl("Payment Receipts & Bulk Printing")} </span>
            </div>
          }
          subtitle={tl("Generate, preview, bulk print, and download official payment receipts for individual students, classes, or the entire school.")}
          action={
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <Button
                variant="secondary"
                size="md"
                icon={<Printer size={15} />}
                onClick={handlePrintClassReceipts}
                disabled={isPreparingBulk}
              >
                {tl("Print Class Receipts")} </Button>

              <Button
                variant="primary"
                size="md"
                icon={<Printer size={15} />}
                onClick={handlePrintAllPaidReceipts}
                disabled={isPreparingBulk}
              >
                {tl("Print All Paid Receipts")} </Button>
            </div>
          }
        />

        <CardBody>
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            
            {/* Filter Controls Row */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                gap: "0.875rem",
                alignItems: "end",
              }}
            >
              {/* Date Preset */}
              <Select
                label={tl("Date Period")}
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value)}
                options={[
                  { value: "today", label: tl("Today") },
                  { value: "this_week", label: tl("This Week") },
                  { value: "this_month", label: tl("This Month") },
                  { value: "all", label: tl("All Time") },
                  { value: "custom", label: tl("Custom Date Range") },
                ]}
              />

              {/* Custom Date Range if selected */}
              {datePreset === "custom" && (
                <>
                  <Input
                    label={tl("From Date")}
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                  />
                  <Input
                    label={tl("To Date")}
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                  />
                </>
              )}

              {/* Class Filter */}
              <Select
                label={tl("Class")}
                value={selectedClass}
                onChange={(e) => {
                  setSelectedClass(e.target.value);
                  setCurrentPage(1);
                }}
                options={[
                  { value: "All", label: tl("All Classes") },
                  ...availableClasses.map((c) => ({ value: c, label: c })),
                ]}
              />

              {/* Section Filter */}
              <Select
                label={tl("Section")}
                value={selectedSection}
                onChange={(e) => {
                  setSelectedSection(e.target.value);
                  setCurrentPage(1);
                }}
                options={[
                  { value: "All", label: tl("All Sections") },
                  ...availableSections.map((s) => ({ value: s, label: tlf("Section {0}", s) })),
                ]}
              />

              {/* Payment Method Filter */}
              <Select
                label={tl("Payment Method")}
                value={selectedPaymentMethod}
                onChange={(e) => {
                  setSelectedPaymentMethod(e.target.value);
                  setCurrentPage(1);
                }}
                options={[
                  { value: "All", label: tl("All Methods") },
                  { value: "Cash", label: tl("Cash") },
                  { value: "Bank", label: tl("Bank") },
                  { value: "Easypaisa", label: tl("Easypaisa") },
                  { value: "Other", label: tl("Other") },
                ]}
              />

              {/* Search Box */}
              <div style={{ position: "relative" }}>
                <Input
                  label={tl("Search Student / Receipt #")}
                  placeholder={tl("e.g. Ali, STU-001, PAY-...")}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>
            </div>


            {/* Selection Bar when rows are selected */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                backgroundColor: "#F8FAFC",
                padding: "0.6rem 1rem",
                borderRadius: "6px",
                border: "1px solid var(--color-border)",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                <button
                  type="button"
                  onClick={handleToggleSelectAll}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.35rem",
                    fontSize: "0.825rem",
                    fontWeight: 600,
                    color: "var(--color-primary)",
                  }}
                >
                  {selectedPaymentIds.length > 0 && selectedPaymentIds.length === payments.length ? (
                    <CheckSquare size={16} />
                  ) : (
                    <Square size={16} />
                  )}
                  <span>{selectedPaymentIds.length === payments.length ? tl("Deselect All") : tl("Select All On Page")}</span>
                </button>

                {selectedPaymentIds.length > 0 && (
                  <>
                    <span style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)" }}>•</span>
                    <Badge variant="info">
                      {selectedPaymentIds.length}  {tl("Selected")} </Badge>
                    <button
                      type="button"
                      onClick={handleClearSelection}
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        fontSize: "0.775rem",
                        color: "var(--color-text-secondary)",
                        textDecoration: "underline",
                      }}
                    >
                      {tl("Clear Selection")} </button>
                  </>
                )}
              </div>

              {selectedPaymentIds.length > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Printer size={14} />}
                  onClick={handlePrintSelected}
                  disabled={isPreparingBulk}
                >{tl("Print Selected Receipts (")}{selectedPaymentIds.length})
                </Button>
              )}
            </div>

            {bulkErrorNotice && (
              <div
                style={{
                  padding: "0.75rem 1rem",
                  borderRadius: "6px",
                  backgroundColor: "#FEF2F2",
                  border: "1px solid #FECACA",
                  color: "#DC2626",
                  fontSize: "0.825rem",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{bulkErrorNotice}</span>
              </div>
            )}

          </div>
        </CardBody>
      </Card>

      {/* ── Payments & Receipts Table Card ── */}
      <Card>
        <CardHeader
          title={
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
              <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>{tl("Payment Transactions (")}{totalPayments})
              </span>
              <div style={{ fontSize: "0.85rem", color: "#15803D", fontWeight: 700 }}>
                {tl("Total Collected:")} {formatCurrency(totalCollected)}
              </div>
            </div>
          }
        />

        <CardBody style={{ padding: 0 }}>
          {isLoading ? (
            <LoadingState message={tl("Loading payment transactions and receipts...")} />
          ) : error ? (
            <div style={{ padding: "2rem", textAlign: "center", color: "#DC2626", fontSize: "0.85rem" }}>
              <AlertCircle size={22} style={{ margin: "0 auto 0.5rem auto" }} />
              {tl(String(error ?? ""))}
            </div>
          ) : payments.length === 0 ? (
            <div style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
              {tl("No payment transactions found matching the selected filters.")} </div>
          ) : (
            <Table>
              <Thead>
                <Tr>
                  <Th style={{ width: "40px", textAlign: "center" }}>
                    <input
                      type="checkbox"
                      checked={selectedPaymentIds.length > 0 && selectedPaymentIds.length === payments.length}
                      onChange={handleToggleSelectAll}
                      style={{ cursor: "pointer" }}
                    />
                  </Th>
                  <Th>{tl("Receipt #")}</Th>
                  <Th>{tl("Student Name")}</Th>
                  <Th>{tl("Class & Section")}</Th>
                  <Th>{tl("Payment Date")}</Th>
                  <Th style={{ textAlign: "right" }}>{tl("Amount Paid")}</Th>
                  <Th style={{ textAlign: "center" }}>{tl("Mode")}</Th>
                  <Th style={{ textAlign: "right" }}>{tl("Actions")}</Th>
                </Tr>
              </Thead>
              <Tbody>
                {payments.map((p) => {
                  const isChecked = selectedPaymentIds.includes(p.id);
                  return (
                    <Tr key={p.id} style={{ backgroundColor: isChecked ? "#EFF6FF" : "transparent" }}>
                      <Td style={{ textAlign: "center" }}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleSelectRow(p)}
                          style={{ cursor: "pointer" }}
                        />
                      </Td>
                      <Td>
                        <span style={{ fontWeight: 700, color: "var(--color-primary)" }}>
                          {p.receipt_number}
                        </span>
                      </Td>
                      <Td>
                        <div style={{ fontWeight: 600, color: "var(--color-text)" }}>
                          {p.student_name}
                        </div>
                        <div style={{ fontSize: "0.725rem", color: "var(--color-text-secondary)" }}>
                          {p.student_id_code} {p.father_name ? `• ${p.father_name}` : ""}
                        </div>
                      </Td>
                      <Td>
                        {p.class_name}
                      </Td>
                      <Td>
                        {formatDate(p.payment_date)}
                      </Td>
                      <Td style={{ textAlign: "right", fontWeight: 700, color: "#16A34A" }}>
                        {p.formatted_amount}
                      </Td>
                      <Td style={{ textAlign: "center" }}>
                        <Badge variant="info">{p.payment_method || tl("Cash")}</Badge>
                      </Td>
                      <Td style={{ textAlign: "right" }}>
                        <div style={{ display: "flex", gap: "0.4rem", justifyContent: "flex-end" }}>
                          <Button
                            variant="outline"
                            size="sm"
                            icon={<Edit size={13} />}
                            onClick={() => handleOpenEditPayment(p)}
                          >
                            {tl("Edit")} </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            icon={<Printer size={13} />}
                            onClick={() => handleOpenSingleReceipt(p.id)}
                          >
                            {tl("Print Receipt")} </Button>
                        </div>
                      </Td>
                    </Tr>
                  );
                })}
              </Tbody>
            </Table>
          )}
        </CardBody>
      </Card>

      {/* ── Edit Payment Modal ── */}
      {editingPayment && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 1100,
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
              maxWidth: "480px",
              width: "100%",
              padding: "1.5rem",
              display: "flex",
              flexDirection: "column",
              gap: "1.25rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text)" }}>
                  {tl("Edit Payment Transaction")} </div>
                <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {tl("Receipt #:")} <strong>{editingPayment.receipt_number}</strong>  {tl("• Student:")} <strong>{editingPayment.student_name}</strong>
                </div>
              </div>
              <button
                onClick={handleCloseEditPayment}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--color-text-secondary)",
                  padding: "4px",
                }}
              >
                <X size={18} />
              </button>
            </div>

            {editModalError && (
              <div
                style={{
                  padding: "0.75rem 1rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-error-light)",
                  border: "1px solid var(--color-error-border)",
                  color: "var(--color-error)",
                  fontSize: "0.825rem",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{editModalError}</span>
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div style={{ backgroundColor: "#F8FAFC", padding: "0.75rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)", fontSize: "0.825rem", display: "flex", justifyContent: "space-between" }}>
                <span>{tl("Amount Paid:")}</span>
                <strong style={{ color: "#16A34A" }}>{editingPayment.formatted_amount}</strong>
              </div>

              {/* Payment Method Selector */}
              <Select
                label={tl("Payment Method")}
                value={editMethod}
                onChange={(e) => setEditMethod(e.target.value as PaymentMethod)}
                options={[
                  { value: "Cash", label: tl("Cash") },
                  { value: "Bank", label: tl("Bank") },
                  { value: "Easypaisa", label: tl("Easypaisa") },
                  { value: "Other", label: tl("Other") },
                ]}
                required
              />

              {/* Reference Number */}
              <Input
                label={tl("Reference / Transaction / Slip #")}
                placeholder={tl("e.g. Bank slip or transaction ID")}
                value={editReference}
                onChange={(e) => setEditReference(e.target.value)}
              />

              {/* Notes */}
              <Input
                label={tl("Cashier Remarks / Notes")}
                placeholder={tl("e.g. Updated payment details")}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", paddingTop: "0.75rem", borderTop: "1px solid var(--color-border)" }}>
              <Button variant="secondary" onClick={handleCloseEditPayment} disabled={isSavingEdit}>
                {tl("Cancel")} </Button>
              <Button
                variant="primary"
                icon={<Save size={14} />}
                onClick={handleSaveEditPayment}
                isLoading={isSavingEdit}
                disabled={isSavingEdit}
              >
                {isSavingEdit ? tl("Saving...") : tl("Save Changes")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Single Receipt Modal ── */}
      <ReceiptModal
        paymentId={singleReceiptPaymentId}
        isOpen={isSingleReceiptOpen}
        onClose={() => {
          setIsSingleReceiptOpen(false);
          setSingleReceiptPaymentId(null);
        }}
      />

      {/* ── Bulk Receipt Modal ── */}
      <BulkReceiptPrintModal
        isOpen={isBulkReceiptOpen}
        onClose={() => {
          setIsBulkReceiptOpen(false);
          setBulkData(null);
          setBulkRequestPayload(null);
        }}
        bulkData={bulkData}
        requestPayload={bulkRequestPayload}
        title={bulkModalTitle}
      />

    </div>
  );
};

