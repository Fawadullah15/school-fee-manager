"use client";
import { useLanguage } from "@/lib/i18n-context";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import {
  waiveVoucherPenalty,
  generateCustomVoucherPDF,
  getActiveVoucherTemplate,
  getSchoolProfile,
} from "@/lib/api";
import { printPDFDocument, downloadPDFDocument } from "@/lib/pdf-service";
import { MonthlyFee } from "@/types/monthly_fee";
import { VoucherTemplate, VoucherDesignElement } from "@/types/voucher_template";
import { SchoolProfile } from "@/types/auth";
import { formatDate } from "@/lib/formatters";
import { ensureProtectedQuantumAiFooter } from "@/lib/voucher-customization-context";
import { VoucherTileRenderer } from "@/components/settings/VoucherTileRenderer";
import {
  Receipt,
  Printer,
  ShieldCheck,
  Layout,
  ListOrdered,
  AlertCircle,
  FileDown,
} from "lucide-react";

export interface FeeVoucherModalProps {
  fee: MonthlyFee | null;
  isOpen: boolean;
  onClose: () => void;
  onRefresh?: () => void;
}

export const FeeVoucherModal: React.FC<FeeVoucherModalProps> = ({
  fee,
  isOpen,
  onClose,
  onRefresh,
}) => {
  const { tl, tlf } = useLanguage();
  const { isViewer } = useAuth();
  const { success, error: toastError } = useToast();

  const [activeTab, setActiveTab] = useState<"custom_voucher" | "ledger_breakdown">("custom_voucher");
  const [template, setTemplate] = useState<VoucherTemplate | null>(null);
  const [elements, setElements] = useState<VoucherDesignElement[]>([]);
  const [profile, setProfile] = useState<SchoolProfile | null>(null);
  const [isLoadingTemplate, setIsLoadingTemplate] = useState<boolean>(false);

  const [isConfirmWaiveOpen, setIsConfirmWaiveOpen] = useState<boolean>(false);
  const [isWaiving, setIsWaiving] = useState<boolean>(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

  // Load active customized voucher template & school profile whenever modal opens
  useEffect(() => {
    if (isOpen && fee) {
      setIsLoadingTemplate(true);
      Promise.all([getActiveVoucherTemplate(), getSchoolProfile()])
        .then(([tmpl, prof]) => {
          setTemplate(tmpl);
          setProfile(prof);
          const customElements = tmpl?.styling_config?.canvas_elements;
          if (Array.isArray(customElements) && customElements.length > 0) {
            setElements(
              ensureProtectedQuantumAiFooter(
                customElements,
                tmpl?.voucher_width_mm,
                tmpl?.voucher_height_mm
              )
            );
          } else {
            setElements([]);
          }
        })
        .catch((err) => {
          console.error("Failed to load customized voucher template:", err);
        })
        .finally(() => {
          setIsLoadingTemplate(false);
        });
    }
  }, [isOpen, fee]);

  if (!fee) return null;

  // Prepare authoritative student fee data mapped for the shared VoucherTileRenderer
  const totalConcessions =
    fee.items?.reduce((acc, it) => acc + (Number(it.concession_amount) || 0), 0) || 0;
  const currentPenalty = fee.is_penalty_waived ? 0 : Number(fee.late_fee) || 0;
  const previousArrears = Number(fee.previous_arrears) || 0;
  const baseTuition = Number(fee.current_amount) || 0;
  const netTotal = Number(fee.total_due) || 0;

  const realStudentData = {
    student_name: fee.student_name,
    parent_name: fee.father_name || tl("Parent"),
    father_name: fee.father_name || tl("Parent"),
    class: fee.class_name,
    class_section: fee.class_name,
    section: "-",
    student_id: fee.student_id_code,
    student_id_str: fee.student_id_code,
    roll_number: "-",
    billing_month: fee.billing_period,
    due_date: fee.due_date ? formatDate(fee.due_date) : "—",
    tuition_fee: baseTuition,
    concession: totalConcessions,
    late_penalty: currentPenalty,
    previous_due: previousArrears,
    previous_dues: previousArrears,
    total_payable: netTotal,
    total_due: netTotal,
  };

  const vchWidth = template?.voucher_width_mm || 180;
  const vchHeight = template?.voucher_height_mm || 130;
  // Scaled fit for modal preview canvas (targeting max 560px width)
  const modalPxPerMm = Math.min(3.2, 560 / Math.max(80, vchWidth));

  const handleConfirmWaive = async () => {
    if (!fee) return;

    try {
      setIsWaiving(true);
      const res = await waiveVoucherPenalty(fee.id, {
        reason: "Administrative waiver requested from voucher breakdown modal",
      });
      success(tl("Penalty Waived"), res.message || tl("Late fee waived successfully."));
      setIsConfirmWaiveOpen(false);
      onClose();
      if (onRefresh) {
        onRefresh();
      }
    } catch (err: any) {
      console.error("Penalty waiver failed:", err);
      toastError(tl("Waiver Failed"), err?.message || tl("Could not waive penalty."));
    } finally {
      setIsWaiving(false);
    }
  };

  const handlePrint = async () => {
    if (!fee) return;
    try {
      setIsGeneratingPdf(true);
      const res = await generateCustomVoucherPDF({
        student_id: fee.student_id,
        billing_month: fee.billing_period,
      });

      if (res?.file_id) {
        await printPDFDocument(res.file_id);
        success(tl("Native Print Ready"), tlf("Opened system printer dialog for {0}.", fee.student_name));
      }
    } catch (err: any) {
      console.error("Failed to generate customized voucher PDF:", err);
      toastError(tl("Generation Error"), err?.message || tl("Could not generate customized fee voucher PDF."));
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownload = async () => {
    if (!fee) return;
    try {
      setIsGeneratingPdf(true);
      const res = await generateCustomVoucherPDF({
        student_id: fee.student_id,
        billing_month: fee.billing_period,
      });

      if (res?.file_id) {
        await downloadPDFDocument(res.file_id, `voucher_${fee.student_id_code}_${fee.billing_period.replace(/\s+/g, "_")}.pdf`);
        success(tl("Download Complete"), tlf("Downloaded voucher for {0}.", fee.student_name));
      }
    } catch (err: any) {
      console.error("Download failed:", err);
      toastError(tl("Download Error"), err?.message || tl("Could not download fee voucher."));
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Receipt size={18} color="var(--color-primary)" />
          <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>{tl("Custom Fee Voucher •")}{' '}{fee.student_name} ({fee.billing_period})
          </span>
        </div>
      }
      maxWidth="720px"
      footer={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", flexWrap: "wrap", gap: "0.5rem" }}>
          <div>
            {!isViewer && fee.late_fee > 0 && !fee.is_penalty_waived && fee.status !== "Paid" && (
              <Button
                variant="outline"
                size="sm"
                icon={<ShieldCheck size={14} />}
                onClick={() => setIsConfirmWaiveOpen(true)}
                style={{ color: "#DC2626", borderColor: "#FECACA" }}
              >{tl("Waive Penalty (")}{fee.formatted_late_fee})
              </Button>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Button variant="outline" size="sm" onClick={onClose} className="no-print">
              Close
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<FileDown size={14} />}
              onClick={handleDownload}
              disabled={isGeneratingPdf}
              className="no-print"
            >
              Download PDF
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Printer size={14} />}
              onClick={handlePrint}
              isLoading={isGeneratingPdf}
              className="no-print"
            >{tl("Print Custom Voucher")}</Button>
          </div>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        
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
            onClick={() => setActiveTab("custom_voucher")}
            style={{
              padding: "0.45rem 0.85rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: activeTab === "custom_voucher" ? "var(--color-primary)" : "transparent",
              color: activeTab === "custom_voucher" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.8125rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
              transition: "all 0.15s ease",
            }}
          >
            <Layout size={14} />
            <span>{tl("Customized Voucher Design")}</span>
          </button>

          <button
            onClick={() => setActiveTab("ledger_breakdown")}
            style={{
              padding: "0.45rem 0.85rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: activeTab === "ledger_breakdown" ? "var(--color-primary)" : "transparent",
              color: activeTab === "ledger_breakdown" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.8125rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
              transition: "all 0.15s ease",
            }}
          >
            <ListOrdered size={14} />
            <span>{tl("Fee Ledger Breakdown")}</span>
          </button>
        </div>

        {/* TAB 1: Live Customized Voucher Design */}
        {activeTab === "custom_voucher" && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "1rem",
              backgroundColor: "#F8FAFC",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-border)",
              overflow: "auto",
            }}
          >
            {isLoadingTemplate ? (
              <div style={{ padding: "2rem", color: "var(--color-text-secondary)", fontSize: "0.875rem" }}>{tl("Loading saved voucher design...")}</div>
            ) : elements.length === 0 ? (
              <div
                style={{
                  padding: "1.5rem",
                  textAlign: "center",
                  backgroundColor: "#FEF2F2",
                  border: "1px solid #FCA5A5",
                  borderRadius: "var(--radius-sm)",
                  color: "#991B1B",
                  maxWidth: "480px",
                }}
              >
                <AlertCircle size={24} style={{ margin: "0 auto 0.5rem auto" }} />
                <strong style={{ display: "block", marginBottom: "0.25rem" }}>{tl("No Voucher Customization Found")}</strong>
                <p style={{ margin: 0, fontSize: "0.8125rem" }}>{tl("Please configure and save your voucher design in")}{' '}<strong>{tl("Settings → Voucher Customization")}</strong>{' '}{tl("before generating vouchers.")}</p>
              </div>
            ) : (
              <div
                style={{
                  boxShadow: "0 8px 30px rgba(0,0,0,0.12)",
                  borderRadius: "4px",
                  overflow: "hidden",
                  backgroundColor: "#FFFFFF",
                }}
              >
                <VoucherTileRenderer
                  elements={elements}
                  voucherWidthMm={vchWidth}
                  voucherHeightMm={vchHeight}
                  pxPerMm={modalPxPerMm}
                  profile={profile}
                  template={template}
                  studentData={realStudentData}
                  tileIndex={0}
                  isMasterTile={false}
                  isViewer={true}
                />
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Fee Ledger Items & Snapshot */}
        {activeTab === "ledger_breakdown" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            
            {/* Top Metadata */}
            <div
              style={{
                padding: "0.875rem 1rem",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "0.75rem",
                fontSize: "0.8125rem",
              }}
            >
              <div>
                <span style={{ color: "var(--color-text-secondary)" }}>{tl("Student Name:")}</span>
                <div style={{ fontWeight: 700, color: "var(--color-text)", fontSize: "0.95rem" }}>
                  {fee.student_name}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{tl("ID:")}{' '}<code>{fee.student_id_code}</code>{' '}{tl("• Father:")}{' '}{fee.father_name}
                </div>
              </div>

              <div style={{ textAlign: "right" }}>
                <span style={{ color: "var(--color-text-secondary)" }}>{tl("Class & Section:")}</span>
                <div style={{ fontWeight: 700, color: "var(--color-text)", fontSize: "0.95rem" }}>
                  {fee.class_name}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{tl("Due Date:")}{' '}{fee.due_date ? formatDate(fee.due_date) : "—"}
                </div>
              </div>
            </div>

            {/* Itemized Table */}
            <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", overflow: "hidden" }}>
              <Table>
                <Thead>
                  <Tr>
                    <Th>{tl("Fee Head")}</Th>
                    <Th>{tl("Type")}</Th>
                    <Th style={{ textAlign: "right" }}>{tl("Base Rate")}</Th>
                    <Th style={{ textAlign: "right" }}>{tl("Concession")}</Th>
                    <Th style={{ textAlign: "right" }}>{tl("Final Amount")}</Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {fee.items.map((item) => (
                    <Tr key={item.id}>
                      <Td>
                        <strong style={{ color: "var(--color-text)" }}>{item.head_name}</strong>
                      </Td>
                      <Td>
                        <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                          {item.fee_type}
                        </span>
                      </Td>
                      <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                        {item.formatted_amount}
                      </Td>
                      <Td style={{ textAlign: "right", color: item.concession_amount > 0 ? "var(--color-success)" : "var(--color-text-muted)" }}>
                        {item.concession_amount > 0 ? `-${item.formatted_concession}` : "—"}
                      </Td>
                      <Td style={{ textAlign: "right", fontWeight: 600, color: "var(--color-text)" }}>
                        {item.formatted_final_amount}
                      </Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </div>

            {/* Financial Summary */}
            <div
              style={{
                padding: "0.875rem 1rem",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-secondary)",
                border: "1px solid var(--color-border)",
                display: "flex",
                flexDirection: "column",
                gap: "0.4rem",
                fontSize: "0.85rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--color-text-secondary)" }}>{tl("Monthly Fee:")}</span>
                <strong style={{ color: "var(--color-text)" }}>{fee.formatted_current_amount}</strong>
              </div>

              {fee.is_penalty_waived ? (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "var(--color-success)", display: "flex", alignItems: "center", gap: "4px" }}>
                    <ShieldCheck size={14} />{tl("Late Penalty:")}</span>
                  <strong style={{ color: "var(--color-success)" }}>{tl("Waived (")}{fee.formatted_waived_late_fee})
                  </strong>
                </div>
              ) : fee.late_fee > 0 ? (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "#DC2626", fontWeight: 600 }}>{tl("Late Penalty:")}</span>
                  <strong style={{ color: "#DC2626" }}>+{fee.formatted_late_fee}</strong>
                </div>
              ) : (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "var(--color-text-secondary)" }}>{tl("Late Penalty:")}</span>
                  <strong style={{ color: "var(--color-text)" }}>{tl("Rs. 0")}</strong>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--color-text-secondary)" }}>{tl("Previous Due:")}</span>
                <strong style={{ color: fee.previous_arrears > 0 ? "var(--color-error)" : "var(--color-text)" }}>
                  {fee.formatted_previous_arrears}
                </strong>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingTop: "0.4rem",
                  marginTop: "0.2rem",
                  borderTop: "2px dashed var(--color-border)",
                }}
              >
                <div>
                  <strong style={{ fontSize: "0.95rem", color: "var(--color-text)" }}>{tl("Total Payable:")}</strong>
                  <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>{tl("Status:")}{' '}<Badge variant={fee.status === "Paid" ? "success" : fee.status === "Partially Paid" ? "warning" : "error"}>{fee.status}</Badge>
                  </div>
                </div>
                <strong style={{ fontSize: "1.3rem", color: "var(--color-primary)" }}>
                  {fee.formatted_total_due}
                </strong>
              </div>
            </div>

          </div>
        )}

      </div>

      {/* Confirmation Dialog before Waiving Penalty */}
      <ConfirmationDialog
        isOpen={isConfirmWaiveOpen}
        onClose={() => setIsConfirmWaiveOpen(false)}
        onConfirm={handleConfirmWaive}
        title="Waive Late Fee Penalty"
        message={tlf("Are you sure you want to waive the late fee penalty of {0} on this voucher? The penalty will be deducted from the total due and marked as waived.", fee.formatted_late_fee)}
        confirmLabel={tl("Yes, Waive Penalty")}
        cancelLabel={tl("Cancel")}
        variant="primary"
        isLoading={isWaiving}
      />
    </Modal>
  );
};
