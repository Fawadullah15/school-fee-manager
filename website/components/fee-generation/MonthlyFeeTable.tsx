"use client";

import React, { useState } from "react";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { BulkPrintVoucherModal } from "@/components/fee-generation/BulkPrintVoucherModal";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import { waiveVoucherPenalty, generateCustomVoucherPDF } from "@/lib/api";
import { printPDFDocument } from "@/lib/pdf-service";
import { MonthlyFee, MonthlyFeeFilterParams } from "@/types/monthly_fee";
import { Eye, Search, Receipt, ChevronLeft, ChevronRight, ShieldCheck, ShieldAlert, Printer, FileDown } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface MonthlyFeeTableProps {
  fees: MonthlyFee[];
  total: number;
  page: number;
  totalPages: number;
  filters: MonthlyFeeFilterParams;
  onFilterChange: (filters: MonthlyFeeFilterParams) => void;
  onViewVoucher: (fee: MonthlyFee) => void;
  onRefresh?: () => void;
  availableClasses: string[];
  isLoading?: boolean;
}

export const MonthlyFeeTable: React.FC<MonthlyFeeTableProps> = ({
  fees,
  total,
  page,
  totalPages,
  filters,
  onFilterChange,
  onViewVoucher,
  onRefresh,
  availableClasses,
  isLoading = false,
}) => {
  const { tl , tlf } = useLanguage();
  const { isViewer } = useAuth();
  const { success, error: toastError, info } = useToast();

  const [waivingFee, setWaivingFee] = useState<MonthlyFee | null>(null);
  const [isWaiving, setIsWaiving] = useState<boolean>(false);
  const [isBulkPrintModalOpen, setIsBulkPrintModalOpen] = useState<boolean>(false);
  const [isPrintingBatch, setIsPrintingBatch] = useState<boolean>(false);
  const [printingStudentId, setPrintingStudentId] = useState<number | null>(null);

  const handlePrintBatch = async () => {
    try {
      setIsPrintingBatch(true);
      const studentIds = fees.map((f) => f.student_id);
      if (studentIds.length === 0) {
        info(tl("No Vouchers"), tl("There are no vouchers in the current view to print."));
        return;
      }

      const res = await generateCustomVoucherPDF({
        student_ids: studentIds,
        class_name: filters.class_name && filters.class_name !== "All" ? filters.class_name : undefined,
        billing_month: filters.billing_month ? tlf("Month {0}", filters.billing_month) : undefined,
      });

      if (res?.file_id) {
        await printPDFDocument(res.file_id);
        success(tl("Native Print Ready"), tlf("Opened system printer dialog for {0} vouchers ({1} pages).", res.total_vouchers, res.pages_count));
      }
    } catch (err: any) {
      console.error(tl("Batch voucher printing failed:"), err);
      const msg = err?.message?.includes("template")
        ? tl("Please configure and save your voucher design in Settings → Voucher Customization before generating vouchers.")
        : (err?.message || tl("Could not generate customized fee voucher PDF."));
      toastError(tl("Print Error"), msg);
    } finally {
      setIsPrintingBatch(false);
    }
  };

  const handlePrintSingle = async (fee: MonthlyFee) => {
    try {
      setPrintingStudentId(fee.student_id);
      const res = await generateCustomVoucherPDF({
        student_id: fee.student_id,
        billing_month: fee.billing_period,
      });

      if (res?.file_id) {
        await printPDFDocument(res.file_id);
        success(tl("Native Print Ready"), tlf("Opened system printer dialog for {0}.", fee.student_name));
      }
    } catch (err: any) {
      console.error("Single voucher printing failed:", err);
      const msg = err?.message?.includes("template")
        ? tl("Please configure and save your voucher design in Settings → Voucher Customization before generating vouchers.")
        : (err?.message || tl("Could not generate customized fee voucher PDF."));
      toastError(tl("Print Error"), msg);
    } finally {
      setPrintingStudentId(null);
    }
  };

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case "Paid":
        return "success";
      case "Partially Paid":
        return "warning";
      case "Unpaid":
        return "error";
      default:
        return "neutral";
    }
  };

  const handleConfirmWaive = async () => {
    if (!waivingFee) return;

    try {
      setIsWaiving(true);
      const res = await waiveVoucherPenalty(waivingFee.id, {
        reason: "Administrative waiver from fee management dashboard",
      });
      success(tl("Penalty Waived"), res.message || tl("Late fee waived successfully."));
      setWaivingFee(null);
      if (onRefresh) {
        onRefresh();
      }
    } catch (err: any) {
      console.error("Penalty waiver failed:", err);
      toastError(tl("Waiver Failed"), err?.message || tl("Could not waive penalty on this voucher."));
    } finally {
      setIsWaiving(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      
      {/* Search & Filter Bar */}
      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-md)",
          padding: "1rem 1.25rem",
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
            placeholder={tl("Search by student name, roll number, or phone...")}
            value={filters.search || ""}
            onChange={(e) => onFilterChange({ ...filters, search: e.target.value, page: 1 })}
            leftIcon={<Search size={16} />}
            style={{ width: "100%" }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          {/* Class Filter */}
          <div style={{ width: "140px" }}>
            <Select
              value={filters.class_name || tl("All")}
              onChange={(e) => onFilterChange({ ...filters, class_name: e.target.value, page: 1 })}
              options={[
                { value: "All", label: tl("All Classes") },
                ...availableClasses.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>

          {/* Status Filter */}
          <div style={{ width: "130px" }}>
            <Select
              value={filters.status || tl("All")}
              onChange={(e) => onFilterChange({ ...filters, status: e.target.value, page: 1 })}
              options={[
                { value: "All", label: tl("All Status") },
                { value: "Unpaid", label: tl("Unpaid") },
                { value: "Partially Paid", label: tl("Partially Paid") },
                { value: "Paid", label: tl("Paid") },
              ]}
            />
          </div>

          {/* Bulk Print Vouchers Action */}
          <Button
            variant="primary"
            size="sm"
            icon={<Printer size={14} />}
            onClick={() => setIsBulkPrintModalOpen(true)}
            title={tl("Open Bulk Voucher Printing dialog with filtering and multi-page layout controls")}
          >
            {tl("Bulk Print Vouchers")} </Button>
        </div>
      </div>

      {/* Table Content */}
      {isLoading ? (
        <div style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <Skeleton height="36px" />
          <Skeleton height="40px" />
          <Skeleton height="40px" />
          <Skeleton height="40px" />
        </div>
      ) : fees.length === 0 ? (
        <div style={{ padding: "3rem 1rem" }}>
          <EmptyState
            icon={<Receipt size={28} />}
            title={tl("No monthly fee vouchers found")}
            description={tl("Use the generator above to generate monthly fee vouchers for the selected period.")}
          />
        </div>
      ) : (
        <div style={{ width: "100%", overflowX: "auto" }}>
          <Table>
            <Thead>
              <Tr>
                <Th>{tl("Student")}</Th>
                <Th>{tl("Class")}</Th>
                <Th>{tl("Billing Period")}</Th>
                <Th>{tl("Current Month")}</Th>
                <Th>{tl("Prior Arrears")}</Th>
                <Th>{tl("Late Fee / Penalty")}</Th>
                <Th>{tl("Total Due")}</Th>
                <Th>{tl("Status")}</Th>
                <Th style={{ textAlign: "right" }}>{tl("Actions")}</Th>
              </Tr>
            </Thead>
            <Tbody>
              {fees.map((fee) => (
                <Tr key={fee.id}>
                  
                  {/* Student */}
                  <Td>
                    <strong style={{ color: "var(--color-text)", fontSize: "0.875rem" }}>
                      {fee.student_name}
                    </strong>
                    <div style={{ fontSize: "0.725rem", color: "var(--color-text-secondary)" }}>
                      <code>{fee.student_id_code}</code>
                    </div>
                  </Td>

                  {/* Class */}
                  <Td style={{ color: "var(--color-text)", fontSize: "0.8125rem" }}>
                    {fee.class_name}
                  </Td>

                  {/* Period */}
                  <Td style={{ fontSize: "0.8125rem", color: "var(--color-text)", fontWeight: 500 }}>
                    {fee.billing_period}
                  </Td>

                  {/* Current */}
                  <Td style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
                    {fee.formatted_current_amount}
                  </Td>

                  {/* Arrears */}
                  <Td style={{ fontSize: "0.8125rem", color: fee.previous_arrears > 0 ? "var(--color-error)" : "var(--color-text-muted)", fontWeight: fee.previous_arrears > 0 ? 600 : 400 }}>
                    {fee.formatted_previous_arrears}
                  </Td>

                  {/* Late Fee / Penalty */}
                  <Td>
                    {fee.is_penalty_waived ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                        <span style={{ fontSize: "0.75rem", color: "var(--color-success)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: "3px" }}>
                          <ShieldCheck size={13} />{tl("Waived (")}{fee.formatted_waived_late_fee})
                        </span>
                      </div>
                    ) : fee.late_fee > 0 ? (
                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        <strong style={{ fontSize: "0.8125rem", color: "#DC2626" }}>
                          +{fee.formatted_late_fee}
                        </strong>
                        {!isViewer && fee.status !== "Paid" && (
                          <button
                            type="button"
                            onClick={() => setWaivingFee(fee)}
                            title={tl("Waive Late Penalty")}
                            style={{
                              padding: "0.15rem 0.4rem",
                              borderRadius: "var(--radius-xs)",
                              border: "1px solid #FECACA",
                              backgroundColor: "#FEF2F2",
                              color: "#DC2626",
                              fontSize: "0.65rem",
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            {tl("Waive")} </button>
                        )}
                      </div>
                    ) : (
                      <span style={{ fontSize: "0.8125rem", color: "var(--color-text-muted)" }}>{tl("Rs. 0")}</span>
                    )}
                  </Td>

                  {/* Total Due */}
                  <Td>
                    <strong style={{ fontSize: "0.9rem", color: "var(--color-primary)" }}>
                      {fee.formatted_total_due}
                    </strong>
                  </Td>

                  {/* Status */}
                  <Td>
                    <Badge variant={getStatusBadgeVariant(fee.status)}>
                      {fee.status}
                    </Badge>
                  </Td>

                  {/* Action */}
                  <Td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                      <button
                        onClick={() => onViewVoucher(fee)}
                        title={tl("View Fee Voucher Breakdown")}
                        style={{
                          padding: "0.35rem 0.65rem",
                          borderRadius: "var(--radius-xs)",
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-border)",
                          color: "var(--color-text-secondary)",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.3rem",
                          fontSize: "0.775rem",
                          fontWeight: 600,
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.color = "var(--color-primary)")}
                        onMouseLeave={(e) => (e.currentTarget.style.color = "var(--color-text-secondary)")}
                      >
                        <Eye size={13} />
                        <span>{tl("Breakdown")}</span>
                      </button>

                      <button
                        onClick={() => handlePrintSingle(fee)}
                        disabled={printingStudentId === fee.student_id}
                        title={tl("Print Customized Fee Voucher PDF")}
                        style={{
                          padding: "0.35rem 0.65rem",
                          borderRadius: "var(--radius-xs)",
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-border)",
                          color: "var(--color-primary)",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.3rem",
                          fontSize: "0.775rem",
                          fontWeight: 600,
                          opacity: printingStudentId === fee.student_id ? 0.6 : 1,
                        }}
                      >
                        <Printer size={13} />
                        <span>{printingStudentId === fee.student_id ? "..." : tl("Print")}</span>
                      </button>
                    </div>
                  </Td>

                </Tr>
              ))}
            </Tbody>
          </Table>

          {/* Pagination Bar */}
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
                {tl("Showing Page")} {page}  {tl("of")} {totalPages} ({total}{' '}{tl("total vouchers)")}</span>

              <div style={{ display: "flex", gap: "0.5rem" }}>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<ChevronLeft size={14} />}
                  onClick={() => onFilterChange({ ...filters, page: page - 1 })}
                  disabled={page <= 1}
                >
                  {tl("Previous")} </Button>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<ChevronRight size={14} />}
                  onClick={() => onFilterChange({ ...filters, page: page + 1 })}
                  disabled={page >= totalPages}
                >
                  {tl("Next")} </Button>
              </div>
            </div>
          )}

        </div>
      )}

      {/* Waive Penalty Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={Boolean(waivingFee)}
        onClose={() => setWaivingFee(null)}
        onConfirm={handleConfirmWaive}
        title={tl("Waive Late Fee Penalty")}
        message={tlf("Are you sure you want to waive the penalty of {0} for {1} ({2})? The late penalty will be removed from this voucher without modifying the underlying tuition or payment history.", waivingFee?.formatted_late_fee, waivingFee?.student_name, waivingFee?.billing_period)}
        confirmLabel={tl("Yes, Waive Penalty")}
        cancelLabel={tl("Cancel")}
        variant="primary"
        isLoading={isWaiving}
      />

      {/* Bulk Print Multi-Student Voucher Modal */}
      <BulkPrintVoucherModal
        isOpen={isBulkPrintModalOpen}
        onClose={() => setIsBulkPrintModalOpen(false)}
        defaultBillingMonth={filters.billing_month ? tlf("Month {0}", filters.billing_month) : tl("August 2026")}
        initialClassName={filters.class_name || tl("All")}
      />

    </div>
  );
};
