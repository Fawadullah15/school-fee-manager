"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Payment } from "@/types/payment";
import { RotateCcw, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface PaymentReversalModalProps {
  payment: Payment | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (paymentId: number, reason: string) => Promise<void>;
  isLoading?: boolean;
}

export const PaymentReversalModal: React.FC<PaymentReversalModalProps> = ({
  payment,
  isOpen,
  onClose,
  onConfirm,
  isLoading = false,
}) => {
  const { tl } = useLanguage();
  const [reason, setReason] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  if (!payment) return null;

  const handleConfirm = async () => {
    if (!reason.trim() || reason.trim().length < 3) {
      setError(tl("Please provide a reason for reversing this payment (at least 3 characters)."));
      return;
    }
    setError(null);
    await onConfirm(payment.id, reason.trim());
    setReason("");
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "#DC2626" }}>
          <RotateCcw size={18} />
          <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>{tl("Reverse Payment •")}{' '}{payment.receipt_number}
          </span>
        </div>
      }
      maxWidth="500px"
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", width: "100%" }}>
          <Button variant="outline" onClick={onClose} disabled={isLoading}>
            {tl("Cancel")} </Button>
          <Button
            variant="danger"
            onClick={handleConfirm}
            isLoading={isLoading}
            disabled={isLoading || !reason.trim()}
          >
            {tl("Confirm Reversal")} </Button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        
        {/* Warning Banner */}
        <div
          style={{
            padding: "0.875rem 1rem",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "#FEF2F2",
            border: "1px solid #FECACA",
            color: "#DC2626",
            display: "flex",
            alignItems: "flex-start",
            gap: "0.5rem",
            fontSize: "0.825rem",
          }}
        >
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: "2px" }} />
          <div>
            <strong>{tl("Are you sure you want to reverse this payment?")}</strong>
            <div style={{ marginTop: "2px", color: "#7F1D1D" }}>{tl("Reversing will mark this receipt as reversed and reopen the student's fee voucher balance of")}{' '}<strong>{payment.formatted_amount}</strong>{tl(". The transaction is preserved for auditing.")}</div>
          </div>
        </div>

        {/* Transaction Summary */}
        <div
          style={{
            backgroundColor: "var(--color-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-sm)",
            padding: "0.75rem 1rem",
            fontSize: "0.8125rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem",
          }}
        >
          <div>
            <span style={{ color: "var(--color-text-secondary)" }}>{tl("Student:")}</span>{" "}
            <strong>{payment.student_name} ({payment.student_id_code})</strong>
          </div>
          <div>
            <span style={{ color: "var(--color-text-secondary)" }}>{tl("Amount:")}</span>{" "}
            <strong style={{ color: "var(--color-error)" }}>{payment.formatted_amount}</strong>
          </div>
          <div>
            <span style={{ color: "var(--color-text-secondary)" }}>{tl("Payment Date:")}</span> {payment.payment_date}
          </div>
        </div>

        {/* Justification Input */}
        <Input
          label={tl("Reason for Reversal")}
          placeholder={tl("e.g. Entered on wrong student record / Cheque bounced")}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          helperText={tl("Required for financial audit records")}
          error={error || undefined}
        />

      </div>
    </Modal>
  );
};
