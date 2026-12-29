"use client";

import React, { useState } from "react";
import { HardDrive, Save, CheckCircle2, Folder } from "lucide-react";
import type { BackupSettings, BackupSettingsUpdate } from "@/types/backup";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useLanguage } from "@/lib/i18n-context";

interface LocalBackupSettingsCardProps {
  settings: BackupSettings | null;
  onUpdate: (data: BackupSettingsUpdate) => Promise<void>;
  isSaving: boolean;
}

export function LocalBackupSettingsCard({
  settings,
  onUpdate,
  isSaving,
}: LocalBackupSettingsCardProps) {
  const { tl } = useLanguage();
  const [autoEnabled, setAutoEnabled] = useState<boolean>(settings?.auto_backup_enabled ?? true);
  const [frequency, setFrequency] = useState<string>(settings?.backup_frequency ?? tl("Daily"));
  const [retention, setRetention] = useState<number>(settings?.retention_count ?? 30);
  const [backupPath, setBackupPath] = useState<string>(settings?.local_backup_path ?? "backups/local");
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Sync state if settings prop changes
  React.useEffect(() => {
    if (settings) {
      setAutoEnabled(settings.auto_backup_enabled);
      setFrequency(settings.backup_frequency);
      setRetention(settings.retention_count);
      setBackupPath(settings.local_backup_path);
    }
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdate({
      auto_backup_enabled: autoEnabled,
      backup_frequency: frequency,
      retention_count: Number(retention),
      local_backup_path: backupPath,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  return (
    <div style={{
      background: "var(--color-card)",
      border: "1px solid var(--color-border)",
      borderRadius: "var(--radius-lg)",
      padding: "1.5rem",
      boxShadow: "var(--shadow-sm)",
      display: "flex",
      flexDirection: "column",
      gap: "1.5rem",
    }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: "0.75rem",
        paddingBottom: "1rem",
        borderBottom: "1px solid var(--color-border)",
      }}>
        <div style={{
          width: "40px",
          height: "40px",
          borderRadius: "var(--radius-md)",
          background: "rgba(37, 99, 235, 0.1)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "var(--color-primary)",
        }}>
          <HardDrive size={20} />
        </div>
        <div>
          <h3 style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
            {tl("Local Backup & Schedule Configuration")} </h3>
          <p style={{ fontSize: "0.78rem", color: "var(--color-text-secondary)", margin: "0.125rem 0 0" }}>{tl("Configure local backup folder, scheduler, and multi-version retention limits.")}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        {/* Automatic Backup Switch */}
        <div style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "1rem",
          borderRadius: "var(--radius-md)",
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
        }}>
          <div>
            <div style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-text)" }}>
              {tl("Automated Scheduled Backups")} </div>
            <div style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)", marginTop: "0.125rem" }}>{tl("Backs up database in the background without interrupting cashier workflows.")}</div>
          </div>
          <button
            type="button"
            onClick={() => setAutoEnabled(!autoEnabled)}
            style={{
              width: "44px",
              height: "24px",
              borderRadius: "12px",
              background: autoEnabled ? "var(--color-primary)" : "var(--color-border)",
              border: "none",
              cursor: "pointer",
              position: "relative",
              transition: "background 0.2s",
              flexShrink: 0,
            }}
          >
            <span style={{
              position: "absolute",
              top: "3px",
              left: autoEnabled ? "23px" : "3px",
              width: "18px",
              height: "18px",
              borderRadius: "50%",
              background: "#fff",
              transition: "left 0.2s",
              boxShadow: "0 1px 3px rgba(0,0,0,0.15)",
            }} />
          </button>
        </div>

        {/* Frequency & Retention Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
          <div>
            <label style={{ display: "block", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-secondary)", marginBottom: "0.375rem" }}>
              {tl("Backup Frequency")} </label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value)}
              disabled={!autoEnabled}
              style={{
                width: "100%",
                padding: "0.5rem 0.75rem",
                fontSize: "0.8125rem",
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-sm)",
                color: "var(--color-text)",
                outline: "none",
                opacity: autoEnabled ? 1 : 0.5,
              }}
            >
              <option value="Daily">{tl("Daily (Recommended)")}</option>
              <option value="Weekly">{tl("Weekly")}</option>
            </select>
            <p style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)", marginTop: "0.25rem", margin: "0.25rem 0 0" }}>
              {tl("Triggers on startup and in background cycles.")} </p>
          </div>

          <div>
            <label style={{ display: "block", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-secondary)", marginBottom: "0.375rem" }}>
              {tl("Retention Count")} </label>
            <Input
              type="number"
              min={1}
              max={500}
              value={retention}
              onChange={(e) => setRetention(Number(e.target.value))}
            />
            <p style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)", marginTop: "0.25rem", margin: "0.25rem 0 0" }}>{tl("Keep last N snapshots before pruning older ones.")}</p>
          </div>
        </div>

        {/* Backup Directory Path */}
        <div>
          <label style={{ display: "block", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "var(--color-text-secondary)", marginBottom: "0.375rem" }}>
            {tl("Local Storage Folder Path")} </label>
          <div style={{ position: "relative" }}>
            <Folder size={14} style={{
              position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)",
              color: "var(--color-text-muted)", pointerEvents: "none",
            }} />
            <input
              type="text"
              value={backupPath}
              onChange={(e) => setBackupPath(e.target.value)}
              style={{
                width: "100%",
                paddingLeft: "32px",
                paddingRight: "12px",
                paddingTop: "0.5rem",
                paddingBottom: "0.5rem",
                fontSize: "0.8125rem",
                fontFamily: "monospace",
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-sm)",
                color: "var(--color-text)",
                outline: "none",
              }}
              placeholder={tl("e.g. backups/local")}
            />
          </div>
          <p style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)", marginTop: "0.25rem", margin: "0.25rem 0 0" }}>{tl("Platform-safe directory. Supports absolute paths (e.g. D:\\SchoolBackups).")}</p>
        </div>

        {/* Action Button */}
        <div style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingTop: "0.5rem",
          borderTop: "1px solid var(--color-border)",
          marginTop: "0.5rem",
        }}>
          {savedSuccess ? (
            <span style={{ fontSize: "0.75rem", color: "var(--color-success)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
              <CheckCircle2 size={14} />
              {tl("Settings saved successfully")} </span>
          ) : (
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
              {tl("Applied to all future backup runs")} </span>
          )}

          <Button
            type="submit"
            variant="primary"
            icon={<Save size={14} />}
            isLoading={isSaving}
          >
            {tl("Save Settings")} </Button>
        </div>
      </form>
    </div>
  );
}
