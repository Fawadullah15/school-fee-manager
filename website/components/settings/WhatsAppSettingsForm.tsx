"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { getWhatsAppSettings, updateWhatsAppSettings } from "@/lib/api";
import { WhatsAppSettings } from "@/types/whatsapp";
import {
  MessageSquare,
  Phone,
  FileText,
  Save,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Info,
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
            borderRadius: "var(--radius-sm)",
            background: iconBg,
            color: iconColor,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
        <div>
          <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--color-text)", lineHeight: 1.2 }}>
            {title}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "0.125rem" }}>
            {description}
          </div>
        </div>
      </div>
      <div style={{ padding: "1.5rem" }}>{children}</div>
    </div>
  );
}

function PlaceholderTag({ token, label }: { token: string; label: string }) {
  const { tl, tlf } = useLanguage();
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.35rem",
        padding: "0.25rem 0.6rem",
        borderRadius: "var(--radius-sm)",
        background: "var(--color-secondary)",
        border: "1px solid var(--color-border)",
        fontSize: "0.75rem",
        fontFamily: "var(--font-mono, monospace)",
        color: "var(--color-primary)",
      }}
    >
      <span style={{ fontWeight: 700 }}>{token}</span>
      <span style={{ color: "var(--color-text-secondary)", fontSize: "0.7rem" }}>({tl(String(label ?? ""))})</span>
    </div>
  );
}

