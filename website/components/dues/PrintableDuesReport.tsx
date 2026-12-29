"use client";
import { useLanguage } from "@/lib/i18n-context";

import React from "react";
import { DuesSummaryData, StudentDuesItem } from "@/types/dues";

export interface PrintableDuesReportProps {
  summary: DuesSummaryData | null;
  students: StudentDuesItem[];
  schoolName?: string;
  reportDate?: string;
}

export const PrintableDuesReport: React.FC<PrintableDuesReportProps> = ({
  summary,
  students,
  schoolName = "School Name",
  reportDate = new Date().toLocaleDateString("en-PK", { day: "2-digit", month: "short", year: "numeric" }),
}) => {
  const { tl, tlf } = useLanguage();
  if (!summary) return null;

  return (
    <div
      className="printable-dues-sheet"
      style={{
        padding: "1.5rem",
        backgroundColor: "#FFFFFF",
        color: "#0F172A",
        fontFamily: "var(--font-sans, sans-serif)",
        fontSize: "12px",
      }}
    >
      {/* Institutional Header */}
      <div style={{ textAlign: "center", borderBottom: "2px solid #0F172A", paddingBottom: "0.75rem", marginBottom: "1rem" }}>
        <h1 style={{ fontSize: "1.3rem", fontWeight: 800, margin: 0, textTransform: "uppercase" }}>
          {schoolName}
        </h1>
        <div style={{ fontSize: "1rem", fontWeight: 700, marginTop: "2px", color: "#DC2626" }}>{tl("OFFICIAL OUTSTANDING DUES & ARREARS REPORT")}</div>
        <div style={{ fontSize: "0.75rem", color: "#475569", marginTop: "2px" }}>{tl("Generated on:")}{' '}<strong>{reportDate}</strong>{' '}{tl("• Reconciled against active financial ledgers")}</div>
      </div>

      {/* High-level Summary Box */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: "0.75rem",
          backgroundColor: "#F8FAFC",
          border: "1px solid #CBD5E1",
          borderRadius: "4px",
          padding: "0.75rem",
          marginBottom: "1rem",
        }}
      >
        <div>
          <div style={{ color: "#64748B", fontSize: "10px", textTransform: "uppercase", fontWeight: 600 }}>{tl("Total Outstanding")}</div>
          <div style={{ fontSize: "14px", fontWeight: 800, color: "#DC2626" }}>
            {summary.formatted_total_outstanding}
          </div>
        </div>

        <div>
          <div style={{ color: "#64748B", fontSize: "10px", textTransform: "uppercase", fontWeight: 600 }}>{tl("Students with Dues")}</div>
          <div style={{ fontSize: "14px", fontWeight: 800, color: "#0F172A" }}>
            {summary.students_with_dues_count}{' '}{tl("students")}</div>
        </div>

        <div>
          <div style={{ color: "#64748B", fontSize: "10px", textTransform: "uppercase", fontWeight: 600 }}>{tl("Current Month Dues")}</div>
          <div style={{ fontSize: "14px", fontWeight: 700, color: "#0F172A" }}>
            {summary.formatted_current_period_outstanding}
          </div>
        </div>

        <div>
          <div style={{ color: "#64748B", fontSize: "10px", textTransform: "uppercase", fontWeight: 600 }}>{tl("Prior Period Arrears")}</div>
          <div style={{ fontSize: "14px", fontWeight: 700, color: "#D97706" }}>
            {summary.formatted_previous_period_arrears}
          </div>
        </div>
      </div>

      {/* Student List Table */}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px", marginBottom: "1.5rem" }}>
        <thead>
          <tr style={{ backgroundColor: "#F1F5F9", borderBottom: "2px solid #CBD5E1", textAlign: "left" }}>
            <th style={{ padding: "5px 6px" }}>#</th>
            <th style={{ padding: "5px 6px" }}>{tl("Student Name")}</th>
            <th style={{ padding: "5px 6px" }}>{tl("Roll / ID")}</th>
            <th style={{ padding: "5px 6px" }}>{tl("Class")}</th>
            <th style={{ padding: "5px 6px" }}>{tl("Father Name")}</th>
            <th style={{ padding: "5px 6px", textAlign: "right" }}>{tl("Total Billed")}</th>
            <th style={{ padding: "5px 6px", textAlign: "right" }}>{tl("Total Paid")}</th>
            <th style={{ padding: "5px 6px", textAlign: "right" }}>{tl("Outstanding")}</th>
            <th style={{ padding: "5px 6px" }}>{tl("Oldest Due")}</th>
            <th style={{ padding: "5px 6px" }}>{tl("Aging")}</th>
          </tr>
        </thead>
        <tbody>
          {students.map((s, idx) => (
            <tr key={s.student_id} style={{ borderBottom: "1px solid #E2E8F0" }}>
              <td style={{ padding: "5px 6px", color: "#64748B" }}>{idx + 1}</td>
              <td style={{ padding: "5px 6px", fontWeight: 600 }}>{s.student_name}</td>
              <td style={{ padding: "5px 6px" }}>{s.student_id_code}</td>
              <td style={{ padding: "5px 6px" }}>{s.class_name}</td>
              <td style={{ padding: "5px 6px", color: "#475569" }}>{s.father_name}</td>
              <td style={{ padding: "5px 6px", textAlign: "right", color: "#64748B" }}>{s.formatted_total_charges}</td>
              <td style={{ padding: "5px 6px", textAlign: "right", color: "#16A34A" }}>{s.formatted_total_paid}</td>
              <td style={{ padding: "5px 6px", textAlign: "right", fontWeight: 700, color: "#DC2626" }}>
                {s.formatted_total_outstanding}
              </td>
              <td style={{ padding: "5px 6px" }}>{s.oldest_due_date || "—"}</td>
              <td style={{ padding: "5px 6px" }}>{s.aging_bracket} ({s.age_in_days}{tl("d)")}</td>
            </tr>
          ))}
        </tbody>
      </table>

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
          <div>{tl("Prepared By (Clerk)")}</div>
        </div>

        <div style={{ textAlign: "center", minWidth: "150px" }}>
          <div style={{ borderBottom: "1px solid #0F172A", marginBottom: "4px", height: "24px" }} />
          <div>{tl("Accounts Officer")}</div>
        </div>

        <div style={{ textAlign: "center", minWidth: "150px" }}>
          <div style={{ borderBottom: "1px solid #0F172A", marginBottom: "4px", height: "24px" }} />
          <div>{tl("Principal / Administrator")}</div>
        </div>
      </div>
    </div>
  );
};
