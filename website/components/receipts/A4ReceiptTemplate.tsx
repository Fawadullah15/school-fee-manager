"use client";

import React from "react";
import { PaymentReceiptData } from "@/types/payment";
import { GraduationCap, Phone, MapPin, Mail, Globe, Receipt, CheckCircle2 } from "lucide-react";

export interface A4ReceiptTemplateProps {
  receipt: PaymentReceiptData;
}

export const A4ReceiptTemplate: React.FC<A4ReceiptTemplateProps> = ({ receipt }) => {
  return (
    <div
      className="a4-receipt-document"
      style={{
        width: "100%",
        maxWidth: "750px",
        margin: "0 auto",
        backgroundColor: "#FFFFFF",
        color: "#0F172A",
        padding: "2.25rem 2.5rem",
        fontFamily: "var(--font-sans, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif)",
        border: "1px solid #CBD5E1",
        borderRadius: "4px",
        boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05)",
      }}
    >
      {/* 1. Header: School Info & Logo */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          borderBottom: "2px solid #0F172A",
          paddingBottom: "1.25rem",
          gap: "1.5rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          {receipt.logo_data_url ? (
            <img
              src={receipt.logo_data_url}
              alt="School Logo" loading="lazy" decoding="async" width={65} height={65}
              style={{ width: "65px", height: "65px", objectFit: "contain" }}
            />
          ) : (
            <div
              style={{
                width: "60px",
                height: "60px",
                borderRadius: "8px",
                backgroundColor: "#0F172A",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <GraduationCap size={32} />
            </div>
          )}

          <div>
            <h1 style={{ fontSize: "1.45rem", fontWeight: 800, margin: 0, color: "#0F172A", letterSpacing: "-0.02em" }}>
              {receipt.school_name}
            </h1>
            {receipt.school_address && (
              <div style={{ fontSize: "0.8rem", color: "#475569", marginTop: "3px", display: "flex", alignItems: "center", gap: "4px" }}>
                <MapPin size={13} style={{ flexShrink: 0 }} />
                <span>{receipt.school_address}</span>
              </div>
            )}
            <div style={{ fontSize: "0.775rem", color: "#475569", marginTop: "2px", display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              {receipt.school_phone && <span>Phone: {receipt.school_phone}</span>}
              {receipt.school_email && <span>Email: {receipt.school_email}</span>}
              {receipt.school_website && <span>Web: {receipt.school_website}</span>}
            </div>
          </div>
        </div>


        {/* Receipt Title & Number Banner */}
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div
            style={{
              display: "inline-block",
              backgroundColor: "#0F172A",
              color: "#FFFFFF",
              padding: "0.3rem 0.75rem",
              borderRadius: "4px",
              fontWeight: 800,
              fontSize: "0.85rem",
              letterSpacing: "0.05em",
              textTransform: "uppercase",
            }}
          >
            Payment Receipt
          </div>
          <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#0F172A", marginTop: "0.4rem" }}>
            {receipt.receipt_number}
          </div>
          <div style={{ fontSize: "0.775rem", color: "#64748B" }}>
            Date: <strong>{receipt.payment_date}</strong>
          </div>
        </div>
      </div>

      {/* 2. Student & Transaction Details Box */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "1rem",
          padding: "1rem 1.25rem",
          backgroundColor: "#F8FAFC",
          borderRadius: "4px",
          border: "1px solid #E2E8F0",
          margin: "1.25rem 0",
          fontSize: "0.825rem",
        }}
      >
        <div>
          <div style={{ color: "#64748B", fontSize: "0.725rem", textTransform: "uppercase", fontWeight: 600 }}>
            Student Information
          </div>
          <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>
            {receipt.student_name}
          </div>
          <div style={{ color: "#334155", marginTop: "2px" }}>
            Admission No: <strong>{receipt.student_id_code}</strong> • Class: <strong>{receipt.class_name} {receipt.section && receipt.section !== "—" ? `- Sec ${receipt.section}` : ""}</strong>
          </div>
          <div style={{ color: "#475569", marginTop: "2px" }}>
            Father's Name: {receipt.father_name}
          </div>
        </div>

        <div style={{ textAlign: "right" }}>
          <div style={{ color: "#64748B", fontSize: "0.725rem", textTransform: "uppercase", fontWeight: 600 }}>
            Payment Particulars
          </div>
          <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>
            Payment Mode: {receipt.payment_method || "Cash"}
          </div>
          {receipt.reference_number && (
            <div style={{ color: "#334155", marginTop: "2px" }}>
              Reference / Slip #: <strong>{receipt.reference_number}</strong>
            </div>
          )}
          {receipt.notes && (
            <div style={{ color: "#64748B", fontStyle: "italic", marginTop: "2px", fontSize: "0.775rem" }}>
              "{receipt.notes}"
            </div>
          )}
        </div>
      </div>

      {/* 3. Itemized Fee Voucher Allocations Table */}
      <div style={{ marginBottom: "1.25rem" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "0.825rem",
          }}
        >
          <thead>
            <tr style={{ backgroundColor: "#F1F5F9", borderBottom: "2px solid #CBD5E1", textAlign: "left" }}>
              <th style={{ padding: "0.6rem 0.75rem", fontWeight: 700 }}>Fee Period</th>
              <th style={{ padding: "0.6rem 0.75rem", textAlign: "right", fontWeight: 700 }}>Current Fee</th>
              <th style={{ padding: "0.6rem 0.75rem", textAlign: "right", fontWeight: 700 }}>Prior Arrears</th>
              <th style={{ padding: "0.6rem 0.75rem", textAlign: "right", fontWeight: 700 }}>Total Due</th>
              <th style={{ padding: "0.6rem 0.75rem", textAlign: "right", fontWeight: 700 }}>Amount Paid</th>
              <th style={{ padding: "0.6rem 0.75rem", textAlign: "right", fontWeight: 700 }}>Voucher Balance</th>
            </tr>
          </thead>
          <tbody>
            {receipt.allocations.map((a, idx) => (
              <tr
                key={idx}
                style={{
                  borderBottom: "1px solid #E2E8F0",
                }}
              >
                <td style={{ padding: "0.65rem 0.75rem", fontWeight: 600, color: "#0F172A" }}>
                  {a.billing_period}
                </td>
                <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", color: "#475569" }}>
                  {a.formatted_current_amount}
                </td>
                <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", color: a.previous_arrears > 0 ? "#DC2626" : "#64748B" }}>
                  {a.formatted_previous_arrears}
                </td>
                <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontWeight: 600, color: "#0F172A" }}>
                  {a.formatted_total_due}
                </td>
                <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontWeight: 700, color: "#16A34A" }}>
                  {a.formatted_allocated_amount}
                </td>
                <td style={{ padding: "0.65rem 0.75rem", textAlign: "right", fontWeight: 600, color: a.voucher_remaining_balance > 0 ? "#DC2626" : "#16A34A" }}>
                  {a.formatted_voucher_remaining_balance}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 4. Financial Summary Breakdown Card */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr",
          gap: "1rem",
          backgroundColor: "#F8FAFC",
          border: "1px solid #CBD5E1",
          borderRadius: "4px",
          padding: "1rem 1.25rem",
          fontSize: "0.85rem",
          marginBottom: "1.5rem",
        }}
      >
        {/* Previous Balance */}
        <div>
          <div style={{ color: "#64748B", fontSize: "0.725rem", textTransform: "uppercase", fontWeight: 700 }}>
            Previous Balance
          </div>
          <div
            style={{
              fontSize: "1.2rem",
              fontWeight: 800,
              color: (receipt.previous_balance || 0) > 0 ? "#1E293B" : "#16A34A",
              marginTop: "2px",
            }}
          >
            {receipt.formatted_previous_balance || "Rs. 0"}
          </div>
          <div style={{ fontSize: "0.7rem", color: "#64748B" }}>
            Total due prior to payment
          </div>
        </div>

        {/* Total Amount Received */}
        <div style={{ textAlign: "center", borderLeft: "1px solid #E2E8F0", borderRight: "1px solid #E2E8F0", padding: "0 0.5rem" }}>
          <div style={{ color: "#166534", fontSize: "0.725rem", textTransform: "uppercase", fontWeight: 700 }}>
            Amount Paid
          </div>
          <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "#15803D", marginTop: "2px" }}>
            {receipt.formatted_amount_paid}
          </div>
          <div style={{ fontSize: "0.7rem", color: "#16A34A", fontWeight: 600 }}>
            ✓ Verified & Committed
          </div>
        </div>

        {/* Remaining Balance */}
        <div style={{ textAlign: "right" }}>
          <div style={{ color: "#64748B", fontSize: "0.725rem", textTransform: "uppercase", fontWeight: 700 }}>
            Remaining Balance
          </div>
          <div
            style={{
              fontSize: "1.2rem",
              fontWeight: 800,
              color: receipt.student_total_outstanding_remaining > 0 ? "#DC2626" : "#16A34A",
              marginTop: "2px",
            }}
          >
            {receipt.formatted_total_outstanding_remaining}
          </div>
          <div style={{ fontSize: "0.7rem", color: "#64748B" }}>
            {receipt.student_total_outstanding_remaining === 0
              ? "Account fully cleared"
              : "Pending balance carried forward"}
          </div>
        </div>
      </div>

      {/* 5. Footer Notes & Signatures */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          paddingTop: "0.75rem",
          borderTop: "1px dashed #CBD5E1",
          fontSize: "0.775rem",
          color: "#475569",
        }}
      >
        <div style={{ maxWidth: "420px" }}>
          <div style={{ fontWeight: 600, color: "#0F172A", marginBottom: "2px" }}>Notice:</div>
          <p style={{ margin: 0, lineHeight: 1.4 }}>{receipt.receipt_footer}</p>
        </div>

        <div style={{ textAlign: "center", minWidth: "170px" }}>
          <div style={{ borderBottom: "1px solid #0F172A", marginBottom: "4px", height: "25px" }} />
          <div style={{ fontWeight: 600, color: "#0F172A" }}>Authorized Signature</div>
          <div style={{ fontSize: "0.7rem", color: "#64748B" }}>Accounts Department</div>
        </div>
      </div>

      {/* 6. Protected QuantumAi Company Footer */}
      <div
        style={{
          textAlign: "center",
          marginTop: "1.25rem",
          paddingTop: "0.6rem",
          borderTop: "1px solid #E2E8F0",
          fontSize: "0.725rem",
          color: "#64748B",
          fontWeight: 600,
          letterSpacing: "0.02em",
        }}
      >
        Powered by QuantumAi | +92 314 1976210
      </div>
    </div>
  );
};
