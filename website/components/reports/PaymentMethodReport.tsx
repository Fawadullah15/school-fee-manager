"use client";

import React from "react";
import { PaymentMethodSummaryItem } from "@/types/reports";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Wallet } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface PaymentMethodReportProps {
  paymentMethods: PaymentMethodSummaryItem[];
}

const METHOD_COLORS: Record<string, string> = {
  Cash: "#16A34A",
  Bank: "#2563EB",
  "Bank Transfer": "#2563EB",
  Easypaisa: "#10B981",
  "Online Transfer": "#0D9488",
  Cheque: "#D97706",
  Other: "#64748B",
};


export const PaymentMethodReport: React.FC<PaymentMethodReportProps> = ({
  paymentMethods,
}) => {
  const { tl } = useLanguage();
  const totalAmt = paymentMethods.reduce((sum, m) => sum + m.total_amount, 0);
  const totalCount = paymentMethods.reduce((sum, m) => sum + m.payments_count, 0);

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Wallet size={16} color="var(--color-primary)" />
            <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>
              {tl("Payment Method Breakdown")} </span>
          </div>
        }
        subtitle={tl("Distribution of collections by channel")}
      />
      <CardBody>
        {/* Visual Share Bar */}
        <div
          style={{
            height: "10px",
            width: "100%",
            borderRadius: "5px",
            backgroundColor: "#F1F5F9",
            overflow: "hidden",
            display: "flex",
            marginBottom: "1.25rem",
          }}
        >
          {paymentMethods.map((m) => {
            if (m.percentage <= 0) return null;
            const color = METHOD_COLORS[m.method] || "#94A3B8";
            return (
              <div
                key={m.method}
                style={{
                  width: `${m.percentage}%`,
                  backgroundColor: color,
                  height: "100%",
                  transition: "width 0.3s ease",
                }}
                title={`${m.method}: ${m.formatted_total_amount} (${m.percentage}%)`}
              />
            );
          })}
        </div>

        {/* Table of Methods */}
        <Table>
          <Thead>
            <Tr>
              <Th>{tl("Method")}</Th>
              <Th style={{ textAlign: "center" }}>{tl("Transactions")}</Th>
              <Th style={{ textAlign: "right" }}>{tl("Amount Collected")}</Th>
              <Th style={{ textAlign: "right" }}>{tl("Share (%)")}</Th>
            </Tr>
          </Thead>
          <Tbody>
            {paymentMethods.map((m) => {
              const color = METHOD_COLORS[m.method] || "#64748B";
              return (
                <Tr key={m.method}>
                  <Td>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontWeight: 600 }}>
                      <span
                        style={{
                          width: "8px",
                          height: "8px",
                          borderRadius: "50%",
                          backgroundColor: color,
                          display: "inline-block",
                        }}
                      />
                      <span>{tl(String(m.method ?? ""))}</span>
                    </div>
                  </Td>
                  <Td style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>
                    {m.payments_count}
                  </Td>
                  <Td style={{ textAlign: "right", fontWeight: 600, color: "#16A34A" }}>
                    {m.formatted_total_amount}
                  </Td>
                  <Td style={{ textAlign: "right", fontWeight: 500, color: "var(--color-text-secondary)" }}>
                    {m.percentage}%
                  </Td>
                </Tr>
              );
            })}
            <Tr style={{ backgroundColor: "#F8FAFC", fontWeight: 700, borderTop: "2px solid var(--color-border)" }}>
              <Td style={{ fontWeight: 800 }}>{tl("Total")}</Td>
              <Td style={{ textAlign: "center" }}>{totalCount}</Td>
              <Td style={{ textAlign: "right", color: "#16A34A", fontWeight: 800 }}>{tl("Rs.")}{' '}{totalAmt.toLocaleString("en-PK")}
              </Td>
              <Td style={{ textAlign: "right" }}>100%</Td>
            </Tr>
          </Tbody>
        </Table>
      </CardBody>
    </Card>
  );
};
