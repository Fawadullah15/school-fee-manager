"use client";

import React, { useState, useEffect, useRef } from "react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import { getStudents, getStudentOutstandingFees } from "@/lib/api";
import { Student } from "@/types/student";
import {
  StudentOutstandingSummary,
  StudentOutstandingFee,
  PaymentCreate,
  PaymentMethod,
} from "@/types/payment";
import {
  Search,
  User,
  CreditCard,
  CheckCircle2,
  Calendar,
  AlertCircle,
  Clock,
  Sparkles,
  Layers,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface RapidPaymentFormProps {
  onSubmit: (data: PaymentCreate) => Promise<void>;
  isLoading?: boolean;
}

export const RapidPaymentForm: React.FC<RapidPaymentFormProps> = ({
  onSubmit,
  isLoading = false,
}) => {
  const { tl , tlf } = useLanguage();
  // Search State
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [searchResults, setSearchResults] = useState<Student[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [showDropdown, setShowDropdown] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Selected Student & Outstanding State
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [outstandingData, setOutstandingData] = useState<StudentOutstandingSummary | null>(null);
  const [isLoadingOutstanding, setIsLoadingOutstanding] = useState<boolean>(false);
  const [selectedVoucherId, setSelectedVoucherId] = useState<number | null>(null);

  // Form Fields
  const todayIso = new Date().toISOString().split("T")[0];
  const [amount, setAmount] = useState<string>("");
  const [paymentDate, setPaymentDate] = useState<string>(todayIso);
  const [referenceNumber, setReferenceNumber] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);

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
        const res = await getStudents({ search: searchTerm.trim(), page_size: 5 });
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

  // Load outstanding fees when student selected
  const handleSelectStudent = async (student: Student) => {
    setSelectedStudent(student);
    setSearchTerm(`${student.first_name} ${student.last_name} (${student.student_id})`);
    setShowDropdown(false);
    setFormError(null);
    setSelectedVoucherId(null);

    try {
      setIsLoadingOutstanding(true);
      const summary = await getStudentOutstandingFees(student.id);
      setOutstandingData(summary);
      // Default amount to total outstanding if any
      if (summary.total_outstanding > 0) {
        setAmount(String(summary.total_outstanding));
      } else {
        setAmount("");
      }
    } catch (err: any) {
      console.error(tl("Failed to load outstanding fees:"), err);
      setFormError(err?.message || tl("Failed to load student outstanding fees."));
    } finally {
      setIsLoadingOutstanding(false);
    }
  };

  // Select a specific voucher
  const handleSelectVoucher = (voucher: StudentOutstandingFee) => {
    setSelectedVoucherId(voucher.monthly_fee_id);
    setAmount(String(voucher.outstanding_amount));
  };

  const handleClearSelectedVoucher = () => {
    setSelectedVoucherId(null);
    if (outstandingData) {
      setAmount(String(outstandingData.total_outstanding));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudent) {
      setFormError(tl("Please search and select a student first."));
      return;
    }

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      setFormError(tl("Please enter a valid payment amount greater than zero."));
      return;
    }

    if (outstandingData && numAmount > outstandingData.total_outstanding + 0.01) {
      setFormError(tlf("Payment amount cannot exceed the total outstanding balance ({0}).", outstandingData.formatted_total_outstanding));
      return;
    }

    setFormError(null);

    const payload: PaymentCreate = {
      student_id: selectedStudent.id,
      amount: numAmount,
      payment_method: "Cash",
      payment_date: paymentDate,
      reference_number: referenceNumber.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    if (selectedVoucherId) {
      payload.allocations = [
        {
          monthly_fee_id: selectedVoucherId,
          amount: numAmount,
        },
      ];
    }

    await onSubmit(payload);
  };

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <CreditCard size={18} color="var(--color-primary)" />
            <span style={{ fontSize: "1.05rem", fontWeight: 700 }}>
              {tl("Record Fee Payment")} </span>
          </div>
        }
        subtitle={tl("Search student, verify outstanding vouchers, and record payment transaction instantly.")}
      />

      <CardBody>
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          
          {/* 1. Student Search Auto-Suggest Box */}
          <div ref={searchContainerRef} style={{ position: "relative" }}>
            <Input
              label={tl("Search Student")}
              placeholder={tl("Type student name, admission ID (e.g. ST-1001), or phone...")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              leftIcon={<Search size={16} />}
              autoComplete="off"
              helperText={tl("Find active students across all classes")}
            />

            {/* Dropdown Suggestions */}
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
                  boxShadow: "var(--shadow-md)",
                  marginTop: "4px",
                  maxHeight: "220px",
                  overflowY: "auto",
                }}
              >
                {searchResults.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => handleSelectStudent(s)}
                    style={{
                      padding: "0.6rem 0.875rem",
                      cursor: "pointer",
                      borderBottom: "1px solid var(--color-border)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: "0.85rem",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--color-surface)")}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                  >
                    <div>
                      <strong style={{ color: "var(--color-text)" }}>
                        {s.first_name} {s.last_name}
                      </strong>
                      <span style={{ color: "var(--color-text-secondary)", fontSize: "0.75rem", marginLeft: "6px" }}>
                        ({s.student_id})
                      </span>
                      <div style={{ fontSize: "0.725rem", color: "var(--color-text-muted)" }}>
                        {tl("Father:")} {s.father_name}  {tl("• Phone:")} {s.guardian_phone}
                      </div>
                    </div>
                    <Badge variant="neutral">{s.class_name}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Selected Student Info & Outstanding Dues Summary */}
          {selectedStudent && (
            <div
              style={{
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                padding: "1rem 1.25rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.75rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                <div>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 600 }}>
                    {tl("Selected Student")} </span>
                  <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--color-text)" }}>
                    {selectedStudent.first_name} {selectedStudent.last_name}
                  </div>
                  <div style={{ fontSize: "0.775rem", color: "var(--color-text-secondary)" }}>
                    {tl("ID:")} <code>{selectedStudent.student_id}</code>  {tl("• Class:")} <strong>{selectedStudent.class_name}</strong>  {tl("• Father:")} {selectedStudent.father_name}
                  </div>
                </div>

                <div style={{ textAlign: "right" }}>
                  <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 600 }}>
                    {tl("Total Outstanding Dues")} </span>
                  <div style={{ fontSize: "1.35rem", fontWeight: 800, color: (outstandingData?.total_outstanding || 0) > 0 ? "var(--color-error)" : "var(--color-success)" }}>
                    {isLoadingOutstanding ? tl("Calculating...") : outstandingData?.formatted_total_outstanding || tl("Rs. 0")}
                  </div>
                </div>
              </div>

              {/* Outstanding Fee Vouchers Table */}
              {isLoadingOutstanding ? (
                <Skeleton height="80px" />
              ) : outstandingData && outstandingData.unpaid_vouchers.length === 0 ? (
                <div style={{ padding: "0.75rem 0", color: "var(--color-success)", fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <CheckCircle2 size={16} />
                  <span>{tl("All fees are fully paid! No outstanding dues for this student.")}</span>
                </div>
              ) : (
                <div style={{ marginTop: "0.5rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.4rem" }}>
                    <span style={{ fontSize: "0.775rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
                      {tl("Select Fee Voucher to Pay (or leave unselected to auto-allocate):")} </span>
                    {selectedVoucherId && (
                      <button
                        type="button"
                        onClick={handleClearSelectedVoucher}
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--color-primary)",
                          fontSize: "0.75rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {tl("Reset to Pay Full Total")} </button>
                    )}
                  </div>

                  <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", overflow: "hidden" }}>
                    <Table>
                      <Thead>
                        <Tr>
                          <Th>{tl("Billing Period")}</Th>
                          <Th style={{ textAlign: "right" }}>{tl("Total Due")}</Th>
                          <Th style={{ textAlign: "right" }}>{tl("Paid So Far")}</Th>
                          <Th style={{ textAlign: "right" }}>{tl("Outstanding")}</Th>
                          <Th style={{ textAlign: "center" }}>{tl("Action")}</Th>
                        </Tr>
                      </Thead>
                      <Tbody>
                        {outstandingData?.unpaid_vouchers.map((v) => {
                          const isSelected = selectedVoucherId === v.monthly_fee_id;
                          return (
                            <Tr
                              key={v.monthly_fee_id}
                              style={{
                                backgroundColor: isSelected ? "var(--color-secondary)" : undefined,
                              }}
                            >
                              <Td>
                                <strong style={{ color: "var(--color-text)", fontSize: "0.85rem" }}>
                                  {v.billing_period}
                                </strong>
                              </Td>
                              <Td style={{ textAlign: "right", fontSize: "0.825rem", color: "var(--color-text-secondary)" }}>
                                {v.formatted_total_due}
                              </Td>
                              <Td style={{ textAlign: "right", fontSize: "0.825rem", color: "var(--color-text-secondary)" }}>
                                {v.formatted_paid_amount}
                              </Td>
                              <Td style={{ textAlign: "right" }}>
                                <strong style={{ color: "var(--color-error)", fontSize: "0.875rem" }}>
                                  {v.formatted_outstanding}
                                </strong>
                              </Td>
                              <Td style={{ textAlign: "center" }}>
                                <button
                                  type="button"
                                  onClick={() => handleSelectVoucher(v)}
                                  style={{
                                    padding: "0.25rem 0.6rem",
                                    borderRadius: "var(--radius-xs)",
                                    border: "1px solid",
                                    borderColor: isSelected ? "var(--color-primary)" : "var(--color-border)",
                                    backgroundColor: isSelected ? "var(--color-primary)" : "#FFFFFF",
                                    color: isSelected ? "#FFFFFF" : "var(--color-text)",
                                    fontSize: "0.75rem",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  {isSelected ? tl("Selected") : tl("Select")}
                                </button>
                              </Td>
                            </Tr>
                          );
                        })}
                      </Tbody>
                    </Table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. Payment Details Inputs */}
          {selectedStudent && (outstandingData?.total_outstanding || 0) > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem" }}>
              
              {/* Payment Amount */}
              <Input
                label={tl("Payment Amount (PKR)")}
                type="number"
                step="any"
                min="1"
                placeholder={tl("e.g. 5000")}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                helperText={
                  selectedVoucherId
                    ? tl("Paying specific selected voucher")
                    : tl("Auto-allocates to oldest unpaid vouchers")
                }
              />

              {/* Payment Date */}
              <Input
                label={tl("Payment Date")}
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
              />

              {/* Reference Number */}
              <Input
                label={tl("Receipt Reference (Optional)")}
                placeholder={tl("e.g. Receipt book slip #")}
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                helperText={tl("Optional reference number for physical receipt tracking")}
              />
            </div>
          )}

          {/* Optional Remarks */}
          {selectedStudent && (outstandingData?.total_outstanding || 0) > 0 && (
            <Input
              label={tl("Payment Notes (Optional)")}
              placeholder={tl("e.g. Received from student's father in cash")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          )}

          {/* Form Error Banner */}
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

          {/* Submit Action */}
          {selectedStudent && (outstandingData?.total_outstanding || 0) > 0 && (
            <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "0.5rem", borderTop: "1px solid var(--color-border)" }}>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                icon={<CreditCard size={18} />}
                isLoading={isLoading}
                disabled={isLoading || !amount || parseFloat(amount) <= 0}
              >
                {isLoading ? tl("Recording Payment...") : tlf("Record Payment of Rs. {0}", parseFloat(amount || "0").toLocaleString())}
              </Button>
            </div>
          )}

        </form>
      </CardBody>
    </Card>
  );
};