export function WhatsAppSettingsForm() {
  const { tl } = useLanguage();
  const { success: showSuccessToast, error: showErrorToast } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Form states
  const [isEnabled, setIsEnabled] = useState(true);
  const [schoolWhatsAppNumber, setSchoolWhatsAppNumber] = useState("");
  const [feeReminderTemplate, setFeeReminderTemplate] = useState("");

  // Validation errors
  const [phoneError, setPhoneError] = useState("");
  const [templateError, setTemplateError] = useState("");

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    getWhatsAppSettings()
      .then((settings: WhatsAppSettings) => {
        if (!isMounted) return;
        setIsEnabled(settings.is_enabled ?? true);
        setSchoolWhatsAppNumber(settings.school_whatsapp_number || "");
        setFeeReminderTemplate(settings.fee_reminder_template || "");
      })
      .catch((err) => {
        console.error(tl("Failed to load WhatsApp settings:"), err);
        showErrorToast(tl("Unable to load WhatsApp settings. Please refresh."));
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [showErrorToast]);

  const validate = (): boolean => {
    let isValid = true;
    setPhoneError("");
    setTemplateError("");

    // Validate School WhatsApp Number (if provided)
    if (schoolWhatsAppNumber.trim()) {
      const cleaned = schoolWhatsAppNumber.replace(/[\s\-\(\)\+]/g, "");
      if (!/^\d{10,15}$/.test(cleaned)) {
        setPhoneError(tl("Please enter a valid WhatsApp number (10–15 digits, e.g. 03001234567 or +923001234567)."));
        isValid = false;
      }
    }

    // Validate Template
    if (!feeReminderTemplate.trim()) {
      setTemplateError(tl("Fee reminder message template cannot be empty."));
      isValid = false;
    } else if (feeReminderTemplate.trim().length < 10) {
      setTemplateError(tl("Template is too short. Please provide a clear reminder message."));
      isValid = false;
    }

    return isValid;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!validate()) {
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        is_enabled: isEnabled,
        school_whatsapp_number: schoolWhatsAppNumber.trim() || null,
        fee_reminder_template: feeReminderTemplate.trim(),
      };

      const updated = await updateWhatsAppSettings(payload);
      setIsEnabled(updated.is_enabled);
      setSchoolWhatsAppNumber(updated.school_whatsapp_number || "");
      setFeeReminderTemplate(updated.fee_reminder_template);

      showSuccessToast(tl("WhatsApp settings saved successfully."));
    } catch (err: any) {
      console.error(tl("Failed to save WhatsApp settings:"), err);
      const friendlyMsg = err?.detail || err?.message || tl("We couldn't save the WhatsApp settings. Please try again.");
      showErrorToast(tl("Unable to save WhatsApp settings"), friendlyMsg);
      // Form values are preserved in state so the user never loses their custom template
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        <div
          style={{
            padding: "3rem 2rem",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: "var(--color-card)",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-lg)",
            gap: "0.75rem",
          }}
        >
          <div
            style={{
              width: "28px",
              height: "28px",
              border: "3px solid var(--color-border)",
              borderTopColor: "var(--color-primary)",
              borderRadius: "50%",
              animation: "spin 0.8s linear infinite",
            }}
          />
          <div style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)" }}>
            {tl("Loading WhatsApp configuration...")} </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* ── Section 1: Feature Activation Toggle ── */}
      <SectionCard
        icon={<MessageSquare size={18} />}
        iconColor="#059669"
        iconBg="#ECFDF5"
        title={tl("WhatsApp Communication Feature")}
        description={tl("Enable or disable WhatsApp message preparation across student and fee modules.")}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
          <div>
            <div style={{ fontSize: "0.875rem", fontWeight: 600, color: "var(--color-text)" }}>
              {tl("WhatsApp Communication Status")} </div>
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "0.2rem" }}>
              {isEnabled
                ? tl("Feature is active. Staff can generate pre-filled WhatsApp reminders for guardians.")
                : tl("Feature is disabled. WhatsApp shortcuts will be hidden across fee workflows.")}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsEnabled(!isEnabled)}
            aria-label={tl("Toggle WhatsApp Communication")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              background: isEnabled ? "#ECFDF5" : "var(--color-surface)",
              border: `1px solid ${isEnabled ? "#A7F3D0" : "var(--color-border)"}`,
              borderRadius: "9999px",
              padding: "0.4rem 0.875rem",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            {isEnabled ? (
              <>
                <ToggleRight size={22} color="#059669" />
                <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "#047857" }}>{tl("Enabled")}</span>
              </>
            ) : (
              <>
                <ToggleLeft size={22} color="var(--color-text-muted)" />
                <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text-muted)" }}>{tl("Disabled")}</span>
              </>
            )}
          </button>
        </div>
      </SectionCard>

      {/* ── Section 2: School WhatsApp Identity ── */}
      <SectionCard
        icon={<Phone size={18} />}
        iconColor="#2563EB"
        iconBg="#EFF6FF"
        title={tl("School Contact WhatsApp Number")}
        description={tl("The official WhatsApp contact number representing the school administration.")}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", maxWidth: "480px" }}>
          <Input
            label={tl("School WhatsApp Number")}
            placeholder={tl("+92 3xx xxxxxxx")}
            value={schoolWhatsAppNumber}
            onChange={(e) => {
              setSchoolWhatsAppNumber(e.target.value);
              if (phoneError) setPhoneError("");
            }}
            error={phoneError}
            helperText={tl("This is the WhatsApp number used by the school for fee communication.")}
            leftIcon={<Phone size={15} />}
          />

          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "0.5rem",
              padding: "0.75rem 0.875rem",
              borderRadius: "var(--radius-sm)",
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              marginTop: "0.25rem",
            }}
          >
            <Info size={16} color="var(--color-text-secondary)" style={{ flexShrink: 0, marginTop: "2px" }} />
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", lineHeight: 1.4 }}>
              <strong>{tl("Note:")}</strong>{' '}{tl("Entering this number identifies your school for communication. The actual WhatsApp session remains securely managed by WhatsApp Web or your local desktop application.")}</div>
          </div>
        </div>
      </SectionCard>

      {/* ── Section 3: Fee Reminder Message Template ── */}
      <SectionCard
        icon={<FileText size={18} />}
        iconColor="#7C3AED"
        iconBg="#F5F3FF"
        title={tl("Default Fee Reminder Message Template")}
        description={tl("Customize the message text prepared when sending fee dues reminders to parents.")}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <label
              htmlFor="whatsapp-template"
              style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}
            >
              {tl("Reminder Message Text")} </label>
            <textarea
              id="whatsapp-template"
              rows={9}
              value={feeReminderTemplate}
              onChange={(e) => {
                setFeeReminderTemplate(e.target.value);
                if (templateError) setTemplateError("");
              }}
              style={{
                width: "100%",
                padding: "0.75rem 0.875rem",
                borderRadius: "var(--radius-sm)",
                border: `1px solid ${templateError ? "var(--color-error)" : "var(--color-border)"}`,
                backgroundColor: "#FFFFFF",
                color: "var(--color-text)",
                fontSize: "0.875rem",
                fontFamily: "inherit",
                lineHeight: 1.5,
                outline: "none",
                resize: "vertical",
                transition: "border-color 0.15s ease, box-shadow 0.15s ease",
              }}
            />
            {templateError && (
              <span style={{ fontSize: "0.75rem", color: "var(--color-error)", marginTop: "0.2rem" }}>
                {templateError}
              </span>
            )}
          </div>

          {/* Placeholders Guide */}
          <div
            style={{
              padding: "0.875rem 1rem",
              borderRadius: "var(--radius-sm)",
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
            }}
          >
            <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              {tl("Available Message Placeholders:")} </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
              <PlaceholderTag token={tl("{student_name}")} label={tl("Student Full Name")} />
              <PlaceholderTag token={tl("{guardian_name}")} label={tl("Father / Guardian")} />
              <PlaceholderTag token={tl("{class_name}")} label={tl("Class & Section")} />
              <PlaceholderTag token={tl("{billing_month}")} label={tl("Billing Month")} />
              <PlaceholderTag token={tl("{total_fee}")} label={tl("Total Due")} />
              <PlaceholderTag token={tl("{paid_amount}")} label={tl("Paid So Far")} />
              <PlaceholderTag token={tl("{remaining_amount}")} label={tl("Remaining Dues")} />
              <PlaceholderTag token={tl("{school_name}")} label={tl("School Name")} />
            </div>
            <div style={{ fontSize: "0.725rem", color: "var(--color-text-secondary)", marginTop: "0.25rem" }}>{tl("When preparing a reminder, the system will automatically replace these placeholders with the student's live ledger values.")}</div>
          </div>
        </div>
      </SectionCard>

      {/* ── Save Action Bar ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          padding: "1rem 0",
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
          {isSaving ? tl("Saving Changes...") : tl("Save Changes")}
        </Button>
      </div>
    </form>
  );
}
