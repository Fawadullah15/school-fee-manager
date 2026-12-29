"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { getSecuritySettings, updateSecuritySettings } from "@/lib/api";
import { SecuritySettings } from "@/types/auth";
import { Timer, ShieldAlert, Save, Info } from "lucide-react";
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
    <div style={{
      background: "var(--color-card)",
      border: "1px solid var(--color-border)",
      borderRadius: "var(--radius-lg)",
      overflow: "hidden",
      boxShadow: "var(--shadow-sm)",
    }}>
      <div style={{
        padding: "1.125rem 1.5rem",
        borderBottom: "1px solid var(--color-border)",
        background: "var(--color-surface)",
        display: "flex", alignItems: "center", gap: "0.75rem",
      }}>
        <div style={{
          width: "34px", height: "34px", borderRadius: "var(--radius-sm)",
          background: iconBg, color: iconColor,
          display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
        }}>
          {icon}
        </div>
        <div>
          <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--color-text)", lineHeight: 1.2 }}>{title}</div>
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "0.125rem" }}>{description}</div>
        </div>
      </div>
      <div style={{ padding: "1.5rem" }}>{children}</div>
    </div>
  );
}

function InfoNote({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      display: "flex", alignItems: "flex-start", gap: "0.5rem",
      padding: "0.75rem 1rem", borderRadius: "var(--radius-sm)",
      background: "var(--color-info-light)", border: "1px solid var(--color-info-border)",
      marginTop: "1rem",
    }}>
      <Info size={14} color="var(--color-info)" style={{ flexShrink: 0, marginTop: "1px" }} />
      <p style={{ fontSize: "0.75rem", color: "var(--color-info)", margin: 0, lineHeight: 1.5 }}>{children}</p>
    </div>
  );
}

export function SecuritySettingsForm() {
  const { tl } = useLanguage();
  const { success, error } = useToast();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [settings, setSettings] = useState<SecuritySettings>({
    inactivity_timeout_minutes: 15,
    max_failed_attempts: 5,
    lockout_minutes: 5,
  });

  useEffect(() => { loadSettings(); }, []);

  const loadSettings = async () => {
    setIsLoading(true);
    try {
      const data = await getSecuritySettings();
      setSettings(data);
    } catch (err: any) {
      error(tl("Settings Load Error"), err.message || tl("Failed to load security settings."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const updated = await updateSecuritySettings(settings);
      setSettings(updated);
      success(tl("Settings Saved"), tl("Security settings updated successfully."));
    } catch (err: any) {
      error(tl("Save Failed"), err.message || tl("Failed to update security settings."));
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div style={{
        padding: "3rem", textAlign: "center",
        color: "var(--color-text-secondary)", fontSize: "0.875rem",
      }}>
        {tl("Loading security settings…")} </div>
    );
  }

  return (
    <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

      {/* 1. Session Timeout */}
      <SectionCard
        icon={<Timer size={18} />}
        iconColor="#0284C7"
        iconBg="#F0F9FF"
        title={tl("Session Inactivity Auto-Logout")}
        description={tl("Automatically sign out staff after a period of keyboard and mouse inactivity")}
      >
        <div style={{ maxWidth: "400px" }}>
          <Select
            label={tl("Inactivity Timeout")}
            value={String(settings.inactivity_timeout_minutes)}
            onChange={(e) => setSettings({ ...settings, inactivity_timeout_minutes: parseInt(e.target.value, 10) })}
            options={[
              { value: "5",  label: tl("5 Minutes — High Security") },
              { value: "15", label: tl("15 Minutes — Recommended") },
              { value: "30", label: tl("30 Minutes") },
              { value: "60", label: tl("60 Minutes (1 Hour)") },
              { value: "0",  label: tl("Never — Manual Logout Only") },
            ]}
          />
        </div>
        <InfoNote>
          {tl("When a staff member steps away from the computer, the system will automatically lock the session after the selected idle time. A PIN will be required to resume.")} </InfoNote>
      </SectionCard>

      {/* 2. Failed Login Lockout */}
      <SectionCard
        icon={<ShieldAlert size={18} />}
        iconColor="#DC2626"
        iconBg="#FEF2F2"
        title={tl("Failed Login Protection & Lockout")}
        description={tl("Temporarily lock accounts after repeated invalid PIN entries to prevent brute-force attacks")}
      >
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", maxWidth: "520px" }}>
          <Select
            label={tl("Maximum Failed Attempts")}
            value={String(settings.max_failed_attempts)}
            onChange={(e) => setSettings({ ...settings, max_failed_attempts: parseInt(e.target.value, 10) })}
            options={[
              { value: "3",  label: tl("3 Attempts — Strict") },
              { value: "5",  label: tl("5 Attempts — Recommended") },
              { value: "10", label: tl("10 Attempts — Lenient") },
            ]}
          />
          <Select
            label={tl("Lockout Duration")}
            value={String(settings.lockout_minutes)}
            onChange={(e) => setSettings({ ...settings, lockout_minutes: parseInt(e.target.value, 10) })}
            options={[
              { value: "5",  label: tl("5 Minutes") },
              { value: "15", label: tl("15 Minutes") },
              { value: "30", label: tl("30 Minutes") },
            ]}
          />
        </div>
        <InfoNote>{tl("After the configured number of failed PIN attempts, the account will be temporarily locked for the selected duration. An Administrator can unlock accounts manually from the Staff Accounts page.")}</InfoNote>
      </SectionCard>

      {/* Save */}
      <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "0.25rem" }}>
        <Button type="submit" variant="primary" icon={<Save size={15} />} isLoading={isSaving}>
          {tl("Save Security Settings")} </Button>
      </div>
    </form>
  );
}
