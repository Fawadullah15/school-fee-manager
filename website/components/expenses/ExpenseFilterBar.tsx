"use client";

import React from "react";
import { Search, RotateCcw, Calendar, Filter } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ExpenseCategory } from "@/types/expense";
import { AcademicYear } from "@/types/academic";
import { useLanguage } from "@/lib/i18n-context";

export type DatePreset = "all" | "today" | "this_month" | "last_month" | "this_year" | "custom";

interface ExpenseFilterBarProps {
  search: string;
  onSearchChange: (val: string) => void;
  categoryId: string;
  onCategoryChange: (val: string) => void;
  paymentMethod: string;
  onPaymentMethodChange: (val: string) => void;
  academicYearId: string;
  onAcademicYearChange: (val: string) => void;
  datePreset: DatePreset;
  onDatePresetChange: (preset: DatePreset) => void;
  customStartDate: string;
  onCustomStartDateChange: (val: string) => void;
  customEndDate: string;
  onCustomEndDateChange: (val: string) => void;
  categories: ExpenseCategory[];
  academicYears: AcademicYear[];
  onReset: () => void;
}

export const ExpenseFilterBar: React.FC<ExpenseFilterBarProps> = ({
  search,
  onSearchChange,
  categoryId,
  onCategoryChange,
  paymentMethod,
  onPaymentMethodChange,
  academicYearId,
  onAcademicYearChange,
  datePreset,
  onDatePresetChange,
  customStartDate,
  onCustomStartDateChange,
  customEndDate,
  onCustomEndDateChange,
  categories,
  academicYears,
  onReset,
}) => {
  const { tl } = useLanguage();
  const isFiltered =
    Boolean(search) ||
    categoryId !== "all" ||
    paymentMethod !== "All" ||
    academicYearId !== "all" ||
    datePreset !== "this_month" ||
    Boolean(customStartDate) ||
    Boolean(customEndDate);

  return (
    <div
      style={{
        background: "var(--color-surface)",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-md)",
        padding: "1rem 1.25rem",
        marginBottom: "1.25rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.85rem",
      }}
    >
      {/* Top Row: Search & Dropdowns */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "0.75rem",
          alignItems: "center",
        }}
      >
        {/* Search */}
        <div style={{ position: "relative" }}>
          <Search
            size={16}
            style={{
              position: "absolute",
              left: "0.75rem",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--color-text-muted)",
            }}
          />
          <input
            type="text"
            placeholder={tl("Search title, vendor, ref #...")}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            style={{
              width: "100%",
              padding: "0.5rem 0.75rem 0.5rem 2.25rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.875rem",
              backgroundColor: "#FFFFFF",
              color: "var(--color-text)",
            }}
          />
        </div>

        {/* Category Filter */}
        <div>
          <select
            value={categoryId}
            onChange={(e) => onCategoryChange(e.target.value)}
            style={{
              width: "100%",
              padding: "0.5rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.875rem",
              backgroundColor: "#FFFFFF",
              color: "var(--color-text)",
            }}
          >
            <option value="all">{tl("All Categories")}</option>
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Payment Method */}
        <div>
          <select
            value={paymentMethod}
            onChange={(e) => onPaymentMethodChange(e.target.value)}
            style={{
              width: "100%",
              padding: "0.5rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.875rem",
              backgroundColor: "#FFFFFF",
              color: "var(--color-text)",
            }}
          >
            <option value="All">{tl("All Payment Methods")}</option>
            <option value="Cash">{tl("Cash")}</option>
            <option value="Bank Transfer">{tl("Bank Transfer")}</option>
            <option value="Cheque">{tl("Cheque")}</option>
            <option value="Online">{tl("Online")}</option>
            <option value="Other">{tl("Other")}</option>
          </select>
        </div>

        {/* Academic Year */}
        <div>
          <select
            value={academicYearId}
            onChange={(e) => onAcademicYearChange(e.target.value)}
            style={{
              width: "100%",
              padding: "0.5rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.875rem",
              backgroundColor: "#FFFFFF",
              color: "var(--color-text)",
            }}
          >
            <option value="all">{tl("All Academic Years")}</option>
            {academicYears.map((y) => (
              <option key={y.id} value={String(y.id)}>
                {y.name} {y.is_current ? tl("(Current Session)") : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Bottom Row: Date Presets & Custom Range */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.75rem",
          paddingTop: "0.65rem",
          borderTop: "1px dashed var(--color-border)",
        }}
      >
        {/* Date Presets Buttons */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-secondary)", marginRight: "0.25rem" }}>
            {tl("Period:")} </span>
          {[
            { key: "this_month", label: tl("This Month") },
            { key: "last_month", label: tl("Last Month") },
            { key: "this_year", label: tl("This Year") },
            { key: "all", label: tl("All Time") },
            { key: "custom", label: tl("Custom Range") },
          ].map((item) => {
            const isActive = datePreset === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onDatePresetChange(item.key as DatePreset)}
                style={{
                  fontSize: "0.75rem",
                  padding: "0.25rem 0.65rem",
                  borderRadius: "var(--radius-xs)",
                  border: "1px solid",
                  borderColor: isActive ? "var(--color-primary)" : "var(--color-border)",
                  backgroundColor: isActive ? "rgba(37, 99, 235, 0.1)" : "#FFFFFF",
                  color: isActive ? "var(--color-primary)" : "var(--color-text-secondary)",
                  fontWeight: isActive ? 700 : 500,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {tl(item.label)}
              </button>
            );
          })}
        </div>

        {/* Custom Date Range Inputs (when Custom Range selected) */}
        {datePreset === "custom" && (
          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{tl("From:")}</span>
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => onCustomStartDateChange(e.target.value)}
              style={{
                padding: "0.25rem 0.5rem",
                borderRadius: "var(--radius-xs)",
                border: "1px solid var(--color-border)",
                fontSize: "0.8125rem",
                backgroundColor: "#FFFFFF",
                color: "var(--color-text)",
              }}
            />
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{tl("To:")}</span>
            <input
              type="date"
              value={customEndDate}
              onChange={(e) => onCustomEndDateChange(e.target.value)}
              style={{
                padding: "0.25rem 0.5rem",
                borderRadius: "var(--radius-xs)",
                border: "1px solid var(--color-border)",
                fontSize: "0.8125rem",
                backgroundColor: "#FFFFFF",
                color: "var(--color-text)",
              }}
            />
          </div>
        )}

        {/* Reset Button */}
        {isFiltered && (
          <Button
            variant="ghost"
            size="sm"
            icon={<RotateCcw size={13} />}
            onClick={onReset}
            style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}
          >
            {tl("Reset Filters")} </Button>
        )}
      </div>
    </div>
  );
};
