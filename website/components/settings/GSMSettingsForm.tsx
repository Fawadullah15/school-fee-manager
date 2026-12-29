"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import {
  getSMSSettings,
  updateSMSSettings,
  getSMSHardwareStatus,
  getSMSTemplates,
  updateSMSTemplate,
  getSchoolProfile,
} from "@/lib/api";
import {
  SMSSettings,
  SMSSettingsUpdate,
  SMSHardwareStatus,
  SMSTemplate,
} from "@/types/sms";
import {
  Radio,
  Cpu,
  Signal,
  Settings2,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  XCircle,
  ToggleLeft,
  ToggleRight,
  ShieldCheck,
  FileText,
  Sparkles,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

function SectionCard({
  icon,
  iconColor,
  iconBg,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  iconColor: string;
  iconBg: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        background: "var(--color-card)",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-lg)",
        overflow: "hidden",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      <div
        style={{
          padding: "1.125rem 1.5rem",
          borderBottom: "1px solid var(--color-border)",
          background: "var(--color-surface)",
          display: "flex",
          alignItems: "center",
          gap: "0.75rem",
        }}
      >
        <div
          style={{
            width: "34px",
            height: "34px",
            borderRadius: "var(--radius-md)",
            background: iconBg,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: iconColor,
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
        <div>
          <h3
            style={{
              fontSize: "0.9375rem",
              fontWeight: 700,
              color: "var(--color-text)",
              margin: 0,
            }}
          >
            {title}
          </h3>
          <p
            style={{
              fontSize: "0.78125rem",
              color: "var(--color-text-secondary)",
              margin: 0,
              marginTop: "0.125rem",
            }}
          >
            {description}
          </p>
        </div>
      </div>
      <div
        style={{
          padding: "1.5rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.25rem",
        }}
      >
        {children}
      </div>
    </div>
  );
}

export const GSMSettingsForm: React.FC = () => {
  const { tl , tlf } = useLanguage();
  const { success: showSuccessToast, error: showErrorToast } = useToast();

  const [settings, setSettings] = useState<SMSSettings>({
    is_enabled: false,
    hardware_type: "GSM/LTE Modem",
    com_port: "AUTO",
    baud_rate: 9600,
    country_code: "+92",
    auto_payment_ack: true,
    auto_fee_reminder: false,
    auto_overdue_alert: false,
    max_retries: 3,
  });

  const [hardwareStatus, setHardwareStatus] = useState<SMSHardwareStatus | null>(null);
  const [templates, setTemplates] = useState<SMSTemplate[]>([]);
  const [messageTemplate, setMessageTemplate] = useState<string>(
    "Dear Parent, monthly fee of Rs. {amount} for {student_name} for {fee_period} is due on {due_date}. Please clear before the due date. {school_name}"
  );
  const [templateId, setTemplateId] = useState<number | null>(null);
  const [schoolName, setSchoolName] = useState<string>("Smart Grammar High School");

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  // Dynamic Live Preview Rendering
  const renderedTemplatePreview = useMemo(() => {
    let text = messageTemplate;
    const replacements: Record<string, string> = {
      "{student_name}": "Muhammad Ali",
      "{father_name}": "Tariq Khan",
      "{class}": "Grade 10",
      "{fee_month}": "August 2026",
      "{fee_period}": "August 2026",
      "{due_date}": "10-Aug-2026",
      "{amount}": "5,000",
      "{remaining_amount}": "5,000",
      "{school_name}": schoolName || "Our School",
    };

    for (const [token, val] of Object.entries(replacements)) {
      text = text.replaceAll(token, val);
    }
    return text;
  }, [messageTemplate, schoolName]);

  // Load Initial Settings, Hardware Status, Templates, and School Profile
  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [settingsData, hwStatus, tpls, profile] = await Promise.all([
        getSMSSettings(),
        getSMSHardwareStatus().catch(() => null),
        getSMSTemplates().catch(() => []),
        getSchoolProfile().catch(() => null),
      ]);

      setSettings(settingsData);
      if (hwStatus) setHardwareStatus(hwStatus);

      if (tpls && tpls.length > 0) {
        setTemplates(tpls);
        const reminderTpl = tpls.find(
          (t: any) => t.template_type === "fee_reminder" || t.template_type === "overdue_alert"
        ) || tpls[0];

        if (reminderTpl) {
          setTemplateId(reminderTpl.id);
          if (reminderTpl.body_template) {
            setMessageTemplate(reminderTpl.body_template);
          }
        }
      }

      if (profile?.school_name) {
        setSchoolName(profile.school_name);
      }
    } catch (err: any) {
      console.error(tl("Failed to load GSM settings:"), err);
      showErrorToast(
        tl("Unable to load GSM settings. Please ensure the backend server is running.")
      );
    } finally {
      setIsLoading(false);
    }
  }, [showErrorToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Test GSM Connection
  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const hw = await getSMSHardwareStatus();
      setHardwareStatus(hw);
      if (hw.is_connected) {
        setTestResult({
          success: true,
          message: tlf("GSM module connected successfully on port {0} ({1}).", hw.port, hw.network_operator || "Network Ready"),
        });
        showSuccessToast(tl("GSM module connected successfully."));
      } else {
        setTestResult({
          success: false,
          message:
            tl("GSM module could not be detected. Please check the physical USB/serial connection and COM port configuration."),
        });
        showErrorToast(tl("GSM module could not be detected. Please check the connection."));
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message:
          tl("GSM module could not be detected. Please check the connection and configuration."),
      });
      showErrorToast(
        tl("GSM module could not be detected. Please check the connection and configuration.")
      );
    } finally {
      setIsTesting(false);
    }
  };

  // Save Settings & Template
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload: SMSSettingsUpdate = {
        is_enabled: settings.is_enabled,
        com_port: settings.com_port,
        baud_rate: Number(settings.baud_rate),
        country_code: settings.country_code,
        auto_payment_ack: settings.auto_payment_ack,
        auto_fee_reminder: settings.auto_fee_reminder,
        auto_overdue_alert: settings.auto_overdue_alert,
      };

      // 1. Update master settings
      const updated = await updateSMSSettings(payload);
      setSettings(updated);

      // 2. Update Template if id is known
      if (templateId && messageTemplate.trim()) {
        await updateSMSTemplate(templateId, {
          body_template: messageTemplate.trim(),
        });
      }

      showSuccessToast(tl("GSM configuration and SMS template saved successfully."));
    } catch (err: any) {
      console.error(tl("Failed to save GSM settings:"), err);
      const friendlyMsg =
        err?.detail ||
        err?.message ||
        tl("Unable to save GSM settings. Please verify your inputs and try again.");
      showErrorToast(friendlyMsg);
    } finally {
      setIsSaving(false);
    }
  };

  const availablePorts = [
    "AUTO",
    ...(hardwareStatus?.available_ports || []),
  ];

  if (isLoading) {
    return (
      <div
        style={{
          padding: "3rem",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          flexDirection: "column",
          gap: "1rem",
        }}
      >
        <div
          style={{
            width: "32px",
            height: "32px",
            border: "3px solid var(--color-border)",
            borderTopColor: "#0284C7",
            borderRadius: "50%",
            animation: "spin 0.8s linear infinite",
          }}
        />
        <span style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)" }}>
          {tl("Loading GSM / SMS configuration...")} </span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
      
      {/* ── 1. Master Enable/Disable Switch ── */}
      <SectionCard
        icon={<Radio size={18} />}
        iconColor="#0284C7"
        iconBg="#F0F9FF"
        title={tl("GSM SMS Master Switch")}
        description={tl("Enable or disable offline SMS notifications through your local hardware GSM/LTE modem.")}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "1rem 1.25rem",
            background: settings.is_enabled ? "#F0FDF4" : "#F8FAFC",
            border: `1px solid ${settings.is_enabled ? "#BBF7D0" : "var(--color-border)"}`,
            borderRadius: "var(--radius-md)",
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.9375rem", color: "var(--color-text)" }}>
              {settings.is_enabled ? tl("GSM SMS Subsystem Enabled") : tl("GSM SMS Subsystem Disabled")}
            </div>
            <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.2rem" }}>
              {settings.is_enabled
                ? tl("Outbound SMS messages will be queued and transmitted via the connected GSM/LTE modem.")
                : tl("No SMS messages will be queued or sent. Fee collection and receipt printing operate normally.")}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSettings({ ...settings, is_enabled: !settings.is_enabled })}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: "0.25rem",
              display: "flex",
              alignItems: "center",
              color: settings.is_enabled ? "#16A34A" : "#94A3B8",
            }}
            title={settings.is_enabled ? tl("Disable GSM SMS") : tl("Enable GSM SMS")}
          >
            {settings.is_enabled ? (
              <ToggleRight size={38} color="#16A34A" />
            ) : (
              <ToggleLeft size={38} color="#94A3B8" />
            )}
          </button>
        </div>
      </SectionCard>

      {/* ── 2. Hardware Connection Status & Diagnostics ── */}
      <SectionCard
        icon={<Cpu size={18} />}
        iconColor="#0D9488"
        iconBg="#F0FDFA"
        title={tl("Hardware Diagnostics & Connection Status")}
        description={tl("Verify hardware communication between this computer and the GSM modem.")}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "1rem",
          }}
        >
          {/* Status Indicator */}
          <div
            style={{
              padding: "1rem",
              borderRadius: "var(--radius-md)",
              background: "#F8FAFC",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              gap: "0.35rem",
            }}
          >
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 700 }}>
              {tl("Modem Connection")} </span>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.1rem" }}>
              {hardwareStatus?.is_connected ? (
                <Badge variant="success" icon={<CheckCircle2 size={13} />}>
                  {tl("Connected")} </Badge>
              ) : (
                <Badge variant="error" icon={<XCircle size={13} />}>
                  {tl("Disconnected")} </Badge>
              )}
              <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
                {hardwareStatus ? tlf("{0} ({1} baud)", hardwareStatus.port, hardwareStatus.baud_rate) : tl("Not detected")}
              </span>
            </div>
          </div>

          {/* SIM & Network */}
          <div
            style={{
              padding: "1rem",
              borderRadius: "var(--radius-md)",
              background: "#F8FAFC",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              gap: "0.35rem",
            }}
          >
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 700 }}>
              {tl("Network & Operator")} </span>
            <div style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--color-text)" }}>
              {hardwareStatus?.network_operator || (hardwareStatus?.is_connected ? tl("Cellular Network") : tl("No Service"))}
            </div>
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
              {hardwareStatus?.signal_quality_label || tl("Signal Unavailable")}
            </span>
          </div>
        </div>

        {/* Test Result Message Banner */}
        {testResult && (
          <div
            style={{
              padding: "0.875rem 1.125rem",
              borderRadius: "var(--radius-md)",
              backgroundColor: testResult.success ? "#F0FDF4" : "#FEF2F2",
              border: `1px solid ${testResult.success ? "#BBF7D0" : "#FECACA"}`,
              display: "flex",
              alignItems: "center",
              gap: "0.6rem",
              fontSize: "0.85rem",
              color: testResult.success ? "#166534" : "#991B1B",
            }}
          >
            {testResult.success ? (
              <CheckCircle2 size={18} color="#059669" style={{ flexShrink: 0 }} />
            ) : (
              <AlertCircle size={18} color="#DC2626" style={{ flexShrink: 0 }} />
            )}
            <div>{tl(String(testResult.message ?? ""))}</div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-start", marginTop: "0.25rem" }}>
          <Button
            type="button"
            variant="outline"
            size="md"
            icon={<RefreshCw size={15} className={isTesting ? "animate-spin" : ""} />}
            isLoading={isTesting}
            disabled={isTesting}
            onClick={handleTestConnection}
          >
            {tl("Test Connection")} </Button>
        </div>
      </SectionCard>

      {/* ── 3. Serial Port & Hardware Configuration ── */}
      <SectionCard
        icon={<Settings2 size={18} />}
        iconColor="#7C3AED"
        iconBg="#F5F3FF"
        title={tl("Serial Port & Modem Configuration")}
        description={tl("Select the USB/Serial COM port and communication baud rate for your modem.")}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "1.25rem",
          }}
        >
          {/* COM Port */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
              {tl("Serial Port (COM Port)")} </label>
            <select
              value={settings.com_port}
              onChange={(e) => setSettings({ ...settings, com_port: e.target.value })}
              style={{
                padding: "0.65rem 0.875rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                backgroundColor: "#FFFFFF",
                fontSize: "0.875rem",
                color: "var(--color-text)",
                outline: "none",
              }}
            >
              {availablePorts.map((p) => (
                <option key={p} value={p}>
                  {p === "AUTO" ? tl("AUTO (Scan First Active Port)") : p}
                </option>
              ))}
            </select>
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
              {tl("Select AUTO or a specific COM port recognized by Windows.")} </span>
          </div>

          {/* Baud Rate */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
              {tl("Baud Rate")} </label>
            <select
              value={settings.baud_rate}
              onChange={(e) => setSettings({ ...settings, baud_rate: Number(e.target.value) })}
              style={{
                padding: "0.65rem 0.875rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                backgroundColor: "#FFFFFF",
                fontSize: "0.875rem",
                color: "var(--color-text)",
                outline: "none",
              }}
            >
              <option value={9600}>{tl("9600 (Standard SIM800 / SIM900)")}</option>
              <option value={19200}>19200</option>
              <option value={38400}>38400</option>
              <option value={57600}>57600</option>
              <option value={115200}>{tl("115200 (High Speed LTE Dongles)")}</option>
            </select>
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
              {tl("Default for most GSM modules is 9600 baud.")} </span>
          </div>

          {/* Country Code */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
              {tl("Default Country Prefix")} </label>
            <Input
              value={settings.country_code}
              onChange={(e) => setSettings({ ...settings, country_code: e.target.value })}
              placeholder="+92"
            />
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
              {tl("Applied automatically to normalize local phone numbers (e.g. +92 for Pakistan).")} </span>
          </div>
        </div>
      </SectionCard>

      {/* ── 4. SMS Message Template & Live Preview ── */}
      <SectionCard
        icon={<FileText size={18} />}
        iconColor="#0284C7"
        iconBg="#F0F9FF"
        title={tl("SMS Message Template")}
        description={tl("Configure the default text template and variable tokens sent to parent mobile numbers.")}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
              {tl("Template Text")} </label>
            <textarea
              rows={5}
              value={messageTemplate}
              onChange={(e) => setMessageTemplate(e.target.value)}
              placeholder={tl("Enter SMS message template...")}
              style={{
                width: "100%",
                padding: "0.875rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                fontSize: "0.875rem",
                color: "var(--color-text)",
                fontFamily: "inherit",
                lineHeight: 1.5,
                resize: "vertical",
                outline: "none",
              }}
            />
            
            {/* Clickable Variable Tokens */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginTop: "0.25rem" }}>
              {[
                "{student_name}",
                "{father_name}",
                "{class}",
                "{fee_month}",
                "{remaining_amount}",
                "{school_name}",
              ].map((tok) => (
                <span
                  key={tok}
                  onClick={() => setMessageTemplate((prev) => `${prev} ${tok}`)}
                  style={{
                    fontSize: "0.75rem",
                    padding: "0.2rem 0.5rem",
                    borderRadius: "var(--radius-xs)",
                    backgroundColor: "#F1F5F9",
                    color: "var(--color-text-secondary)",
                    cursor: "pointer",
                    fontFamily: "monospace",
                    border: "1px solid #E2E8F0",
                  }}
                  title={tl("Click to insert placeholder token into template")}
                >
                  {tl(String(tok ?? ""))}
                </span>
              ))}
            </div>
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
              {tl("Click any token above to automatically insert it into your SMS template.")} </span>
          </div>

          {/* Live Message Preview Box */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <Sparkles size={14} color="#059669" />
              <span>{tl("Live Sample Preview")}</span>
            </label>
            <div
              style={{
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                borderRadius: "var(--radius-md)",
                padding: "1rem 1.125rem",
                fontSize: "0.85rem",
                color: "var(--color-text)",
                whiteSpace: "pre-wrap",
                lineHeight: 1.55,
              }}
            >
              {renderedTemplatePreview}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "0.1rem" }}>
              <span>{tl("Characters:")} {renderedTemplatePreview.length}</span>
              <span>{tl("SMS Segments:")} {Math.ceil(renderedTemplatePreview.length / 160) || 1}</span>
            </div>
          </div>

        </div>
      </SectionCard>

      {/* ── 5. Save Button Footer ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          padding: "1.25rem 0",
          borderTop: "1px solid var(--color-border)",
        }}
      >
        <Button
          type="submit"
          variant="primary"
          size="md"
          icon={<Save size={16} />}
          isLoading={isSaving}
          disabled={isSaving}
        >
          {tl("Save GSM Settings")} </Button>
      </div>

    </form>
  );
};

