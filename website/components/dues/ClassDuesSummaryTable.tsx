"use client";

import React from "react";
import { ClassDuesSummaryItem } from "@/types/dues";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { Layers, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface ClassDuesSummaryTableProps {
  classes: ClassDuesSummaryItem[];
  overallOutstanding: string;
  isLoading?: boolean;
}

export const ClassDuesSummaryTable: React.FC<ClassDuesSummaryTableProps> = ({
  classes,
  overallOutstanding,
  isLoading = false,
}) => {
  const { tl } = useLanguage();
  if (isLoading) {
    return (
      <div
        style={{
          padding: "1.5rem",
          backgroundColor: "#FFFFFF",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
        }}
      >
        {[1, 2, 3, 4].map((i) => (
          <div key={i} style={{ marginBottom: "0.75rem" }}>
            <Skeleton height="36px" />
          </div>
        ))}
      </div>
    );
  }

  if (classes.length === 0) {
    return (
      <div
        style={{
          backgroundColor: "#FFFFFF",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
          padding: "2rem",
        }}
      >
        <EmptyState
          icon={<Layers size={36} color="var(--color-primary)" />}
          title={tl("No Class Dues Recorded")}
          description={tl("No classes currently have active student fee records or all student accounts are fully paid.")}
        />
      </div>
    );
  }

  const totalStudents = classes.reduce((sum, c) => sum + c.total_students, 0);
  const totalStudentsWithDues = classes.reduce((sum, c) => sum + c.students_with_dues, 0);
  const totalBilled = classes.reduce((sum, c) => sum + c.total_billed, 0);
  const totalPaid = classes.reduce((sum, c) => sum + c.total_paid, 0);
  const totalOutstanding = classes.reduce((sum, c) => sum + c.total_outstanding, 0);

  return (
    <div
      style={{
        backgroundColor: "#FFFFFF",
        borderRadius: "var(--radius-md)",
        border: "1px solid var(--color-border)",
        boxShadow: "var(--shadow-xs)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "1rem 1.25rem",
          borderBottom: "1px solid var(--color-border)",
          backgroundColor: "#F8FAFC",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div>
          <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
            {tl("Class-wise Dues & Collection Performance")} </h2>
          <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px", margin: 0 }}>
            {tl("Aggregated institutional charges, collections, and dues distribution across classes")} </p>
        </div>
        <div style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)" }}>
          {tl("Total Classes:")} <strong>{classes.length}</strong>
        </div>
      </div>

      <Table>
        <Thead>
          <Tr>
            <Th>{tl("Class Name")}</Th>
            <Th style={{ textAlign: "center" }}>{tl("Total Students")}</Th>
            <Th style={{ textAlign: "center" }}>{tl("Students With Dues")}</Th>
            <Th style={{ textAlign: "right" }}>{tl("Total Billed")}</Th>
            <Th style={{ textAlign: "right" }}>{tl("Total Paid")}</Th>
            <Th style={{ textAlign: "right" }}>{tl("Current (Not Overdue)")}</Th>
            <Th style={{ textAlign: "right" }}>{tl("Overdue Amount")}</Th>
            <Th style={{ textAlign: "right" }}>{tl("Total Outstanding")}</Th>
          </Tr>
        </Thead>
        <Tbody>
          {classes.map((c) => {
            const hasDues = c.total_outstanding > 0;
            const duesRate = c.total_students > 0 ? Math.round((c.students_with_dues / c.total_students) * 100) : 0;

            return (
              <Tr key={c.class_name}>
                <Td style={{ fontWeight: 600, color: "var(--color-text)" }}>
                  {c.class_name}
                </Td>
                <Td style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>
                  {c.total_students}
                </Td>
                <Td style={{ textAlign: "center" }}>
                  <Badge variant={c.students_with_dues > 0 ? "warning" : "success"}>
                    {c.students_with_dues} ({duesRate}%)
                  </Badge>
                </Td>
                <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                  {c.formatted_total_billed}
                </Td>
                <Td style={{ textAlign: "right", color: "#16A34A", fontWeight: 500 }}>
                  {c.formatted_total_paid}
                </Td>
                <Td style={{ textAlign: "right", color: "#64748B" }}>
                  {c.formatted_current_amount}
                </Td>
                <Td style={{ textAlign: "right", color: c.overdue_amount > 0 ? "#D97706" : "#64748B", fontWeight: 500 }}>
                  {c.formatted_overdue_amount}
                </Td>
                <Td style={{ textAlign: "right" }}>
                  <strong style={{ color: hasDues ? "#DC2626" : "#16A34A", fontSize: "0.95rem" }}>
                    {c.formatted_total_outstanding}
                  </strong>
                </Td>
              </Tr>
            );
          })}

          {/* Reconciled Totals Footer */}
          <Tr style={{ backgroundColor: "#F8FAFC", fontWeight: 700, borderTop: "2px solid var(--color-border)" }}>
            <Td style={{ fontWeight: 800 }}>{tl("Institutional Total")}</Td>
            <Td style={{ textAlign: "center" }}>{totalStudents}</Td>
            <Td style={{ textAlign: "center" }}>{totalStudentsWithDues}</Td>
            <Td style={{ textAlign: "right" }}>{tl("Rs.")}{' '}{totalBilled.toLocaleString("en-PK")}
            </Td>
            <Td style={{ textAlign: "right", color: "#16A34A" }}>{tl("Rs.")}{' '}{totalPaid.toLocaleString("en-PK")}
            </Td>
            <Td style={{ textAlign: "right" }}>—</Td>
            <Td style={{ textAlign: "right" }}>—</Td>
            <Td style={{ textAlign: "right", color: "#DC2626", fontSize: "1.05rem", fontWeight: 800 }}>
              {overallOutstanding}
            </Td>
          </Tr>
        </Tbody>
      </Table>
    </div>
  );
};
