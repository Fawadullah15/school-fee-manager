"use client";

import React from "react";
import { AgingBracketItem } from "@/types/dues";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Clock } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface AgingBreakdownCardProps {
  agingItems: AgingBracketItem[];
  selectedBracket?: string;
  onSelectBracket?: (bracketLabel: string) => void;
}

const BRACKET_COLORS: Record<string, { bg: string; text: string; bar: string; border: string }> = {
  current: { bg: "#F0FDF4", text: "#16A34A", bar: "#22C55E", border: "#BBF7D0" },
  "1_30": { bg: "#F0F9FF", text: "#0284C7", bar: "#0EA5E9", border: "#BAE6FD" },
  "31_60": { bg: "#FFFBEB", text: "#D97706", bar: "#F59E0B", border: "#FDE68A" },
  "61_90": { bg: "#FFF7ED", text: "#EA580C", bar: "#F97316", border: "#FED7AA" },
  "90_plus": { bg: "#FEF2F2", text: "#DC2626", bar: "#EF4444", border: "#FECACA" },
};

export const AgingBreakdownCard: React.FC<AgingBreakdownCardProps> = ({
  agingItems,
  selectedBracket,
  onSelectBracket,
}) => {
  const { tl } = useLanguage();
  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Clock size={16} color="var(--color-primary)" />
            <span style={{ fontSize: "0.95rem", fontWeight: 700 }}>
              {tl("Overdue Aging Distribution")} </span>
          </div>
        }
        subtitle={tl("Outstanding balances grouped by original fee due date")}
      />
      <CardBody>
        {/* Visual Multi-Segment Bar */}
        <div
          style={{
            height: "12px",
            width: "100%",
            borderRadius: "6px",
            backgroundColor: "#F1F5F9",
            overflow: "hidden",
            display: "flex",
            marginBottom: "1.25rem",
          }}
        >
          {agingItems.map((item) => {
            const colors = BRACKET_COLORS[item.bracket_key] || { bar: "#94A3B8" };
            if (item.percentage <= 0) return null;
            return (
              <div
                key={item.bracket_key}
                style={{
                  width: `${item.percentage}%`,
                  backgroundColor: colors.bar,
                  height: "100%",
                  transition: "width 0.3s ease",
                }}
                title={`${item.bracket_label}: ${item.formatted_amount} (${item.percentage}%)`}
              />
            );
          })}
        </div>

        {/* 5 Bracket Cards Grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: "0.75rem",
          }}
        >
          {agingItems.map((item) => {
            const colors = BRACKET_COLORS[item.bracket_key] || {
              bg: "#F8FAFC",
              text: "#0F172A",
              border: "#E2E8F0",
            };
            const isSelected = selectedBracket === item.bracket_label;

            return (
              <div
                key={item.bracket_key}
                onClick={() => onSelectBracket && onSelectBracket(item.bracket_label)}
                style={{
                  padding: "0.75rem 0.85rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: colors.bg,
                  border: `1px solid ${isSelected ? colors.text : colors.border}`,
                  boxShadow: isSelected ? "0 0 0 2px rgba(37, 99, 235, 0.2)" : "none",
                  cursor: onSelectBracket ? "pointer" : "default",
                  transition: "all 0.15s ease",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "0.75rem", fontWeight: 700, color: colors.text }}>
                    {item.bracket_label}
                  </span>
                  <span style={{ fontSize: "0.7rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
                    {item.percentage}%
                  </span>
                </div>
                <div style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--color-text)", marginTop: "0.35rem" }}>
                  {item.formatted_amount}
                </div>
                <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {item.student_count} {item.student_count === 1 ? tl("student") : tl("students")}
                </div>
              </div>
            );
          })}
        </div>
      </CardBody>
    </Card>
  );
};
