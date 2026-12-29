"use client";

import React from "react";
import { FinancialReportFilterParams } from "@/types/reports";
import { Button } from "@/components/ui/Button";
import { Calendar, Filter, RotateCcw, RefreshCw } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface ReportsFilterBarProps {
  filters: FinancialReportFilterParams;
  availableClasses: string[];
  onFilterChange: (filters: FinancialReportFilterParams) => void;
  onRefresh: () => void;
  isLoading?: boolean;
}

const PRESETS = [
  { id: "today", label: "Today" },
  { id: "this_week", label: "This Week" },
  { id: "this_month", label: "This Month" },
  { id: "last_month", label: "Last Month" },
  { id: "this_year", label: "This Year" },
  { id: "custom", label: "Custom Range" },
];

export const ReportsFilterBar: React.FC<ReportsFilterBarProps> = ({
  filters,
  availableClasses,
  onFilterChange,
  onRefresh,
  isLoading = false,
}) => {
  const { tl } = useLanguage();
  const isCustom = filters.preset === "custom";

  return (
    <div
      style={{
        backgroundColor: "#FFFFFF",
        borderRadius: "var(--radius-md)",
        border: "1px solid var(--color-border)",
        padding: "1rem 1.25rem",
        boxShadow: "var(--shadow-xs)",
        display: "flex",
        flexDirection: "column",
        gap: "0.875rem",
      }}
    >
      {/* 1. Date Preset Pills */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-secondary)", marginRight: "0.35rem", display: "flex", alignItems: "center", gap: "4px" }}>
            <Calendar size={14} />  {tl("Period:")} </span>

          {PRESETS.map((p) => {
            const active = (filters.preset || "this_month") === p.id;
            return (
              <button
                key={p.id}
                onClick={() => onFilterChange({ ...filters, preset: p.id })}
                style={{
                  padding: "0.35rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  fontSize: "0.8125rem",
                  fontWeight: active ? 700 : 500,
                  backgroundColor: active ? "var(--color-primary)" : "#F1F5F9",
                  color: active ? "#FFFFFF" : "var(--color-text)",
                  border: active ? "1px solid var(--color-primary)" : "1px solid var(--color-border)",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {tl(String(p.label ?? ""))}
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: "0.35rem" }}>
          <Button
            variant="outline"
            size="sm"
            icon={<RotateCcw size={13} />}
            onClick={() => onFilterChange({ preset: "this_month", class_name: "All" })}
          >
            {tl("Reset")} </Button>

          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw size={13} />}
            disabled={isLoading}
            onClick={onRefresh}
          >
            {tl("Refresh")} </Button>
        </div>
      </div>

      {/* 2. Secondary Dropdowns & Custom Date Range Input */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
          paddingTop: "0.75rem",
          borderTop: "1px solid #F1F5F9",
        }}
      >
        {isCustom && (
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <label style={{ fontSize: "0.78125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
              {tl("From:")} </label>
            <input
              type="date"
              value={filters.date_from || ""}
              onChange={(e) => onFilterChange({ ...filters, date_from: e.target.value })}
              style={{
                padding: "0.35rem 0.6rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                fontSize: "0.8125rem",
              }}
            />

            <label style={{ fontSize: "0.78125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
              {tl("To:")} </label>
            <input
              type="date"
              value={filters.date_to || ""}
              onChange={(e) => onFilterChange({ ...filters, date_to: e.target.value })}
              style={{
                padding: "0.35rem 0.6rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                fontSize: "0.8125rem",
              }}
            />
          </div>
        )}

        {/* Class Filter */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
          <label style={{ fontSize: "0.78125rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
            {tl("Class:")} </label>
          <select
            value={filters.class_name || tl("All")}
            onChange={(e) => onFilterChange({ ...filters, class_name: e.target.value })}
            style={{
              padding: "0.35rem 0.65rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
              cursor: "pointer",
            }}
          >
            <option value="All">{tl("All Classes")}</option>
            {availableClasses.map((c) => (
              <option key={c} value={c}>
                {tl(String(c ?? ""))}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};
