"use client";

import React from "react";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import { StudentConcession } from "@/types/fee_structure";
import { formatDate } from "@/lib/formatters";
import { Plus, Edit2, Power, Tag } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface ConcessionsTabProps {
  concessions: StudentConcession[];
  isLoading?: boolean;
  onAddConcession: () => void;
  onEditConcession: (conc: StudentConcession) => void;
  onToggleStatus: (conc: StudentConcession) => void;
}

export const ConcessionsTab: React.FC<ConcessionsTabProps> = ({
  concessions,
  isLoading = false,
  onAddConcession,
  onEditConcession,
  onToggleStatus,
}) => {
  const { tl } = useLanguage();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      
      {/* Top Action Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h3 style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
            {tl("Student Fee Concessions & Scholarships")} </h3>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: 0, marginTop: "2px" }}>
            {tl("Individual student discount rules applied to tuition and other fee heads.")} </p>
        </div>

        <Button variant="primary" size="md" icon={<Plus size={16} />} onClick={onAddConcession}>
          {tl("+ Grant Concession")} </Button>
      </div>

      {/* Table / Skeleton / Empty */}
      {isLoading ? (
        <div style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <Skeleton height="36px" />
          <Skeleton height="40px" />
          <Skeleton height="40px" />
        </div>
      ) : concessions.length === 0 ? (
        <div style={{ padding: "3rem 1rem" }}>
          <EmptyState
            icon={<Tag size={28} />}
            title={tl("No student concessions granted yet")}
            description={tl("Grant percentage or fixed-amount fee discounts for scholarships, siblings, or staff children.")}
            action={
              <Button variant="primary" size="sm" onClick={onAddConcession}>
                {tl("+ Grant First Concession")} </Button>
            }
          />
        </div>
      ) : (
        <div style={{ width: "100%", overflowX: "auto" }}>
          <Table>
            <Thead>
              <Tr>
                <Th>{tl("Student")}</Th>
                <Th>{tl("Class")}</Th>
                <Th>{tl("Applicable Fee Head")}</Th>
                <Th>{tl("Discount Value")}</Th>
                <Th>{tl("Validity Period")}</Th>
                <Th>{tl("Reason / Remarks")}</Th>
                <Th>{tl("Status")}</Th>
                <Th style={{ textAlign: "right" }}>{tl("Actions")}</Th>
              </Tr>
            </Thead>
            <Tbody>
              {concessions.map((conc) => (
                <Tr key={conc.id}>
                  
                  {/* Student Name & ID */}
                  <Td>
                    <strong style={{ color: "var(--color-text)", fontSize: "0.875rem" }}>
                      {conc.student_name}
                    </strong>
                    <div style={{ fontSize: "0.725rem", color: "var(--color-text-secondary)" }}>
                      <code>{conc.student_id_code}</code>
                    </div>
                  </Td>

                  {/* Class */}
                  <Td style={{ color: "var(--color-text)", fontSize: "0.8125rem" }}>
                    {conc.student_class}
                  </Td>

                  {/* Fee Head */}
                  <Td>
                    <span style={{ fontWeight: 600, color: "var(--color-primary)", fontSize: "0.8125rem" }}>
                      {conc.fee_head_name}
                    </span>
                  </Td>

                  {/* Value Badge */}
                  <Td>
                    <Badge variant="success">
                      {conc.formatted_value} ({conc.concession_type})
                    </Badge>
                  </Td>

                  {/* Validity */}
                  <Td style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                    {formatDate(conc.effective_from)} {conc.effective_to ? `to ${formatDate(conc.effective_to)}` : tl("(Ongoing)")}
                  </Td>

                  {/* Reason */}
                  <Td style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                    {conc.reason || "—"}
                  </Td>

                  {/* Status */}
                  <Td>
                    <Badge variant={conc.is_active ? "success" : "neutral"}>
                      {conc.is_active ? tl("Active") : tl("Inactive")}
                    </Badge>
                  </Td>

                  {/* Actions */}
                  <Td style={{ textAlign: "right" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "0.35rem" }}>
                      <button
                        onClick={() => onEditConcession(conc)}
                        title={tl("Edit Concession")}
                        style={{
                          padding: "0.35rem",
                          borderRadius: "var(--radius-xs)",
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-border)",
                          color: "var(--color-text-secondary)",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.color = "var(--color-primary)")}
                        onMouseLeave={(e) => (e.currentTarget.style.color = "var(--color-text-secondary)")}
                      >
                        <Edit2 size={14} />
                      </button>

                      <button
                        onClick={() => onToggleStatus(conc)}
                        title={conc.is_active ? tl("Deactivate Concession") : tl("Reactivate Concession")}
                        style={{
                          padding: "0.35rem",
                          borderRadius: "var(--radius-xs)",
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-border)",
                          color: conc.is_active ? "var(--color-warning)" : "var(--color-success)",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Power size={14} />
                      </button>
                    </div>
                  </Td>

                </Tr>
              ))}
            </Tbody>
          </Table>
        </div>
      )}

    </div>
  );
};
