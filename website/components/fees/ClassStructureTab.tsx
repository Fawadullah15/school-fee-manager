"use client";

import React from "react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import { FeeStructure } from "@/types/fee_structure";
import { formatDate } from "@/lib/formatters";
import { Plus, Edit2, Power, Layers, Calendar, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface ClassStructureTabProps {
  structures: FeeStructure[];
  selectedClass: string;
  onClassChange: (className: string) => void;
  availableClasses: string[];
  isLoading?: boolean;
  onCreateStructure: () => void;
  onEditStructure: (struct: FeeStructure) => void;
  onToggleStatus: (struct: FeeStructure) => void;
}

export const ClassStructureTab: React.FC<ClassStructureTabProps> = ({
  structures,
  selectedClass,
  onClassChange,
  availableClasses,
  isLoading = false,
  onCreateStructure,
  onEditStructure,
  onToggleStatus,
}) => {
  const { tl } = useLanguage();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      
      {/* Top Filter & Action Bar */}
      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-md)",
          padding: "1rem 1.25rem",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
          boxShadow: "var(--shadow-xs)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flex: 1, minWidth: "220px" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", whiteSpace: "nowrap" }}>
            {tl("Filter by Class:")} </span>
          <div style={{ width: "180px" }}>
            <Select
              value={selectedClass}
              onChange={(e) => onClassChange(e.target.value)}
              options={[
                { value: "All", label: tl("All Classes") },
                ...availableClasses.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
        </div>

        <Button variant="primary" size="md" icon={<Plus size={16} />} onClick={onCreateStructure}>
          {tl("+ Create Class Fee Structure")} </Button>
      </div>

      {/* Content / Skeletons / Empty */}
      {isLoading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "1rem" }}>
          <Skeleton height="220px" />
          <Skeleton height="220px" />
        </div>
      ) : structures.length === 0 ? (
        <div style={{ padding: "3rem 1rem" }}>
          <EmptyState
            icon={<Layers size={28} />}
            title={tl("No fee structure configured for this class")}
            description={tl("Create a class fee schedule specifying tuition, exam, transport, and lab fee amounts.")}
            action={
              <Button variant="primary" size="sm" onClick={onCreateStructure}>
                {tl("+ Create Class Fee Structure")} </Button>
            }
          />
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "1.25rem" }}>
          {structures.map((struct) => (
            <Card key={struct.id} style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
              <div>
                
                {/* Header */}
                <CardHeader
                  title={
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--color-text)" }}>
                        {struct.class_name}
                      </span>
                      <Badge variant={struct.is_active ? "success" : "neutral"}>
                        {struct.is_active ? tl("Active Schedule") : tl("Archived")}
                      </Badge>
                    </div>
                  }
                  subtitle={struct.name}
                />

                {/* Body Item Breakdown */}
                <CardBody style={{ paddingTop: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.875rem" }}>
                    <Calendar size={13} />
                    <span>{tl("Effective:")} {formatDate(struct.effective_from)} {struct.effective_to ? `to ${formatDate(struct.effective_to)}` : tl("(Ongoing)")}</span>
                  </div>

                  <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", overflow: "hidden", marginBottom: "0.875rem" }}>
                    {struct.items.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "0.45rem 0.75rem",
                          borderBottom: idx < struct.items.length - 1 ? "1px solid var(--color-border)" : "none",
                          backgroundColor: idx % 2 === 0 ? "#FFFFFF" : "var(--color-surface)",
                          fontSize: "0.8125rem",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                          <span style={{ color: "var(--color-text)" }}>{item.fee_head_name}</span>
                          <span style={{ fontSize: "0.65rem", color: "var(--color-text-muted)" }}>({item.fee_type})</span>
                        </div>
                        <strong style={{ color: "var(--color-text)" }}>{item.formatted_amount}</strong>
                      </div>
                    ))}
                  </div>

                  {/* Recurring Total Box */}
                  <div
                    style={{
                      padding: "0.65rem 0.875rem",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--color-secondary)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-primary)" }}>
                      {tl("Monthly Recurring Total:")} </span>
                    <strong style={{ fontSize: "1rem", color: "var(--color-primary)" }}>
                      {struct.formatted_total_recurring}
                    </strong>
                  </div>
                </CardBody>
              </div>

              {/* Footer Actions */}
              <div
                style={{
                  padding: "0.75rem 1.25rem",
                  borderTop: "1px solid var(--color-border)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                  gap: "0.5rem",
                  backgroundColor: "#FFFFFF",
                }}
              >
                <Button
                  variant="outline"
                  size="sm"
                  icon={<Power size={13} />}
                  onClick={() => onToggleStatus(struct)}
                >
                  {struct.is_active ? tl("Mark Inactive") : tl("Reactivate")}
                </Button>

                <Button
                  variant="primary"
                  size="sm"
                  icon={<Edit2 size={13} />}
                  onClick={() => onEditStructure(struct)}
                >
                  {tl("Edit Structure")} </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

    </div>
  );
};
