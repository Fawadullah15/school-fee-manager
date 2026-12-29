"use client";
import { useLanguage } from "@/lib/i18n-context";

import React from "react";
import { FinancialReportsResponse } from "@/types/reports";

export interface PrintableFinancialReportProps {
  report: FinancialReportsResponse | null;
  schoolName?: string;
  reportDate?: string;
}

export const PrintableFinancialReport: React.FC<PrintableFinancialReportProps> = ({
  report,
  schoolName = "School Name",
  reportDate = new Date().toLocaleDateString("en-PK", { day: "2-digit", month: "short", year: "numeric" }),
}) => {
  const { tl, tlf } = useLanguage();
  if (!report) return null;

  const { metrics, class_collections, payment_methods } = report;

  return (
    <div
      className="printable-report-sheet"
      style={{
        padding: "1.5rem",
        backgroundColor: "#FFFFFF",
        color: "#0F172A",
        fontFamily: "var(--font-sans, sans-serif)",
        fontSize: "12px",
      }}
    >
      {/* Header */}
      <div style={{ textAlign: "center", borderBottom: "2px solid #0F172A", paddingBottom: "0.75rem", marginBottom: "1rem" }}>
        <h1 style={{ fontSize: "1.3rem", fontWeight: 800, margin: 0, textTransform: "uppercase" }}>
          {schoolName}
        </h1>
        <div style={{ fontSize: "1rem", fontWeight: 700, marginTop: "2px", color: "var(--color-primary, #2563EB)" }}>{tl("FINANCIAL & FEE COLLECTION REPORT")}</div>
        <div style={{ fontSize: "0.75rem", color: "#475569", marginTop: "2px" }}>{tl("Reporting Period:")}{' '}<strong>{metrics.period_label}</strong> ({metrics.date_from}{' '}{tl("to")}{' '}{metrics.date_to}{tl(") • Generated:")}{' '}{reportDate}
        </div>
      </div>

      {/* Summary Box */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: "0.75rem",
          backgroundColor: "#F8FAFC",
          border: "1px solid #CBD5E1",
          borderRadius: "4px",
          padding: "0.75rem",
          marginBottom: "1.25rem",
        }}
      >
        <div>
          <div style={{ color: "#64748B", fontSize: "10px", textTransform: "uppercase", fontWeight: 600 }}>{tl("Total Collections")}</div>
          <div style={{ fontSize: "14px", fontWeight: 800, color: "#16A34A" }}>
            {metrics.formatted_total_collected}
          </div>
        </div>

        <div>
          <div style={{ color: "#64748B", fontSize: "10px", textTransform: "uppercase", fontWeight: 600 }}>{tl("Total Receipts")}</div>
          <div style={{ fontSize: "14px", fontWeight: 800, color: "#0F172A" }}>
            {metrics.total_payments_count}{' '}{tl("payments")}</div>
        </div>

        <div>
          <div style={{ color: "#64748B", fontSize: "10px", textTransform: "uppercase", fontWeight: 600 }}>{tl("Fees Generated")}</div>
          <div style={{ fontSize: "14px", fontWeight: 700, color: "#0F172A" }}>
            {metrics.formatted_total_fees_generated}
          </div>
        </div>

        <div>
          <div style={{ color: "#64748B", fontSize: "10px", textTransform: "uppercase", fontWeight: 600 }}>{tl("Collection Rate")}</div>
          <div style={{ fontSize: "14px", fontWeight: 800, color: "#D97706" }}>
            {metrics.collection_rate_percentage}%
          </div>
        </div>
      </div>

      {/* Class Collections Table */}
      <div style={{ marginBottom: "1.25rem" }}>
        <h3 style={{ fontSize: "12px", fontWeight: 700, textTransform: "uppercase", marginBottom: "0.35rem" }}>{tl("Class-wise Collections Summary")}</h3>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
          <thead>
            <tr style={{ backgroundColor: "#F1F5F9", borderBottom: "2px solid #CBD5E1", textAlign: "left" }}>
              <th style={{ padding: "4px 6px" }}>{tl("Class Name")}</th>
              <th style={{ padding: "4px 6px", textAlign: "center" }}>{tl("Students")}</th>
              <th style={{ padding: "4px 6px", textAlign: "center" }}>{tl("Payments")}</th>
              <th style={{ padding: "4px 6px", textAlign: "right" }}>{tl("Total Billed")}</th>
              <th style={{ padding: "4px 6px", textAlign: "right" }}>{tl("Total Collected")}</th>
              <th style={{ padding: "4px 6px", textAlign: "right" }}>{tl("Outstanding")}</th>
              <th style={{ padding: "4px 6px", textAlign: "center" }}>{tl("Rate (%)")}</th>
            </tr>
          </thead>
          <tbody>
            {class_collections.map((c) => (
              <tr key={c.class_name} style={{ borderBottom: "1px solid #E2E8F0" }}>
                <td style={{ padding: "4px 6px", fontWeight: 600 }}>{c.class_name}</td>
                <td style={{ padding: "4px 6px", textAlign: "center" }}>{c.student_count}</td>
                <td style={{ padding: "4px 6px", textAlign: "center" }}>{c.payments_count}</td>
                <td style={{ padding: "4px 6px", textAlign: "right", color: "#64748B" }}>{c.formatted_total_generated}</td>
                <td style={{ padding: "4px 6px", textAlign: "right", fontWeight: 600, color: "#16A34A" }}>{c.formatted_total_collected}</td>
                <td style={{ padding: "4px 6px", textAlign: "right", color: c.total_outstanding > 0 ? "#DC2626" : "#64748B" }}>{c.formatted_total_outstanding}</td>
                <td style={{ padding: "4px 6px", textAlign: "center" }}>{c.collection_rate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Signatures */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginTop: "2rem",
          paddingTop: "1rem",
          borderTop: "1px dashed #CBD5E1",
          fontSize: "11px",
        }}
      >
        <div style={{ textAlign: "center", minWidth: "150px" }}>
          <div style={{ borderBottom: "1px solid #0F172A", marginBottom: "4px", height: "24px" }} />
          <div>{tl("Accounts Officer")}</div>
        </div>

        <div style={{ textAlign: "center", minWidth: "150px" }}>
          <div style={{ borderBottom: "1px solid #0F172A", marginBottom: "4px", height: "24px" }} />
          <div>{tl("Bursar / Cashier")}</div>
        </div>

        <div style={{ textAlign: "center", minWidth: "150px" }}>
          <div style={{ borderBottom: "1px solid #0F172A", marginBottom: "4px", height: "24px" }} />
          <div>{tl("Principal / Administrator")}</div>
        </div>
      </div>
    </div>
  );
};
