"use client";

import React from "react";
import { FeeStatusSummaryItem } from "@/types/reports";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { CheckCircle2 } from "lucide-react";

export interface FeeStatusReportProps {
  feeStatuses: FeeStatusSummaryItem[];
}

const STATUS_BADGE_VARIANTS: Record<string, "success" | "warning" | "error" | "neutral"> = {
  Paid: "success",
  "Partially Paid": "warning",
  Unpaid: "error",
};

export const FeeStatusReport: React.FC<FeeStatusReportProps> = ({
  feeStatuses,
}) => {
  const totalVouchers = feeStatuses.reduce((sum, s) => sum + s.voucher_count, 0);
  const totalDue = feeStatuses.reduce((sum, s) => sum + s.total_due_amount, 0);
  const totalPaid = feeStatuses.reduce((sum, s) => sum + s.paid_amount, 0);
  const totalOutstanding = feeStatuses.reduce((sum, s) => sum + s.outstanding_amount, 0);

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <CheckCircle2 size={16} color="var(--color-primary)" />
            <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>
              Fee Voucher Status Distribution
            </span>
          </div>
        }
        subtitle="Operational status of all generated monthly fee bills"
      />
      <CardBody style={{ padding: 0 }}>
        <Table>
          <Thead>
            <Tr>
              <Th>Status</Th>
              <Th style={{ textAlign: "center" }}>Vouchers</Th>
              <Th style={{ textAlign: "right" }}>Total Due</Th>
              <Th style={{ textAlign: "right" }}>Collected</Th>
              <Th style={{ textAlign: "right" }}>Outstanding</Th>
              <Th style={{ textAlign: "right" }}>Share (%)</Th>
            </Tr>
          </Thead>
          <Tbody>
            {feeStatuses.map((s) => {
              const variant = STATUS_BADGE_VARIANTS[s.status] || "neutral";
              return (
                <Tr key={s.status}>
                  <Td>
                    <Badge variant={variant}>{s.status}</Badge>
                  </Td>
                  <Td style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>
                    {s.voucher_count}
                  </Td>
                  <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                    {s.formatted_total_due}
                  </Td>
                  <Td style={{ textAlign: "right", fontWeight: 600, color: "#16A34A" }}>
                    {s.formatted_paid_amount}
                  </Td>
                  <Td style={{ textAlign: "right", fontWeight: 600, color: s.outstanding_amount > 0 ? "#DC2626" : "#64748B" }}>
                    {s.formatted_outstanding}
                  </Td>
                  <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                    {s.percentage}%
                  </Td>
                </Tr>
              );
            })}
            <Tr style={{ backgroundColor: "#F8FAFC", fontWeight: 700, borderTop: "2px solid var(--color-border)" }}>
              <Td style={{ fontWeight: 800 }}>Total Vouchers</Td>
              <Td style={{ textAlign: "center" }}>{totalVouchers}</Td>
              <Td style={{ textAlign: "right" }}>Rs. {totalDue.toLocaleString("en-PK")}</Td>
              <Td style={{ textAlign: "right", color: "#16A34A" }}>Rs. {totalPaid.toLocaleString("en-PK")}</Td>
              <Td style={{ textAlign: "right", color: "#DC2626" }}>Rs. {totalOutstanding.toLocaleString("en-PK")}</Td>
              <Td style={{ textAlign: "right" }}>100%</Td>
            </Tr>
          </Tbody>
        </Table>
      </CardBody>
    </Card>
  );
};
