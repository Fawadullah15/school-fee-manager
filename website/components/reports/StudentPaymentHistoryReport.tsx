"use client";

import React from "react";
import { StudentPaymentHistoryItem, StudentPaymentHistoryFilterParams } from "@/types/reports";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  Search,
  Printer,
  ChevronLeft,
  ChevronRight,
  Receipt,
  RotateCcw,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface StudentPaymentHistoryReportProps {
  items: StudentPaymentHistoryItem[];
  total: number;
  page: number;
  totalPages: number;
  totalAmount: string;
  filters: StudentPaymentHistoryFilterParams;
  availableClasses: string[];
  onFilterChange: (filters: StudentPaymentHistoryFilterParams) => void;
  onViewReceipt: (paymentId: number) => void;
  isLoading?: boolean;
}

export const StudentPaymentHistoryReport: React.FC<StudentPaymentHistoryReportProps> = ({
  items,
  total,
  page,
  totalPages,
  totalAmount,
  filters,
  availableClasses,
  onFilterChange,
  onViewReceipt,
  isLoading = false,
}) => {
  const { tl , tlf } = useLanguage();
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
      {/* 1. Filter Bar */}
      <div
        style={{
          padding: "1rem 1.25rem",
          borderBottom: "1px solid var(--color-border)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.75rem",
          backgroundColor: "#F8FAFC",
        }}
      >
        {/* Search */}
        <div style={{ position: "relative", minWidth: "240px", flex: "1 1 240px", maxWidth: "340px" }}>
          <Search
            size={16}
            style={{
              position: "absolute",
              left: "10px",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--color-text-secondary)",
            }}
          />
          <input
            type="text"
            placeholder={tl("Search student, roll #, receipt...")}
            value={filters.search || ""}
            onChange={(e) => onFilterChange({ ...filters, search: e.target.value, page: 1 })}
            style={{
              width: "100%",
              padding: "0.45rem 0.75rem 0.45rem 2rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
            }}
          />
        </div>

        {/* Dropdowns */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem" }}>
          {/* Class Filter */}
          <select
            value={filters.class_name || tl("All")}
            onChange={(e) => onFilterChange({ ...filters, class_name: e.target.value, page: 1 })}
            style={{
              padding: "0.45rem 0.65rem",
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

      {/* 2. Table Canvas */}
      {isLoading ? (
        <div style={{ padding: "1.5rem" }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} style={{ marginBottom: "0.75rem" }}>
              <Skeleton height="36px" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Receipt size={36} color="var(--color-text-muted)" />}
          title={filters.search ? tl("No Payment Records Found") : tl("No Payment History Found")}
          description={
            filters.search
              ? tlf("No transaction records found matching \"{0}\".", filters.search)
              : tl("No transaction records match your search query and filters.")
          }
        />

      ) : (
        <Table>
          <Thead>
            <Tr>
              <Th>{tl("Date")}</Th>
              <Th>{tl("Receipt #")}</Th>
              <Th>{tl("Student & ID")}</Th>
              <Th>{tl("Class")}</Th>
              <Th style={{ textAlign: "right" }}>{tl("Amount")}</Th>
              <Th style={{ textAlign: "center" }}>{tl("Status")}</Th>
              <Th style={{ textAlign: "right" }}>{tl("Action")}</Th>
            </Tr>
          </Thead>
          <Tbody>
            {items.map((item) => (
              <Tr key={item.payment_id}>
                <Td style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
                  {item.payment_date}
                </Td>
                <Td>
                  <code style={{ fontSize: "0.78125rem", fontWeight: 700, color: "var(--color-primary)" }}>
                    {item.receipt_number}
                  </code>
                </Td>
                <Td>
                  <div style={{ fontWeight: 600, color: "var(--color-text)" }}>
                    {item.student_name}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                    {item.student_id_code}  {tl("• Father:")} {item.father_name}
                  </div>
                </Td>
                <Td>
                  <Badge variant="neutral">{item.class_name}</Badge>
                </Td>
                <Td style={{ textAlign: "right", fontWeight: 700, color: item.is_reversed ? "var(--color-text-muted)" : "#16A34A" }}>
                  {item.formatted_amount}
                </Td>
                <Td style={{ textAlign: "center" }}>
                  {item.is_reversed ? (
                    <Badge variant="error">{tl("Reversed")}</Badge>
                  ) : (
                    <Badge variant="success">{tl("Valid")}</Badge>
                  )}
                </Td>
                <Td style={{ textAlign: "right" }}>
                  <button
                    onClick={() => onViewReceipt(item.payment_id)}
                    title={tl("Reprint Receipt")}
                    style={{
                      padding: "0.3rem 0.6rem",
                      borderRadius: "var(--radius-xs)",
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                      color: "var(--color-text-secondary)",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.25rem",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                    }}
                  >
                    <Printer size={12} />
                    <span>{tl("Receipt")}</span>
                  </button>
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      )}

      {/* 3. Pagination */}
      {totalPages > 1 && (
        <div
          style={{
            padding: "0.75rem 1.25rem",
            borderTop: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "0.8125rem",
            backgroundColor: "#F8FAFC",
          }}
        >
          <span style={{ color: "var(--color-text-secondary)" }}>
            {tl("Showing page")} <strong>{page}</strong>  {tl("of")} <strong>{totalPages}</strong> ({total}{' '}{tl("transactions)")}</span>

          <div style={{ display: "flex", gap: "0.35rem" }}>
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronLeft size={14} />}
              disabled={page <= 1 || isLoading}
              onClick={() => onFilterChange({ ...filters, page: page - 1 })}
            >
              {tl("Previous")} </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronRight size={14} />}
              disabled={page >= totalPages || isLoading}
              onClick={() => onFilterChange({ ...filters, page: page + 1 })}
            >
              {tl("Next")} </Button>
          </div>
        </div>
      )}
    </div>
  );
};
