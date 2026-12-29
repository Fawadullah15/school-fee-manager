"use client";

import React from "react";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Payment } from "@/types/payment";
import { CheckCircle2, Receipt, ArrowRight, Printer } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface PaymentSuccessCardProps {
  payment: Payment;
  onRecordAnother: () => void;
  onPrintReceipt: (payment: Payment) => void;
}

export const PaymentSuccessCard: React.FC<PaymentSuccessCardProps> = ({
  payment,
  onRecordAnother,
  onPrintReceipt,
}) => {
  const { tl } = useLanguage();
  return (
    <Card style={{ border: "2px solid var(--color-success-light, #BBF7D0)" }}>
      <CardBody>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            padding: "1.5rem 1rem",
            gap: "1.25rem",
          }}
        >
          {/* Success Icon */}
          <div
            style={{
              width: "60px",
              height: "60px",
              borderRadius: "50%",
              backgroundColor: "var(--color-success-light, #DCFCE7)",
              color: "var(--color-success, #16A34A)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 0 0 8px #F0FDF4",
            }}
          >
            <CheckCircle2 size={32} />
          </div>

          <div>
            <h2 style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
              {tl("Payment Recorded Successfully!")} </h2>
            <p style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", margin: 0 }}>
              {tl("Official receipt generated and balances updated across student ledger.")} </p>
          </div>

          {/* Receipt Summary Pill Box */}
          <div
            style={{
              width: "100%",
              maxWidth: "480px",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
              padding: "1.25rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
              fontSize: "0.85rem",
              textAlign: "left",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ color: "var(--color-text-secondary)" }}>{tl("Receipt Number:")}</span>
              <Badge variant="info">
                <Receipt size={12} style={{ marginRight: "4px" }} />
                {payment.receipt_number}
              </Badge>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "var(--color-text-secondary)" }}>{tl("Student Name:")}</span>
              <strong style={{ color: "var(--color-text)" }}>
                {payment.student_name} ({payment.student_id_code})
              </strong>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "var(--color-text-secondary)" }}>{tl("Class & Section:")}</span>
              <strong style={{ color: "var(--color-text)" }}>{payment.class_name}</strong>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span style={{ color: "var(--color-text-secondary)" }}>{tl("Payment Date:")}</span>
              <strong style={{ color: "var(--color-text)" }}>{payment.payment_date}</strong>
            </div>

            {payment.reference_number && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--color-text-secondary)" }}>{tl("Reference #:")}</span>
                <strong style={{ color: "var(--color-text)" }}>{payment.reference_number}</strong>
              </div>
            )}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                paddingTop: "0.75rem",
                marginTop: "0.25rem",
                borderTop: "2px dashed var(--color-border)",
              }}
            >
              <span style={{ fontWeight: 600, color: "var(--color-text)" }}>{tl("Amount Received:")}</span>
              <strong style={{ fontSize: "1.35rem", color: "var(--color-success)" }}>
                {payment.formatted_amount}
              </strong>
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem" }}>
            <Button
              variant="outline"
              size="md"
              icon={<Printer size={16} />}
              onClick={() => onPrintReceipt(payment)}
            >
              {tl("Print Receipt")} </Button>

            <Button
              variant="primary"
              size="md"
              icon={<ArrowRight size={16} />}
              onClick={onRecordAnother}
            >
              {tl("Record Another Payment")} </Button>
          </div>
        </div>
      </CardBody>
    </Card>
  );
};
