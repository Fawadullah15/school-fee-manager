"use client";
import { useLanguage } from "@/lib/i18n-context";

import React from "react";
import { PaymentReceiptData } from "@/types/payment";
import { formatPrintDate } from "@/lib/formatters";

export interface ThermalReceiptTemplateProps {
  receipt: PaymentReceiptData;
  paperWidth?: "80mm" | "58mm";
}

export const ThermalReceiptTemplate: React.FC<ThermalReceiptTemplateProps> = ({
  receipt,
  paperWidth = "80mm",
}) => {
  const { tl, tlf, dir, language } = useLanguage();
  const is58mm = paperWidth === "58mm";
  const containerWidth = is58mm ? "210px" : "280px";
  const fontSize = is58mm ? "10px" : "12px";

  return (
    <div
      dir={dir}
      className="thermal-receipt-document print-document"
      style={{
        width: containerWidth,
        margin: "0 auto",
        backgroundColor: "#FFFFFF",
        color: "#000000",
        padding: is58mm ? "8px 6px" : "12px 10px",
        fontFamily: "'Courier New', Courier, monospace",
        fontSize: fontSize,
        lineHeight: 1.3,
        border: "1px dashed #94A3B8",
      }}
    >
      {/* School Header */}
      <div style={{ textAlign: "center", marginBottom: "6px" }}>
        <div style={{ fontWeight: "bold", fontSize: is58mm ? "12px" : "14px", textTransform: "uppercase" }}>
          {receipt.school_name}
        </div>
        {receipt.school_address && (
          <div style={{ fontSize: is58mm ? "9px" : "10px", marginTop: "2px" }}>
            {receipt.school_address}
          </div>
        )}
        {receipt.school_phone && (
          <div style={{ fontSize: is58mm ? "9px" : "10px" }}>{tl("Tel:")}{' '}<bdi dir="ltr">{receipt.school_phone}</bdi>
          </div>
        )}
      </div>


      {/* Divider */}
      <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />

      {/* Title & Receipt Meta */}
      <div style={{ textAlign: "center", fontWeight: "bold", textTransform: "uppercase", marginBottom: "4px" }}>{tl("PAYMENT RECEIPT")}</div>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{tl("Receipt:")}</span>
        <span style={{ fontWeight: "bold" }}>{receipt.receipt_number}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{tl("Date:")}</span>
        <span><bdi>{formatPrintDate(receipt.payment_date, language)}</bdi></span>
      </div>

      {/* Divider */}
      <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />

      {/* Student Info */}
      <div style={{ marginBottom: "4px" }}>
        <div>{tl("Student:")}{' '}<strong>{receipt.student_name}</strong>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span>{tl("Adm No:")}{' '}{receipt.student_id_code}</span>
          <span>{tl("Class:")}{' '}{receipt.class_name} {receipt.section && receipt.section !== "—" ? `(${receipt.section})` : ""}</span>
        </div>
      </div>

      {/* Divider */}
      <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />

      {/* Allocations Table */}
      <div style={{ marginBottom: "4px" }}>
        {receipt.allocations.map((a, idx) => (
          <div key={idx} style={{ marginBottom: "4px" }}>
            <div style={{ fontWeight: "bold" }}>{a.billing_period}</div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{tl("Total Due:")}</span>
              <span>{a.formatted_total_due}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{tl("Paid:")}</span>
              <span>{a.formatted_allocated_amount}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{tl("Voucher Bal:")}</span>
              <span>{a.formatted_voucher_remaining_balance}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Divider */}
      <div style={{ borderTop: "1px double #000", margin: "6px 0" }} />

      {/* Totals */}
      {receipt.previous_balance !== undefined && (
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span>{tl("Prev Balance:")}</span>
          <span>{receipt.formatted_previous_balance || tl("Rs. 0")}</span>
        </div>
      )}
      <div style={{ fontSize: is58mm ? "11px" : "13px", fontWeight: "bold", display: "flex", justifyContent: "space-between", marginTop: "2px" }}>
        <span>{tl("AMOUNT PAID:")}</span>
        <span>{receipt.formatted_amount_paid}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "2px" }}>
        <span>{tl("Remaining Bal:")}</span>
        <span style={{ fontWeight: "bold" }}>{receipt.formatted_total_outstanding_remaining}</span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "2px" }}>
        <span>{tl("Mode:")}</span>
        <span>{receipt.payment_method || tl("Cash")}</span>
      </div>
      {receipt.reference_number && (
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "2px" }}>
          <span>{tl("Slip Ref:")}</span>
          <span>{receipt.reference_number}</span>
        </div>
      )}

      {/* Divider */}
      <div style={{ borderTop: "1px dashed #000", margin: "6px 0" }} />

      {/* Footer Notice */}
      <div style={{ textAlign: "center", fontSize: is58mm ? "8px" : "9px", margin: "6px 0" }}>
        {receipt.receipt_footer}
      </div>

      {/* Signature */}
      <div style={{ textAlign: "center", marginTop: "12px" }}>
        <div style={{ borderTop: "1px dotted #000", width: "70%", margin: "0 auto 3px auto" }} />
        <div style={{ fontSize: is58mm ? "8px" : "9px" }}>{tl("Cashier Signature")}</div>
      </div>

      {/* Protected QuantumAi Company Footer */}
      <div style={{ textAlign: "center", borderTop: "1px dashed #000", marginTop: "8px", paddingTop: "4px", fontSize: is58mm ? "7px" : "8px", fontWeight: "bold" }}>{tl("Powered by QuantumAi | +92 314 1976210")}</div>
    </div>
  );
};
