"use client";
import { useLanguage } from "@/lib/i18n-context";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/LoadingState";
import { A4ReceiptTemplate } from "@/components/receipts/A4ReceiptTemplate";
import { ThermalReceiptTemplate } from "@/components/receipts/ThermalReceiptTemplate";
import { VoucherTileRenderer } from "@/components/settings/VoucherTileRenderer";
import { getPaymentReceipt, getActiveVoucherTemplate, getSchoolProfile } from "@/lib/api";
import { PaymentReceiptData } from "@/types/payment";
import { VoucherTemplate } from "@/types/voucher_template";
import { SchoolProfile } from "@/types/auth";
import { Printer, FileText, Smartphone, AlertCircle, X } from "lucide-react";
import { ReceiptQrWhatsApp } from "@/components/receipts/ReceiptQrWhatsApp";

export type ReceiptFormat = "a4" | "thermal80" | "thermal58";

export interface ReceiptModalProps {
  paymentId: number | null;
  isOpen: boolean;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  paymentId,
  isOpen,
  onClose,
}) => {
  const { tl, tlf } = useLanguage();
  const [receiptData, setReceiptData] = useState<PaymentReceiptData | null>(null);
  const [template, setTemplate] = useState<VoucherTemplate | null>(null);
  const [profile, setProfile] = useState<SchoolProfile | null>(null);
  const [format, setFormat] = useState<ReceiptFormat>("a4");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (paymentId && isOpen) {
      setIsLoading(true);
      setError(null);
      Promise.all([
        getPaymentReceipt(paymentId),
        getActiveVoucherTemplate("default", "PAYMENT_RECEIPT").catch(() => null),
        getSchoolProfile().catch(() => null),
      ])
        .then(([data, tmpl, prof]) => {
          setReceiptData(data);
          if (tmpl) setTemplate(tmpl);
          if (prof) setProfile(prof);
          if (data.thermal_width === "58mm") {
            setFormat("thermal58");
          }
        })
        .catch((err: any) => {
          console.error("Failed to load receipt:", err);
          setError(err?.message || tl("Unable to load receipt data."));
        })
        .finally(() => {
          setIsLoading(false);
        });
    }
  }, [paymentId, isOpen]);

  const handlePrint = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <FileText size={18} color="var(--color-primary)" />
          <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>{tl("Payment Receipt Preview")}</span>
        </div>
      }
      maxWidth="820px"
      footer={
        <div
          className="no-print"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          {/* Format Selector Pills */}
          <div style={{ display: "flex", gap: "0.35rem" }}>
            <button
              type="button"
              onClick={() => setFormat("a4")}
              style={{
                padding: "0.4rem 0.75rem",
                borderRadius: "var(--radius-xs)",
                border: "1px solid",
                borderColor: format === "a4" ? "var(--color-primary)" : "var(--color-border)",
                backgroundColor: format === "a4" ? "var(--color-secondary)" : "#FFFFFF",
                color: format === "a4" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
              }}
            >
              <FileText size={13} />
              <span>{tl("A4 Document")}</span>
            </button>

            <button
              type="button"
              onClick={() => setFormat("thermal80")}
              style={{
                padding: "0.4rem 0.75rem",
                borderRadius: "var(--radius-xs)",
                border: "1px solid",
                borderColor: format === "thermal80" ? "var(--color-primary)" : "var(--color-border)",
                backgroundColor: format === "thermal80" ? "var(--color-secondary)" : "#FFFFFF",
                color: format === "thermal80" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
              }}
            >
              <Smartphone size={13} />
              <span>{tl("Thermal 80mm")}</span>
            </button>

            <button
              type="button"
              onClick={() => setFormat("thermal58")}
              style={{
                padding: "0.4rem 0.75rem",
                borderRadius: "var(--radius-xs)",
                border: "1px solid",
                borderColor: format === "thermal58" ? "var(--color-primary)" : "var(--color-border)",
                backgroundColor: format === "thermal58" ? "var(--color-secondary)" : "#FFFFFF",
                color: format === "thermal58" ? "var(--color-primary)" : "var(--color-text-secondary)",
                fontSize: "0.75rem",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
              }}
            >
              <Smartphone size={13} />
              <span>{tl("Thermal 58mm")}</span>
            </button>
          </div>

          {/* Action Buttons */}
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <Button variant="outline" size="md" onClick={onClose}>
              Close
            </Button>
            <Button
              variant="primary"
              size="md"
              icon={<Printer size={16} />}
              onClick={handlePrint}
              disabled={isLoading || !receiptData}
            >
              Print Receipt
            </Button>
          </div>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        {error && (
          <div
            style={{
              padding: "0.875rem 1rem",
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
            <span>{tl(String(error ?? ""))}</span>
          </div>
        )}

        {isLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", padding: "1rem" }}>
            <Skeleton height="80px" />
            <Skeleton height="150px" />
            <Skeleton height="100px" />
          </div>
        ) : receiptData ? (
          <div
            id="printable-receipt-section"
            style={{
              backgroundColor: "#F1F5F9",
              padding: "1.25rem 0.5rem",
              borderRadius: "var(--radius-sm)",
              overflowY: "auto",
              maxHeight: "68vh",
            }}
          >
            {format === "a4" && (
              template && Array.isArray(template.styling_config?.canvas_elements) && template.styling_config.canvas_elements.length > 0 ? (
                <div style={{ display: "flex", justifyContent: "center", width: "100%", overflowX: "auto" }}>
                  <VoucherTileRenderer
                    elements={template.styling_config.canvas_elements}
                    voucherWidthMm={template.voucher_width_mm || 190}
                    voucherHeightMm={template.voucher_height_mm || 277}
                    pxPerMm={3.7795}
                    profile={profile}
                    template={template}
                    studentData={{
                      student_name: receiptData.student_name,
                      parent_name: receiptData.father_name,
                      father_name: receiptData.father_name,
                      class: receiptData.class_name,
                      class_section: `${receiptData.class_name || ""} ${receiptData.section && receiptData.section !== "—" ? tlf("- Sec {0}", receiptData.section) : ""}`.trim(),
                      section: receiptData.section,
                      student_id: receiptData.student_id_code,
                      student_id_str: receiptData.student_id_code,
                      roll_number: receiptData.roll_number || "—",
                      receipt_number: receiptData.receipt_number,
                      receipt_no: receiptData.receipt_number,
                      payment_date: receiptData.payment_date,
                      payment_time: receiptData.payment_time,
                      payment_method: receiptData.payment_method || tl("Cash"),
                      amount_paid: receiptData.amount_paid,
                      amount: receiptData.amount_paid,
                      previous_balance: receiptData.previous_balance,
                      previous_due: receiptData.previous_balance,
                      previous_dues: receiptData.previous_balance,
                      remaining_balance: receiptData.student_total_outstanding_remaining,
                      billing_month: receiptData.fee_month,
                      fee_month: receiptData.fee_month,
                      tuition_fee: receiptData.amount_paid,
                      allocations: receiptData.allocations,
                      total_payable: (receiptData.previous_balance || 0) + (receiptData.amount_paid || 0),
                    }}
                    tileIndex={0}
                    isMasterTile={false}
                    isViewer={true}
                  />
                </div>
              ) : (
                <A4ReceiptTemplate receipt={receiptData} />
              )
            )}
            {format === "thermal80" && (
              <ThermalReceiptTemplate receipt={receiptData} paperWidth="80mm" />
            )}
            {format === "thermal58" && (
              <ThermalReceiptTemplate receipt={receiptData} paperWidth="58mm" />
            )}
          </div>
        ) : null}

        {receiptData && paymentId ? <ReceiptQrWhatsApp paymentId={paymentId} /> : null}
      </div>

      {/* Print CSS Styles */}
      <style jsx global>{`
        @media print {
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #FFFFFF !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body * {
            visibility: hidden !important;
          }
          #printable-receipt-section,
          #printable-receipt-section * {
            visibility: visible !important;
          }
          #printable-receipt-section {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: transparent !important;
            border: none !important;
            overflow: visible !important;
            max-height: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>
    </Modal>
  );
};
