"use client";

import React from "react";
import { ClassCollectionItem } from "@/types/reports";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Layers } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface ClassWiseCollectionReportProps {
  classCollections: ClassCollectionItem[];
}

export const ClassWiseCollectionReport: React.FC<ClassWiseCollectionReportProps> = ({
  classCollections,
}) => {
  const { tl } = useLanguage();
  if (classCollections.length === 0) {
    return (
      <Card>
        <CardBody>
          <EmptyState
            icon={<Layers size={36} color="var(--color-text-muted)" />}
            title={tl("No Class Data Available")}
            description={tl("No student or payment records match the current reporting filter.")}
          />
        </CardBody>
      </Card>
    );
  }

  const totalStudents = classCollections.reduce((sum, c) => sum + c.student_count, 0);
  const totalPayments = classCollections.reduce((sum, c) => sum + c.payments_count, 0);
  const totalGenerated = classCollections.reduce((sum, c) => sum + c.total_generated, 0);
  const totalCollected = classCollections.reduce((sum, c) => sum + c.total_collected, 0);
  const totalOutstanding = classCollections.reduce((sum, c) => sum + c.total_outstanding, 0);
  const overallRate = totalGenerated > 0 ? Math.round((totalCollected / totalGenerated) * 100) : 0;

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Layers size={16} color="var(--color-primary)" />
            <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>
              {tl("Class-wise Collection & Efficiency Summary")} </span>
          </div>
        }
        subtitle={tl("Performance comparison of fee collections and outstanding balances per class")}
      />
      <CardBody style={{ padding: 0 }}>
        <Table>
          <Thead>
            <Tr>
              <Th>{tl("Class Name")}</Th>
              <Th style={{ textAlign: "center" }}>{tl("Students")}</Th>
              <Th style={{ textAlign: "center" }}>{tl("Payments")}</Th>
              <Th style={{ textAlign: "right" }}>{tl("Total Billed")}</Th>
              <Th style={{ textAlign: "right" }}>{tl("Total Collected")}</Th>
              <Th style={{ textAlign: "right" }}>{tl("Outstanding Dues")}</Th>
              <Th style={{ textAlign: "center" }}>{tl("Collection Rate")}</Th>
            </Tr>
          </Thead>
          <Tbody>
            {classCollections.map((c) => {
              const rateBadgeVariant =
                c.collection_rate >= 80 ? "success" : c.collection_rate >= 50 ? "warning" : "error";

              return (
                <Tr key={c.class_name}>
                  <Td style={{ fontWeight: 600, color: "var(--color-text)" }}>
                    {c.class_name}
                  </Td>
                  <Td style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>
                    {c.student_count}
                  </Td>
                  <Td style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>
                    {c.payments_count}
                  </Td>
                  <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                    {c.formatted_total_generated}
                  </Td>
                  <Td style={{ textAlign: "right", fontWeight: 600, color: "#16A34A" }}>
                    {c.formatted_total_collected}
                  </Td>
                  <Td style={{ textAlign: "right", fontWeight: 600, color: c.total_outstanding > 0 ? "#DC2626" : "#64748B" }}>
                    {c.formatted_total_outstanding}
                  </Td>
                  <Td style={{ textAlign: "center" }}>
                    <Badge variant={rateBadgeVariant}>
                      {c.collection_rate}%
                    </Badge>
                  </Td>
                </Tr>
              );
            })}

            {/* Reconciled Totals Footer */}
            <Tr style={{ backgroundColor: "#F8FAFC", fontWeight: 700, borderTop: "2px solid var(--color-border)" }}>
              <Td style={{ fontWeight: 800 }}>{tl("Institutional Total")}</Td>
              <Td style={{ textAlign: "center" }}>{totalStudents}</Td>
              <Td style={{ textAlign: "center" }}>{totalPayments}</Td>
              <Td style={{ textAlign: "right" }}>{tl("Rs.")}{' '}{totalGenerated.toLocaleString("en-PK")}
              </Td>
              <Td style={{ textAlign: "right", color: "#16A34A", fontWeight: 800 }}>{tl("Rs.")}{' '}{totalCollected.toLocaleString("en-PK")}
              </Td>
              <Td style={{ textAlign: "right", color: "#DC2626", fontWeight: 800 }}>{tl("Rs.")}{' '}{totalOutstanding.toLocaleString("en-PK")}
              </Td>
              <Td style={{ textAlign: "center" }}>
                <Badge variant={overallRate >= 80 ? "success" : "warning"}>
                  {overallRate}%
                </Badge>
              </Td>
            </Tr>
          </Tbody>
        </Table>
      </CardBody>
    </Card>
  );
};
