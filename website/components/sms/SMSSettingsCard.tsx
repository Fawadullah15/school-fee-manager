"use client";

import React, { useState } from "react";
import { SMSSettings, SMSSettingsUpdate, SMSHardwareStatus } from "@/types/sms";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Settings2, Save, ToggleLeft, ToggleRight, Check } from "lucide-react";

export interface SMSSettingsCardProps {
  settings: SMSSettings;
  hardwareStatus: SMSHardwareStatus | null;
  onSave: (data: SMSSettingsUpdate) => Promise<void>;
}

export const SMSSettingsCard: React.FC<SMSSettingsCardProps> = ({
  settings,
  hardwareStatus,
  onSave,
}) => {
  const [formData, setFormData] = useState<SMSSettings>({ ...settings });
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      await onSave(formData);
    } finally {
      setIsSaving(false);
    }
  };

  const availablePorts = ["AUTO", ...(hardwareStatus?.available_ports || ["COM3", "COM4"])];

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Settings2 size={18} color="var(--color-primary)" />
            <span style={{ fontSize: "1rem", fontWeight: 700 }}>
              SMS Module Configuration & Automation Triggers
            </span>
          </div>
        }
        subtitle="Control hardware ports, baud rates, and automatic parent SMS notifications"
      />
      <CardBody>
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          
          {/* Master Switch */}
          <div
            style={{
              padding: "1rem 1.25rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: formData.is_enabled ? "#F0FDF4" : "#F8FAFC",
              border: `1px solid ${formData.is_enabled ? "#BBF7D0" : "var(--color-border)"}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.95rem", color: "var(--color-text)" }}>
                SMS Notifications Master Switch
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                {formData.is_enabled
                  ? "SMS module is ACTIVE. Messages will be queued and sent via the GSM modem."
                  : "SMS module is DISABLED. No SMS messages will be queued or transmitted."}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setFormData({ ...formData, is_enabled: !formData.is_enabled })}
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: "0.25rem",
                display: "flex",
                alignItems: "center",
                color: formData.is_enabled ? "#16A34A" : "#64748B",
              }}
              title={formData.is_enabled ? "Disable SMS Module" : "Enable SMS Module"}
            >
              {formData.is_enabled ? (
                <ToggleRight size={36} color="#16A34A" />
              ) : (
                <ToggleLeft size={36} color="#94A3B8" />
              )}
            </button>
          </div>

          {/* Hardware Serial Settings */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "1rem",
            }}
          >
            {/* Port */}
            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.35rem" }}>
                COM Port / Serial Interface
              </label>
              <select
                value={formData.com_port}
                onChange={(e) => setFormData({ ...formData, com_port: e.target.value })}
                style={{
                  width: "100%",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.8125rem",
                  backgroundColor: "#FFFFFF",
                }}
              >
                {Array.from(new Set(availablePorts)).map((p) => (
                  <option key={p} value={p}>
                    {p === "AUTO" ? "AUTO (Auto-Detect Modem)" : p}
                  </option>
                ))}
              </select>
            </div>

            {/* Baud Rate */}
            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.35rem" }}>
                Baud Rate
              </label>
              <select
                value={formData.baud_rate}
                onChange={(e) => setFormData({ ...formData, baud_rate: Number(e.target.value) })}
                style={{
                  width: "100%",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.8125rem",
                  backgroundColor: "#FFFFFF",
                }}
              >
                <option value={9600}>9600 (Standard GSM)</option>
                <option value={19200}>19200</option>
                <option value={38400}>38400</option>
                <option value={57600}>57600</option>
                <option value={115200}>115200 (High Speed LTE)</option>
              </select>
            </div>

            {/* Country Code */}
            <div>
              <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.35rem" }}>
                Default Country Code
              </label>
              <input
                type="text"
                value={formData.country_code}
                onChange={(e) => setFormData({ ...formData, country_code: e.target.value })}
                placeholder="+92"
                style={{
                  width: "100%",
                  padding: "0.5rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.8125rem",
                  backgroundColor: "#FFFFFF",
                }}
              />
            </div>
          </div>

          {/* Automatic Trigger Toggles */}
          <div>
            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.75rem" }}>
              Automatic SMS Trigger Rules
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
              
              {/* Trigger 1: Payment Ack */}
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0.75rem 1rem",
                  backgroundColor: "#FFFFFF",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  cursor: "pointer",
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: "0.8125rem" }}>
                    Payment Acknowledgment SMS
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                    Automatically queue payment receipt confirmation whenever a payment is recorded
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={formData.auto_payment_ack}
                  onChange={(e) => setFormData({ ...formData, auto_payment_ack: e.target.checked })}
                  style={{ width: "16px", height: "16px", cursor: "pointer" }}
                />
              </label>

              {/* Trigger 2: Fee Reminder */}
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0.75rem 1rem",
                  backgroundColor: "#FFFFFF",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  cursor: "pointer",
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: "0.8125rem" }}>
                    Fee Generation Reminder SMS
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                    Notify parents upon batch monthly fee voucher generation
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={formData.auto_fee_reminder}
                  onChange={(e) => setFormData({ ...formData, auto_fee_reminder: e.target.checked })}
                  style={{ width: "16px", height: "16px", cursor: "pointer" }}
                />
              </label>

              {/* Trigger 3: Overdue Alert */}
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0.75rem 1rem",
                  backgroundColor: "#FFFFFF",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  cursor: "pointer",
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: "0.8125rem" }}>
                    Overdue Fee Arrears Alert SMS
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                    Allow batch dispatching of arrears alerts for overdue student balances
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={formData.auto_overdue_alert}
                  onChange={(e) => setFormData({ ...formData, auto_overdue_alert: e.target.checked })}
                  style={{ width: "16px", height: "16px", cursor: "pointer" }}
                />
              </label>

            </div>
          </div>

          {/* Submit */}
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button
              type="submit"
              variant="primary"
              size="md"
              icon={<Save size={15} />}
              disabled={isSaving}
            >
              {isSaving ? "Saving Settings..." : "Save Configuration"}
            </Button>
          </div>

        </form>
      </CardBody>
    </Card>
  );
};
