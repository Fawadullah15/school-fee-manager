"use client";

import React from "react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { FeeGenerationPreviewResponse } from "@/types/monthly_fee";
import {
  Users,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  ShieldAlert,
  Coins,
  FileCheck,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface GenerationPreviewCardProps {
  preview: FeeGenerationPreviewResponse;
  onConfirmGenerate: () => void;
  onCancel: () => void;
  isGenerating?: boolean;
}

export const GenerationPreviewCard: React.FC<GenerationPreviewCardProps> = ({
  preview,
  onConfirmGenerate,
  onCancel,
  isGenerating = false,
}) => {
  const { tl , tlf } = useLanguage();
  const hasExceptions = preview.exceptions.length > 0;
  const canGenerate = preview.to_generate > 0;

  return (
    <Card style={{ border: "2px solid var(--color-primary-light, #BFDBFE)" }}>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <FileCheck size={20} color="var(--color-primary)" />
              <span style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--color-text)" }}>
                {tl("Generation Preview:")} {preview.billing_period}
              </span>
            </div>
            <Badge variant="info">
              {tl("Target:")} {preview.target_class}
            </Badge>
          </div>
        }
        subtitle={tl("Review the prospective voucher counts and financial totals before committing records to the ledger.")}
      />

      <CardBody>
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          
          {/* 3 Metric Counts */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "0.875rem" }}>
            
            {/* Eligible */}
            <div
              style={{
                padding: "1rem",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-secondary)",
                  color: "var(--color-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Users size={20} />
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", fontWeight: 500 }}>
                  {tl("Eligible Students")} </div>
                <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {preview.students_eligible}
                </div>
              </div>
            </div>

            {/* Already Generated */}
            <div
              style={{
                padding: "1rem",
                borderRadius: "var(--radius-md)",
                backgroundColor: preview.already_generated > 0 ? "var(--color-surface)" : "var(--color-surface)",
                border: "1px solid var(--color-border)",
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: preview.already_generated > 0 ? "#FEF3C7" : "var(--color-secondary)",
                  color: preview.already_generated > 0 ? "#D97706" : "var(--color-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Clock size={20} />
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", fontWeight: 500 }}>
                  {tl("Already Generated")} </div>
                <div style={{ fontSize: "1.25rem", fontWeight: 700, color: preview.already_generated > 0 ? "#D97706" : "var(--color-text)" }}>
                  {preview.already_generated}  {tl("(Skipped)")} </div>
              </div>
            </div>

            {/* To Generate */}
            <div
              style={{
                padding: "1rem",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-secondary)",
                border: "1px solid var(--color-primary)",
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <div
                style={{
                  width: "40px",
                  height: "40px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-primary)",
                  color: "#FFFFFF",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <CheckCircle2 size={20} />
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-primary)", fontWeight: 600 }}>
                  {tl("To Generate Now")} </div>
                <div style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--color-primary)" }}>
                  {preview.to_generate}  {tl("Vouchers")} </div>
              </div>
            </div>

          </div>

          {/* Financial Breakdown Panel */}
          <div
            style={{
              padding: "1.25rem",
              borderRadius: "var(--radius-md)",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "1.25rem",
            }}
          >
            <div>
              <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 }}>
                {tl("Estimated Current Charges:")} </span>
              <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginTop: "0.25rem" }}>
                {preview.formatted_estimated_current}
              </div>
              <span style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
                {tl("Itemized fee heads minus concessions")} </span>
            </div>

            <div>
              <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 600 }}>
                {tl("Estimated Previous Arrears:")} </span>
              <div style={{ fontSize: "1.25rem", fontWeight: 700, color: preview.estimated_arrears_amount > 0 ? "var(--color-error)" : "var(--color-text)", marginTop: "0.25rem" }}>
                {preview.formatted_estimated_arrears}
              </div>
              <span style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
                {tl("Carried forward from unpaid previous months")} </span>
            </div>

            <div style={{ borderLeft: "2px solid var(--color-border)", paddingLeft: "1.25rem" }}>
              <span style={{ fontSize: "0.75rem", color: "var(--color-primary)", textTransform: "uppercase", letterSpacing: "0.05em", fontWeight: 700 }}>
                {tl("Total Estimated Payable:")} </span>
              <div style={{ fontSize: "1.45rem", fontWeight: 800, color: "var(--color-primary)", marginTop: "0.25rem" }}>
                {preview.formatted_estimated_total}
              </div>
              <span style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>{tl("Net total across all")}{' '}{preview.to_generate}  {tl("vouchers")} </span>
            </div>
          </div>

          {/* Exceptions Report Table (if any) */}
          {hasExceptions && (
            <div
              style={{
                borderRadius: "var(--radius-md)",
                backgroundColor: "#FEF2F2",
                border: "1px solid #FECACA",
                padding: "1rem 1.25rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "#DC2626", marginBottom: "0.5rem" }}>
                <AlertTriangle size={16} />
                <strong style={{ fontSize: "0.875rem" }}>
                  {preview.exceptions.length}  {tl("Student Exception")}{preview.exceptions.length > 1 ? "s" : ""}  {tl("Flagged")} </strong>
              </div>
              <p style={{ fontSize: "0.78125rem", color: "#7F1D1D", margin: 0, marginBottom: "0.75rem" }}>
                {tl("These students will not receive vouchers because their class does not have an active fee schedule for this period. You can configure fee structures in the Fees section.")} </p>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", maxHeight: "140px", overflowY: "auto" }}>
                {preview.exceptions.map((exc) => (
                  <div
                    key={exc.student_id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      backgroundColor: "#FFFFFF",
                      padding: "0.4rem 0.75rem",
                      borderRadius: "var(--radius-xs)",
                      fontSize: "0.775rem",
                      border: "1px solid #FCA5A5",
                    }}
                  >
                    <span>
                      <strong>{exc.student_name}</strong> ({exc.student_id_code} • {exc.class_name})
                    </span>
                    <span style={{ color: "#DC2626" }}>{exc.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Bar */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: "0.75rem",
              borderTop: "1px solid var(--color-border)",
            }}
          >
            <Button variant="outline" size="md" onClick={onCancel} disabled={isGenerating}>
              {tl("Cancel / Close Preview")} </Button>

            <Button
              variant="primary"
              size="md"
              icon={<ArrowRight size={16} />}
              onClick={onConfirmGenerate}
              disabled={!canGenerate}
              isLoading={isGenerating}
            >
              {canGenerate
                ? tlf("Generate {0} Monthly Fee Vouchers", preview.to_generate)
                : tl("All Students Already Generated")}
            </Button>
          </div>

        </div>
      </CardBody>
    </Card>
  );
};
