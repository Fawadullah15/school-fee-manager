"use client";

import React from "react";
import { FeeHeadDistributionItem } from "@/types/reports";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { PieChart } from "lucide-react";

export interface FeeHeadCollectionReportProps {
  feeHeads: FeeHeadDistributionItem[];
}

export const FeeHeadCollectionReport: React.FC<FeeHeadCollectionReportProps> = ({
  feeHeads,
}) => {
  if (feeHeads.length === 0) return null;

  const totalBilled = feeHeads.reduce((sum, h) => sum + h.total_billed, 0);
  const totalConcessions = feeHeads.reduce((sum, h) => sum + h.total_concessions, 0);
  const totalNetBilled = feeHeads.reduce((sum, h) => sum + h.net_billed, 0);
  const totalEstCollected = feeHeads.reduce((sum, h) => sum + h.estimated_collected, 0);

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <PieChart size={16} color="var(--color-primary)" />
            <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>
              Fee Head Revenue Breakdown
            </span>
          </div>
        }
        subtitle="Distribution of billed amounts, concessions, and revenues across individual fee categories"
      />
      <CardBody style={{ padding: 0 }}>
        <Table>
          <Thead>
            <Tr>
              <Th>Fee Head</Th>
              <Th>Type</Th>
              <Th style={{ textAlign: "right" }}>Gross Billed</Th>
              <Th style={{ textAlign: "right" }}>Concessions / Discounts</Th>
              <Th style={{ textAlign: "right" }}>Net Billed</Th>
              <Th style={{ textAlign: "right" }}>Estimated Collections</Th>
            </Tr>
          </Thead>
          <Tbody>
            {feeHeads.map((h) => (
              <Tr key={h.head_name}>
                <Td style={{ fontWeight: 600, color: "var(--color-text)" }}>
                  {h.head_name}
                </Td>
                <Td>
                  <Badge variant="neutral">{h.fee_type}</Badge>
                </Td>
                <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                  {h.formatted_total_billed}
                </Td>
                <Td style={{ textAlign: "right", color: h.total_concessions > 0 ? "#DC2626" : "#64748B" }}>
                  {h.formatted_total_concessions}
                </Td>
                <Td style={{ textAlign: "right", fontWeight: 600 }}>
                  {h.formatted_net_billed}
                </Td>
                <Td style={{ textAlign: "right", fontWeight: 600, color: "#16A34A" }}>
                  {h.formatted_estimated_collected}
                </Td>
              </Tr>
            ))}
            <Tr style={{ backgroundColor: "#F8FAFC", fontWeight: 700, borderTop: "2px solid var(--color-border)" }}>
              <Td style={{ fontWeight: 800 }}>Institutional Total</Td>
              <Td>—</Td>
              <Td style={{ textAlign: "right" }}>Rs. {totalBilled.toLocaleString("en-PK")}</Td>
              <Td style={{ textAlign: "right", color: "#DC2626" }}>Rs. {totalConcessions.toLocaleString("en-PK")}</Td>
              <Td style={{ textAlign: "right" }}>Rs. {totalNetBilled.toLocaleString("en-PK")}</Td>
              <Td style={{ textAlign: "right", color: "#16A34A", fontWeight: 800 }}>
                Rs. {totalEstCollected.toLocaleString("en-PK")}
              </Td>
            </Tr>
          </Tbody>
        </Table>
      </CardBody>
    </Card>
  );
};
