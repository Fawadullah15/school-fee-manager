"use client";

import React from "react";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import { FeeHead } from "@/types/fee_structure";
import { Plus, Edit2, Power, Layers } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface FeeHeadsTabProps {
  feeHeads: FeeHead[];
  isLoading?: boolean;
  onAddHead: () => void;
  onEditHead: (head: FeeHead) => void;
  onToggleStatus: (head: FeeHead) => void;
}

export const FeeHeadsTab: React.FC<FeeHeadsTabProps> = ({
  feeHeads,
  isLoading = false,
  onAddHead,
  onEditHead,
  onToggleStatus,
}) => {
  const { tl } = useLanguage();
  const getTypeBadgeVariant = (type: string) => {
    switch (type) {
      case "Recurring":
        return "info";
      case "One-Time":
        return "warning";
      case "Optional":
        return "neutral";
      default:
        return "neutral";
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      
      {/* Top Action Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h3 style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
            {tl("Fee Heads Directory")} </h3>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: 0, marginTop: "2px" }}>
            {tl("Configurable fee categories used to compose class-wise fee structures.")} </p>
        </div>

        <Button variant="primary" size="md" icon={<Plus size={16} />} onClick={onAddHead}>
          {tl("+ Add Fee Head")} </Button>
      </div>

      {/* Table / Skeleton / Empty */}
      {isLoading ? (
        <div style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <Skeleton height="36px" />
          <Skeleton height="40px" />
          <Skeleton height="40px" />
          <Skeleton height="40px" />
        </div>
      ) : feeHeads.length === 0 ? (
        <div style={{ padding: "3rem 1rem" }}>
          <EmptyState
            icon={<Layers size={28} />}
            title={tl("No fee heads configured yet")}
            description={tl("Create fee heads such as Tuition Fee, Exam Fee, Transport, or Lab Charges to build class fee structures.")}
            action={
              <Button variant="primary" size="sm" onClick={onAddHead}>
                {tl("+ Add Fee Head")} </Button>
            }
          />
        </div>
      ) : (
        <div style={{ width: "100%", overflowX: "auto" }}>
          <Table>
            <Thead>
              <Tr>
                <Th>{tl("Fee Head Name")}</Th>
                <Th>{tl("Classification")}</Th>
                <Th>{tl("Default Standard Amount")}</Th>
                <Th>{tl("Description")}</Th>
                <Th>{tl("Status")}</Th>
                <Th style={{ textAlign: "right" }}>{tl("Actions")}</Th>
              </Tr>
            </Thead>
            <Tbody>
              {feeHeads.map((head) => (
                <Tr key={head.id}>
                  
                  {/* Name */}
                  <Td>
                    <strong style={{ color: "var(--color-text)", fontSize: "0.875rem" }}>
                      {head.name}
                    </strong>
                  </Td>

                  {/* Type */}
                  <Td>
                    <Badge variant={getTypeBadgeVariant(head.fee_type)}>
                      {head.fee_type}
                    </Badge>
                  </Td>

                  {/* Default Amount */}
                  <Td>
                    <strong style={{ color: "var(--color-text)", fontSize: "0.875rem" }}>
                      {head.formatted_default_amount}
                    </strong>
                  </Td>

                  {/* Description */}
                  <Td style={{ color: "var(--color-text-secondary)", fontSize: "0.8125rem" }}>
                    {head.description || "—"}
                  </Td>

                  {/* Status */}
                  <Td>
                    <Badge variant={head.is_active ? "success" : "neutral"}>
                      {head.is_active ? tl("Active") : tl("Inactive")}
                    </Badge>
                  </Td>

                  {/* Actions */}
                  <Td style={{ textAlign: "right" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "0.35rem" }}>
                      <button
                        onClick={() => onEditHead(head)}
                        title={tl("Edit Fee Head")}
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
                        onClick={() => onToggleStatus(head)}
                        title={head.is_active ? tl("Deactivate Fee Head") : tl("Reactivate Fee Head")}
                        style={{
                          padding: "0.35rem",
                          borderRadius: "var(--radius-xs)",
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-border)",
                          color: head.is_active ? "var(--color-warning)" : "var(--color-success)",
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
