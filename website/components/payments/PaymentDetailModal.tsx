"use client";

import React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Payment } from "@/types/payment";
import { Receipt, Calendar, CreditCard, User, AlertTriangle, Printer } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface PaymentDetailModalProps {
  payment: Payment | null;
  isOpen: boolean;
  onClose: () => void;
  onPrintReceipt: (payment: Payment) => void;
}

export const PaymentDetailModal: React.FC<PaymentDetailModalProps> = ({
  payment,
  isOpen,
  onClose,
  onPrintReceipt,
}) => {
  const { tl } = useLanguage();
  if (!payment) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Receipt size={18} color="var(--color-primary)" />
          <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>{tl("Payment Transaction •")}{' '}{payment.receipt_number}
          </span>
        </div>
      }
      maxWidth="600px"
      footer={
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%" }}>
          <Button
            variant="primary"
            size="md"
            icon={<Printer size={16} />}
            onClick={() => onPrintReceipt(payment)}
          >
            {tl("Print Receipt")} </Button>
          <Button variant="outline" onClick={onClose}>
            {tl("Close")} </Button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        
        {/* Reversal Alert if applicable */}
        {payment.is_reversed && (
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
              <strong>{tl("This payment transaction has been reversed.")}</strong>
              <div style={{ marginTop: "2px", color: "#991B1B" }}>
                {tl("Reason:")} {payment.reversal_reason || tl("Administrative cancellation.")}
              </div>
            </div>
          </div>
        )}

        {/* Student & Payment Summary Box */}
        <div
          style={{
            padding: "1rem 1.25rem",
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
            <span style={{ color: "var(--color-text-secondary)" }}>{tl("Student:")}</span>
            <div style={{ fontWeight: 700, color: "var(--color-text)", fontSize: "0.95rem" }}>
              {payment.student_name}
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
              {tl("ID:")} <code>{payment.student_id_code}</code>  {tl("• Class:")} {payment.class_name}
            </div>
          </div>

          <div style={{ textAlign: "right" }}>
            <span style={{ color: "var(--color-text-secondary)" }}>{tl("Payment Date:")}</span>
            <div style={{ fontWeight: 700, color: "var(--color-text)", fontSize: "0.95rem" }}>
              {payment.payment_date}
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
              {tl("Payment Mode:")} <strong>{tl("Cash")}</strong>
            </div>
          </div>

          {payment.reference_number && (
            <div>
              <span style={{ color: "var(--color-text-secondary)" }}>{tl("Reference #:")}</span>
              <div style={{ fontWeight: 600, color: "var(--color-text)" }}>
                {payment.reference_number}
              </div>
            </div>
          )}

          {payment.notes && (
            <div style={{ gridColumn: payment.reference_number ? undefined : "span 2" }}>
              <span style={{ color: "var(--color-text-secondary)" }}>{tl("Notes:")}</span>
              <div style={{ color: "var(--color-text)", fontStyle: "italic" }}>
                "{payment.notes}"
              </div>
            </div>
          )}
        </div>

        {/* Allocations Table */}
        <div>
          <div style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.4rem" }}>
            {tl("Allocated Fee Vouchers:")} </div>
          <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", overflow: "hidden" }}>
            <Table>
              <Thead>
                <Tr>
                  <Th>{tl("Billing Period")}</Th>
                  <Th style={{ textAlign: "right" }}>{tl("Allocated Amount")}</Th>
                </Tr>
              </Thead>
              <Tbody>
                {payment.allocations.map((a) => (
                  <Tr key={a.id}>
                    <Td>
                      <strong style={{ color: "var(--color-text)" }}>{a.billing_period}</strong>
                    </Td>
                    <Td style={{ textAlign: "right", fontWeight: 600, color: "var(--color-success)" }}>
                      {a.formatted_allocated_amount}
                    </Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </div>
        </div>

        {/* Total Amount Panel */}
        <div
          style={{
            padding: "0.875rem 1.25rem",
            borderRadius: "var(--radius-md)",
            backgroundColor: "var(--color-secondary)",
            border: "1px solid var(--color-border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <strong style={{ color: "var(--color-text)" }}>{tl("Total Payment Collected:")}</strong>
          <strong style={{ fontSize: "1.25rem", color: payment.is_reversed ? "#DC2626" : "var(--color-primary)" }}>
            {payment.formatted_amount}
          </strong>
        </div>

      </div>
    </Modal>
  );
};
