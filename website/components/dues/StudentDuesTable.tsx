"use client";

import React from "react";
import { useLanguage } from "@/lib/i18n-context";
import { StudentDuesItem, DuesFilterParams } from "@/types/dues";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/lib/auth-context";
import {
  Search,
  Filter,
  CreditCard,
  Eye,
  ChevronLeft,
  ChevronRight,
  Clock,
  User,
  CheckCircle2,
} from "lucide-react";

export interface StudentDuesTableProps {
  students: StudentDuesItem[];
  total: number;
  page: number;
  totalPages: number;
  availableClasses: string[];
  filters: DuesFilterParams;
  onFilterChange: (filters: DuesFilterParams) => void;
  onViewDetails: (student: StudentDuesItem) => void;
  onRecordPayment: (student: StudentDuesItem) => void;
  isLoading?: boolean;
}

const AGING_BADGE_VARIANTS: Record<string, "success" | "info" | "warning" | "error" | "neutral"> = {
  Current: "success",
  "1–30 Days": "info",
  "31–60 Days": "warning",
  "61–90 Days": "warning",
  "90+ Days": "error",
};

export const StudentDuesTable: React.FC<StudentDuesTableProps> = ({
  students,
  total,
  page,
  totalPages,
  availableClasses,
  filters,
  onFilterChange,
  onViewDetails,
  onRecordPayment,
  isLoading = false,
}) => {
  const { canCollectPayment } = useAuth();
  const { t } = useLanguage();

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
      {/* 1. Filter Toolbar */}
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
            placeholder={t("searchDuesPlaceholder")}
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

        {/* Dropdown Filters */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem" }}>
          {/* Class Filter */}
          <select
            value={filters.class_name || "All"}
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
            <option value="All">{t("allClasses")}</option>
            {availableClasses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {/* Aging Filter */}
          <select
            value={filters.aging_bracket || "All"}
            onChange={(e) => onFilterChange({ ...filters, aging_bracket: e.target.value, page: 1 })}
            style={{
              padding: "0.45rem 0.65rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
              cursor: "pointer",
            }}
          >
            <option value="All">{t("allAgingBrackets")}</option>
            <option value="Current">{t("currentNotOverdue")}</option>
            <option value="1–30 Days">1–30 Days Overdue</option>
            <option value="31–60 Days">31–60 Days Overdue</option>
            <option value="61–90 Days">61–90 Days Overdue</option>
            <option value="90+ Days">90+ Days Overdue</option>
          </select>

          {/* Status Filter */}
          <select
            value={filters.status || "All"}
            onChange={(e) => onFilterChange({ ...filters, status: e.target.value, page: 1 })}
            style={{
              padding: "0.45rem 0.65rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
              cursor: "pointer",
            }}
          >
            <option value="All">{t("allStatuses")}</option>
            <option value="Active">{t("activeStudents")}</option>
            <option value="Inactive">{t("inactiveLeft")}</option>
          </select>

          {/* Sort By */}
          <select
            value={filters.sort_by || "highest_outstanding"}
            onChange={(e) => onFilterChange({ ...filters, sort_by: e.target.value as any, page: 1 })}
            style={{
              padding: "0.45rem 0.65rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
              cursor: "pointer",
            }}
          >
            <option value="highest_outstanding">{t("highestDuesFirst")}</option>
            <option value="lowest_outstanding">{t("lowestDuesFirst")}</option>
            <option value="oldest_due">{t("oldestDueFirst")}</option>
            <option value="name">{t("studentNameAz")}</option>
          </select>
        </div>
      </div>

      {/* 2. Table Canvas */}
      {isLoading && students.length === 0 ? (
        <div style={{ padding: "1.5rem" }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} style={{ marginBottom: "0.75rem" }}>
              <Skeleton height="32px" />
            </div>
          ))}
        </div>
      ) : !isLoading && students.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 size={36} color="var(--color-success)" />}
          title="No Outstanding Dues Found"
          description="All matching student fee accounts are fully settled or no students match your filters."
        />
      ) : (
        <div
          style={{
            opacity: isLoading ? 0.65 : 1,
            transition: "opacity 0.15s ease",
          }}
        >
          <Table>
            <Thead>
              <Tr>
              <Th>{t("studentAndId")}</Th>
              <Th>{t("classLabel")}</Th>
              <Th style={{ textAlign: "right" }}>{t("totalBilled")}</Th>
              <Th style={{ textAlign: "right" }}>{t("totalPaid")}</Th>
              <Th style={{ textAlign: "right" }}>{t("outstandingDues")}</Th>
              <Th>{t("oldestDue")}</Th>
              <Th>{t("aging")}</Th>
              <Th style={{ textAlign: "right" }}>{t("actions")}</Th>
            </Tr>
          </Thead>
          <Tbody>
            {students.map((s) => {
              const badgeVariant = AGING_BADGE_VARIANTS[s.aging_bracket] || "neutral";

              return (
                <Tr key={s.student_id}>
                  {/* Student */}
                  <Td>
                    <div>
                      <div style={{ fontWeight: 600, color: "var(--color-text)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
                        <span>{s.student_name}</span>
                        {s.status === "Inactive" && (
                          <span style={{ fontSize: "0.65rem", padding: "0.1rem 0.35rem", borderRadius: "3px", backgroundColor: "#FEF2F2", color: "#DC2626", fontWeight: 700 }}>
                            Inactive
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.725rem", color: "var(--color-text-secondary)" }}>
                        {s.student_id_code} • Father: {s.father_name}
                      </div>
                    </div>
                  </Td>

                  {/* Class */}
                  <Td>
                    <Badge variant="neutral">{s.class_name}</Badge>
                  </Td>

                  {/* Total Billed */}
                  <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                    {s.formatted_total_charges}
                  </Td>

                  {/* Total Paid */}
                  <Td style={{ textAlign: "right", color: "#16A34A", fontWeight: 500 }}>
                    {s.formatted_total_paid}
                  </Td>

                  {/* Outstanding */}
                  <Td style={{ textAlign: "right" }}>
                    <strong style={{ color: "#DC2626", fontSize: "0.95rem" }}>
                      {s.formatted_total_outstanding}
                    </strong>
                  </Td>

                  {/* Oldest Due */}
                  <Td>
                    <div style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
                      {s.oldest_due_date || "—"}
                    </div>
                    {s.oldest_billing_period && (
                      <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
                        {s.oldest_billing_period}
                      </div>
                    )}
                  </Td>

                  {/* Aging */}
                  <Td>
                    <Badge variant={badgeVariant}>
                      <Clock size={11} style={{ marginRight: "3px" }} />
                      {s.aging_bracket} ({s.age_in_days}d)
                    </Badge>
                  </Td>

                  {/* Actions */}
                  <Td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                      <button
                        onClick={() => onViewDetails(s)}
                        title="View Unpaid Vouchers"
                        style={{
                          padding: "0.3rem 0.55rem",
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
                        <Eye size={12} />
                        <span>{t("details")}</span>
                      </button>

                      {canCollectPayment && (
                        <button
                          onClick={() => onRecordPayment(s)}
                          title="Record Payment"
                          style={{
                            padding: "0.3rem 0.65rem",
                            borderRadius: "var(--radius-xs)",
                            backgroundColor: "var(--color-primary)",
                            color: "#FFFFFF",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.25rem",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                          }}
                        >
                          <CreditCard size={12} />
                          <span>{t("pay")}</span>
                        </button>
                      )}
                    </div>
                  </Td>

                </Tr>
              );
            })}
          </Tbody>
        </Table>
        </div>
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
            Showing page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} total students)
          </span>

          <div style={{ display: "flex", gap: "0.35rem" }}>
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronLeft size={14} />}
              disabled={page <= 1 || isLoading}
              onClick={() => onFilterChange({ ...filters, page: page - 1 })}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronRight size={14} />}
              disabled={page >= totalPages || isLoading}
              onClick={() => onFilterChange({ ...filters, page: page + 1 })}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
