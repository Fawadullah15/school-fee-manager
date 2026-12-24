"use client";

import React, { useState, useEffect } from "react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import { getLateFeeSettings, updateLateFeeSettings } from "@/lib/api";
import { LateFeeSettings } from "@/types/monthly_fee";
import { AlertCircle, CheckCircle2, ShieldAlert, Save, Clock } from "lucide-react";

export const LateFeeSettingsSection: React.FC = () => {
  const { isViewer } = useAuth();
  const { success, error: toastError, warning } = useToast();

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const [isEnabled, setIsEnabled] = useState<boolean>(false);
  const [penaltyType, setPenaltyType] = useState<"Fixed" | "Percentage">("Fixed");
  const [penaltyValue, setPenaltyValue] = useState<string>("500");
  const [frequency, setFrequency] = useState<"Monthly" | "One Time">("Monthly");
  const [applyAfterDays, setApplyAfterDays] = useState<string>("0");

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      setIsLoading(true);
      const res = await getLateFeeSettings();
      setIsEnabled(res.is_enabled);
      setPenaltyType(res.penalty_type || "Fixed");
      setPenaltyValue(String(res.penalty_value ?? 500));
      setFrequency(res.frequency || "Monthly");
      setApplyAfterDays(String(res.apply_after_days ?? 0));
    } catch (err: any) {
      console.error("Failed to load late fee settings:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    const numVal = parseFloat(penaltyValue);
    if (isNaN(numVal) || numVal < 0) {
      warning("Invalid Value", "Please enter a valid non-negative penalty value.");
      return;
    }

    if (penaltyType === "Percentage" && numVal > 100) {
      warning("Invalid Percentage", "Penalty percentage cannot exceed 100%.");
      return;
    }

    try {
      setIsSaving(true);
      const updated = await updateLateFeeSettings({
        is_enabled: isEnabled,
        penalty_type: penaltyType,
        penalty_value: numVal,
        frequency: frequency,
        apply_after_days: parseInt(applyAfterDays, 10) || 0,
      });

      setIsEnabled(updated.is_enabled);
      setPenaltyType(updated.penalty_type);
      setPenaltyValue(String(updated.penalty_value));
      setFrequency(updated.frequency);
      setApplyAfterDays(String(updated.apply_after_days));

      success("Settings Saved", "Late fee / penalty configuration has been updated successfully.");
    } catch (err: any) {
      console.error("Failed to save late fee settings:", err);
      toastError("Save Failed", err?.message || "Failed to update penalty settings.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <ShieldAlert size={18} color="var(--color-primary)" />
              <span style={{ fontSize: "1.05rem", fontWeight: 700 }}>
                Late Fee / Penalty Settings
              </span>
            </div>
            <Badge variant={isEnabled ? "error" : "neutral"}>
              {isEnabled ? "Penalty Active (ON)" : "Penalty Disabled (OFF)"}
            </Badge>
          </div>
        }
        subtitle="Configure automatic late payment penalty rules applied to unpaid fee vouchers after due date."
      />

      <CardBody>
        <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          
          {/* Top Row: Enable Toggle & Status */}
          <div
            style={{
              padding: "0.85rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: isEnabled ? "#FEF2F2" : "var(--color-background-subtle, #F8FAFC)",
              border: `1px solid ${isEnabled ? "#FECACA" : "var(--color-border)"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.75rem",
            }}
          >
            <div>
              <span style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--color-text)" }}>
                Automatic Late Penalty Calculation
              </span>
              <p style={{ fontSize: "0.775rem", color: "var(--color-text-secondary)", margin: "2px 0 0 0" }}>
                When enabled, unpaid monthly fee vouchers that pass their due date will incur late fee charges.
              </p>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
              <button
                type="button"
                disabled={isViewer || isLoading}
                onClick={() => setIsEnabled(!isEnabled)}
                style={{
                  padding: "0.4rem 0.85rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid",
                  borderColor: isEnabled ? "#DC2626" : "var(--color-border)",
                  backgroundColor: isEnabled ? "#DC2626" : "#FFFFFF",
                  color: isEnabled ? "#FFFFFF" : "var(--color-text-secondary)",
                  fontWeight: 700,
                  fontSize: "0.8125rem",
                  cursor: isViewer ? "not-allowed" : "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {isEnabled ? "Penalty: ON" : "Penalty: OFF"}
              </button>
            </div>
          </div>

          {/* Settings Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "1rem",
              opacity: isEnabled ? 1 : 0.65,
            }}
          >
            {/* 1. Penalty Type */}
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
                Penalty Type
              </label>
              <select
                value={penaltyType}
                onChange={(e) => setPenaltyType(e.target.value as "Fixed" | "Percentage")}
                disabled={!isEnabled || isViewer}
                style={{
                  width: "100%",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.875rem",
                  backgroundColor: "#FFFFFF",
                  color: "var(--color-text)",
                  fontWeight: 600,
                }}
              >
                <option value="Fixed">Fixed Amount (Rs.)</option>
                <option value="Percentage">Percentage of Monthly Fee (%)</option>
              </select>
            </div>

            {/* 2. Penalty Value */}
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
                Penalty Value {penaltyType === "Fixed" ? "(Rs.)" : "(%)"}
              </label>
              <Input
                type="number"
                min="0"
                step={penaltyType === "Fixed" ? "1" : "0.1"}
                value={penaltyValue}
                onChange={(e) => setPenaltyValue(e.target.value)}
                disabled={!isEnabled || isViewer}
                placeholder={penaltyType === "Fixed" ? "e.g. 500" : "e.g. 5"}
                required
              />
            </div>

            {/* 3. Apply Penalty Frequency */}
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
                Apply Penalty Frequency
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as "Monthly" | "One Time")}
                disabled={!isEnabled || isViewer}
                style={{
                  width: "100%",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.875rem",
                  backgroundColor: "#FFFFFF",
                  color: "var(--color-text)",
                  fontWeight: 600,
                }}
              >
                <option value="Monthly">Monthly (Per Each Unpaid Month)</option>
                <option value="One Time">One Time (Applied Once)</option>
              </select>
            </div>

            {/* 4. Penalty Start Rule */}
            <div>
              <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.35rem" }}>
                Penalty Trigger Timing
              </label>
              <div
                style={{
                  padding: "0.5rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.8125rem",
                  backgroundColor: "var(--color-surface)",
                  color: "var(--color-text)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  height: "38px",
                }}
              >
                <Clock size={14} color="var(--color-primary)" />
                <span style={{ fontWeight: 600 }}>Immediately After Due Date</span>
              </div>
            </div>
          </div>

          {/* Explanation Box */}
          <div
            style={{
              padding: "0.75rem 1rem",
              backgroundColor: "var(--color-background-subtle, #F8FAFC)",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.775rem",
              color: "var(--color-text-secondary)",
              lineHeight: 1.5,
            }}
          >
            <strong style={{ color: "var(--color-text)" }}>Calculation Rule: </strong>
            {isEnabled ? (
              <span>
                For an unpaid monthly fee (e.g. Rs. 5,000), if unpaid past due date, a{" "}
                <strong>
                  {penaltyType === "Fixed" ? `Rs. ${penaltyValue}` : `${penaltyValue}% (Rs. ${(5000 * (parseFloat(penaltyValue) || 0)) / 100})`}
                </strong>{" "}
                penalty is applied. If {frequency === "Monthly" ? "it remains unpaid into subsequent months, penalty accumulates per each unpaid cycle" : "applied only once"} until the student pays or penalty is waived.
              </span>
            ) : (
              <span>Late fee calculation is currently turned OFF. Unpaid vouchers will not incur late penalties.</span>
            )}
          </div>

          {/* Save Button */}
          {!isViewer && (
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                icon={<Save size={14} />}
                isLoading={isSaving}
                disabled={isLoading}
              >
                Save Penalty Settings
              </Button>
            </div>
          )}
        </form>
      </CardBody>
    </Card>
  );
};
