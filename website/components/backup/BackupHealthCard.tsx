"use client";

import { ShieldCheck, AlertTriangle, HardDrive, Cloud, CheckCircle, RefreshCw, Database, RotateCcw } from "lucide-react";
import type { BackupHealthStatus } from "@/types/backup";
import { Button } from "@/components/ui/Button";
import { formatLocalDateTime12Hour } from "@/lib/formatters";
import { useLanguage } from "@/lib/i18n-context";


interface BackupHealthCardProps {
  health: BackupHealthStatus | null;
  isLoading: boolean;
  onBackupNow: () => void;
  onTestBackup: () => void;
  onRestoreClick?: () => void;
  isBackingUp: boolean;
}

export function BackupHealthCard({
  health,
  isLoading,
  onBackupNow,
  onTestBackup,
  onRestoreClick,
  isBackingUp,
}: BackupHealthCardProps) {
  const { tl , tlf } = useLanguage();
  if (isLoading || !health) {
    return (
      <div style={{
        background: "var(--color-card)",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-lg)",
        padding: "1.5rem",
        boxShadow: "var(--shadow-sm)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        animation: "pulse 2s infinite ease-in-out",
      }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          <div style={{ height: "1.25rem", width: "12rem", background: "var(--color-surface)", borderRadius: "var(--radius-xs)" }}></div>
          <div style={{ height: "1rem", width: "18rem", background: "var(--color-surface)", borderRadius: "var(--radius-xs)" }}></div>
        </div>
        <div style={{ height: "2.25rem", width: "9rem", background: "var(--color-surface)", borderRadius: "var(--radius-xs)" }}></div>
      </div>
    );
  }

  const isHealthy = health.overall_status === "Healthy";

  if (health.hosted) {
    return (
      <div style={{ background: "var(--color-card)", border: "1px solid var(--color-border)", borderRadius: "var(--radius-lg)", padding: "1.25rem 1.5rem", boxShadow: "var(--shadow-sm)", display: "flex", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
        <div style={{ width: "48px", height: "48px", borderRadius: "var(--radius-md)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: isHealthy ? "rgba(22,163,74,0.1)" : "rgba(245,158,11,0.12)", color: isHealthy ? "var(--color-success)" : "var(--color-warning)" }}>
          {isHealthy ? <ShieldCheck size={24} /> : <AlertTriangle size={24} />}
        </div>
        <div style={{ flex: 1, minWidth: "220px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>{tl("Backup status")}</h2>
            <span style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", padding: "2px 8px", borderRadius: "9999px", background: isHealthy ? "var(--color-success-light)" : "var(--color-warning-light)", color: isHealthy ? "var(--color-success)" : "var(--color-warning)", border: `1px solid ${isHealthy ? "var(--color-success-border)" : "var(--color-warning-border)"}` }}>{tl(health.overall_status)}</span>
          </div>
          <p style={{ fontSize: "0.85rem", color: "var(--color-text-secondary)", margin: "0.35rem 0 0", lineHeight: 1.5 }}>
            {health.last_download_at
              ? <>{tl("Last backup downloaded")}: <strong style={{ color: "var(--color-text)" }}>{formatLocalDateTime12Hour(health.last_download_at)}</strong>{health.last_download_by ? <> {tl("by")} {health.last_download_by}</> : null} · {health.total_downloads ?? 0} {tl("backup downloads")}. {isHealthy ? tl("Your backup is up to date. Keep the downloaded file safe.") : tl("Download a fresh backup below.")}</>
              : <>{tl("No backup downloaded yet")}. {tl("Download your first backup below and keep the file safe.")}</>}
          </p>
        </div>
      </div>
    );
  }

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
      {/* Header Banner */}
      <div style={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: "1rem",
        paddingBottom: "1.25rem",
        borderBottom: "1px solid var(--color-border)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "var(--radius-md)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              background: isHealthy ? "rgba(22, 163, 74, 0.1)" : "rgba(245, 158, 11, 0.1)",
              color: isHealthy ? "var(--color-success)" : "var(--color-warning)",
            }}
          >
            {isHealthy ? <ShieldCheck size={24} /> : <AlertTriangle size={24} />}
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <h2 style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
                {tl("System Backup Health")} </h2>
              <span
                style={{
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  textTransform: "uppercase",
                  padding: "2px 8px",
                  borderRadius: "9999px",
                  background: isHealthy ? "var(--color-success-light)" : "var(--color-warning-light)",
                  color: isHealthy ? "var(--color-success)" : "var(--color-warning)",
                  border: `1px solid ${isHealthy ? "var(--color-success-border)" : "var(--color-warning-border)"}`,
                }}
              >
                {health.overall_status}
              </span>
            </div>
            <p style={{ fontSize: "0.78rem", color: "var(--color-text-secondary)", margin: "0.25rem 0 0" }}>
              {health.warning_message || tl("All local database backups are verified and up to date.")}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          <Button
            variant="outline"
            icon={<RefreshCw size={14} />}
            onClick={onTestBackup}
            disabled={isBackingUp}
          >
            {tl("Run Diagnostics")} </Button>
          {onRestoreClick && (
            <Button
              variant="outline"
              icon={<RotateCcw size={14} />}
              onClick={onRestoreClick}
              disabled={isBackingUp}
              style={{
                borderColor: "var(--color-primary)",
                color: "var(--color-primary)",
              }}
            >
              {tl("Restore Database")} </Button>
          )}
          <Button
            variant="primary"
            icon={<Database size={14} />}
            onClick={onBackupNow}
            isLoading={isBackingUp}
            disabled={isBackingUp}
          >
            {tl("Backup Now")} </Button>
        </div>
      </div>

      {/* Grid of Key Metrics */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: "1rem",
      }}>
        {/* Local Backup */}
        <div style={{
          padding: "1rem",
          borderRadius: "var(--radius-md)",
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
        }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.375rem",
            color: "var(--color-text-secondary)",
            fontSize: "0.6875rem",
            fontWeight: 700,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            marginBottom: "0.5rem",
          }}>
            <HardDrive size={14} color="var(--color-primary)" />
            <span>{tl("Local Backup")}</span>
          </div>
          <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)", wordBreak: "break-all" }}>
            {health.last_local_backup_at ? formatLocalDateTime12Hour(health.last_local_backup_at) : tl("No backup recorded")}
          </div>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.25rem",
            fontSize: "0.72rem",
            color: health.last_local_status === "Successful" ? "var(--color-success)" : "var(--color-error)",
            marginTop: "0.5rem",
            fontWeight: 600,
          }}>
            <CheckCircle size={12} />
            <span>{health.last_local_status || tl("Unknown")} ({health.total_local_backups}{' '}{tl("stored)")}</span>
          </div>
        </div>

        {/* Google Drive */}
        <div style={{
          padding: "1rem",
          borderRadius: "var(--radius-md)",
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
        }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.375rem",
            color: "var(--color-text-secondary)",
            fontSize: "0.6875rem",
            fontWeight: 700,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            marginBottom: "0.5rem",
          }}>
            <Cloud size={14} color="var(--color-info)" />
            <span>{tl("Google Drive Sync")}</span>
          </div>
          <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)", wordBreak: "break-all" }}>
            {health.last_cloud_backup_at ? formatLocalDateTime12Hour(health.last_cloud_backup_at) : tl("Cloud sync disabled")}
          </div>

          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.25rem",
            fontSize: "0.72rem",
            color: health.last_cloud_status === "Successful" ? "var(--color-success)" : "var(--color-text-muted)",
            marginTop: "0.5rem",
            fontWeight: 600,
          }}>
            <Cloud size={12} />
            <span>{health.last_cloud_status || tl("Not Synced")} ({health.total_cloud_backups}{' '}{tl("stored)")}</span>
          </div>
        </div>

        {/* Disk Space */}
        <div style={{
          padding: "1rem",
          borderRadius: "var(--radius-md)",
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
        }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.375rem",
            color: "var(--color-text-secondary)",
            fontSize: "0.6875rem",
            fontWeight: 700,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            marginBottom: "0.5rem",
          }}>
            <HardDrive size={14} color="var(--color-text-secondary)" />
            <span>{tl("Free Disk Space")}</span>
          </div>
          <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--color-text)" }}>
            {health.local_disk_free_gb}{' '}{tl("GB Free")}</div>
          <div style={{
            fontSize: "0.72rem",
            color: "var(--color-text-muted)",
            marginTop: "0.5rem",
          }}>
            {tl("Sufficient space for SQLite snapshots")} </div>
        </div>

        {/* Backup Freshness */}
        <div style={{
          padding: "1rem",
          borderRadius: "var(--radius-md)",
          background: "var(--color-surface)",
          border: "1px solid var(--color-border)",
        }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.375rem",
            color: "var(--color-text-secondary)",
            fontSize: "0.6875rem",
            fontWeight: 700,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            marginBottom: "0.5rem",
          }}>
            <ShieldCheck size={14} color="var(--color-success)" />
            <span>{tl("Data Protection")}</span>
          </div>
          <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)" }}>
            {health.backup_age_days === 0
              ? tl("Up to Date (Today)")
              : health.backup_age_days
              ? tlf("{0} day(s) ago", health.backup_age_days)
              : tl("No Backups Yet")}
          </div>
          <div style={{
            fontSize: "0.72rem",
            color: "var(--color-text-muted)",
            marginTop: "0.5rem",
          }}>
            {tl("SHA-256 integrity verified")} </div>
        </div>
      </div>
    </div>
  );
}
