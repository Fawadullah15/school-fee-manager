"use client";

import React, { useState } from "react";
import { DailyCollectionItem, MonthlyCollectionItem } from "@/types/reports";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Calendar, TrendingUp } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface CollectionTimelineReportProps {
  dailyCollections: DailyCollectionItem[];
  monthlyCollections: MonthlyCollectionItem[];
}

export const CollectionTimelineReport: React.FC<CollectionTimelineReportProps> = ({
  dailyCollections,
  monthlyCollections,
}) => {
  const { tl } = useLanguage();
  const [viewMode, setViewMode] = useState<"daily" | "monthly">("daily");

  const totalDailyAmt = dailyCollections.reduce((sum, d) => sum + d.total_collected, 0);
  const totalDailyCount = dailyCollections.reduce((sum, d) => sum + d.payments_count, 0);

  const totalMonthlyAmt = monthlyCollections.reduce((sum, m) => sum + m.total_collected, 0);
  const totalMonthlyCount = monthlyCollections.reduce((sum, m) => sum + m.payments_count, 0);

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <TrendingUp size={16} color="var(--color-primary)" />
            <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>
              {tl("Collection Activity Timeline")} </span>
          </div>
        }
        subtitle={tl("Chronological breakdown of fee payments received")}
        action={
          <div style={{ display: "flex", backgroundColor: "#F1F5F9", borderRadius: "var(--radius-sm)", padding: "2px" }}>
            <button
              onClick={() => setViewMode("daily")}
              style={{
                padding: "0.25rem 0.65rem",
                borderRadius: "var(--radius-xs)",
                fontSize: "0.75rem",
                fontWeight: viewMode === "daily" ? 700 : 500,
                backgroundColor: viewMode === "daily" ? "#FFFFFF" : "transparent",
                color: viewMode === "daily" ? "var(--color-primary)" : "var(--color-text-secondary)",
                border: "none",
                cursor: "pointer",
                boxShadow: viewMode === "daily" ? "0 1px 2px rgba(0,0,0,0.05)" : "none",
              }}
            >{tl("Daily (")}{dailyCollections.length})
            </button>
            <button
              onClick={() => setViewMode("monthly")}
              style={{
                padding: "0.25rem 0.65rem",
                borderRadius: "var(--radius-xs)",
                fontSize: "0.75rem",
                fontWeight: viewMode === "monthly" ? 700 : 500,
                backgroundColor: viewMode === "monthly" ? "#FFFFFF" : "transparent",
                color: viewMode === "monthly" ? "var(--color-primary)" : "var(--color-text-secondary)",
                border: "none",
                cursor: "pointer",
                boxShadow: viewMode === "monthly" ? "0 1px 2px rgba(0,0,0,0.05)" : "none",
              }}
            >{tl("Monthly (")}{monthlyCollections.length})
            </button>
          </div>
        }
      />
      <CardBody style={{ padding: 0 }}>
        {viewMode === "daily" ? (
          dailyCollections.length === 0 ? (
            <div style={{ padding: "2rem" }}>
              <EmptyState
                icon={<Calendar size={32} color="var(--color-text-muted)" />}
                title={tl("No Collections in this Period")}
                description={tl("No payment transactions were recorded within the selected date range.")}
              />
            </div>
          ) : (
            <Table>
              <Thead>
                <Tr>
                  <Th>{tl("Payment Date")}</Th>
                  <Th style={{ textAlign: "center" }}>{tl("Transactions")}</Th>
                  <Th style={{ textAlign: "right" }}>{tl("Amount Collected")}</Th>
                </Tr>
              </Thead>
              <Tbody>
                {dailyCollections.map((d) => (
                  <Tr key={d.date}>
                    <Td style={{ fontWeight: 600, color: "var(--color-text)" }}>
                      {d.formatted_date}
                    </Td>
                    <Td style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>
                      {d.payments_count}
                    </Td>
                    <Td style={{ textAlign: "right", fontWeight: 700, color: "#16A34A" }}>
                      {d.formatted_total_collected}
                    </Td>
                  </Tr>
                ))}
                <Tr style={{ backgroundColor: "#F8FAFC", fontWeight: 700, borderTop: "2px solid var(--color-border)" }}>
                  <Td style={{ fontWeight: 800 }}>{tl("Period Total")}</Td>
                  <Td style={{ textAlign: "center" }}>{totalDailyCount}</Td>
                  <Td style={{ textAlign: "right", color: "#16A34A", fontSize: "0.95rem", fontWeight: 800 }}>{tl("Rs.")}{' '}{totalDailyAmt.toLocaleString("en-PK")}
                  </Td>
                </Tr>
              </Tbody>
            </Table>
          )
        ) : monthlyCollections.length === 0 ? (
          <div style={{ padding: "2rem" }}>
            <EmptyState
              icon={<Calendar size={32} color="var(--color-text-muted)" />}
              title={tl("No Monthly History")}
              description={tl("No monthly payment collections found for the selected criteria.")}
            />
          </div>
        ) : (
          <Table>
            <Thead>
              <Tr>
                <Th>{tl("Month & Year")}</Th>
                <Th style={{ textAlign: "center" }}>{tl("Transactions")}</Th>
                <Th style={{ textAlign: "right" }}>{tl("Total Collected")}</Th>
              </Tr>
            </Thead>
            <Tbody>
              {monthlyCollections.map((m) => (
                <Tr key={`${m.year}-${m.month}`}>
                  <Td style={{ fontWeight: 600, color: "var(--color-text)" }}>
                    {m.period_label}
                  </Td>
                  <Td style={{ textAlign: "center", color: "var(--color-text-secondary)" }}>
                    {m.payments_count}
                  </Td>
                  <Td style={{ textAlign: "right", fontWeight: 700, color: "#16A34A" }}>
                    {m.formatted_total_collected}
                  </Td>
                </Tr>
              ))}
              <Tr style={{ backgroundColor: "#F8FAFC", fontWeight: 700, borderTop: "2px solid var(--color-border)" }}>
                <Td style={{ fontWeight: 800 }}>{tl("Total Collections")}</Td>
                <Td style={{ textAlign: "center" }}>{totalMonthlyCount}</Td>
                <Td style={{ textAlign: "right", color: "#16A34A", fontSize: "0.95rem", fontWeight: 800 }}>{tl("Rs.")}{' '}{totalMonthlyAmt.toLocaleString("en-PK")}
                </Td>
              </Tr>
            </Tbody>
          </Table>
        )}
      </CardBody>
    </Card>
  );
};
