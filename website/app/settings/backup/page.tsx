"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { Button } from "@/components/ui/Button";
import {
  DatabaseBackup,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Info,
} from "lucide-react";
import {
  getBackupHealth,
  getBackupSettings,
  updateBackupSettings,
  createBackup,
  getBackupHistory,
  restoreBackup,
  testBackup,
  getGoogleDriveStatus,
  setGoogleDriveFolder,
  clearGoogleDriveFolder,
  downloadBackupExport,
} from "@/lib/api";
import type {
  BackupHealthStatus,
  BackupSettings as BackupSettingsType,
  BackupRecord,
  GoogleDriveStatusResponse,
  TestBackupResponse,
  BackupSettingsUpdate,
} from "@/types/backup";
import { BackupHealthCard } from "@/components/backup/BackupHealthCard";
import { BackupHistoryTable } from "@/components/backup/BackupHistoryTable";
import { LocalBackupSettingsCard } from "@/components/backup/LocalBackupSettingsCard";
import { GoogleDriveSettingsCard } from "@/components/backup/GoogleDriveSettingsCard";
import { RestoreConfirmationModal } from "@/components/backup/RestoreConfirmationModal";
import { RestoreUploadModal } from "@/components/backup/RestoreUploadModal";
import { TestBackupModal } from "@/components/backup/TestBackupModal";
import { RestoreJsonSection } from "@/components/backup/RestoreJsonSection";
import { GoogleDriveOnlineCard } from "@/components/backup/GoogleDriveOnlineCard";
import { useLanguage } from "@/lib/i18n-context";

export default function BackupAndRestorePage() {
  const { tl , tlf } = useLanguage();
  const [health, setHealth] = useState<BackupHealthStatus | null>(null);
  const [settings, setSettings] = useState<BackupSettingsType | null>(null);
  const [history, setHistory] = useState<BackupRecord[]>([]);
  const [gdriveStatus, setGdriveStatus] = useState<GoogleDriveStatusResponse | null>(null);

  const [isLoadingHealth, setIsLoadingHealth] = useState(true);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isSavingGdrive, setIsSavingGdrive] = useState(false);

  const [destinationFilter, setDestinationFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedRestoreBackup, setSelectedRestoreBackup] = useState<BackupRecord | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [showTestModal, setShowTestModal] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestBackupResponse | null>(null);

  const [alertBanner, setAlertBanner] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const showAlert = (type: "success" | "error", message: string) => {
    setAlertBanner({ type, message });
    setTimeout(() => setAlertBanner(null), 6000);
  };

  const loadData = useCallback(async () => {
    try {
      setIsLoadingHealth(true);
      setIsLoadingHistory(true);
      const [hData, sData, histData, gdData] = await Promise.all([
        getBackupHealth(),
        getBackupSettings(),
        getBackupHistory({ page_size: 50 }),
        getGoogleDriveStatus(),
      ]);
      setHealth(hData);
      setSettings(sData);
      setHistory(histData.items);
      setGdriveStatus(gdData);
    } catch (err: any) {
      showAlert("error", err.message || tl("Failed to load backup status."));
    } finally {
      setIsLoadingHealth(false);
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const handleBackupNow = async () => {
    setIsBackingUp(true);
    try {
      const res = await createBackup("Both");
      showAlert(res.success ? "success" : "error", res.message || tl("Backup failed."));
      await loadData();
    } catch (err: any) {
      showAlert("error", err.message || tl("Failed to create backup."));
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleUpdateSettings = async (data: BackupSettingsUpdate) => {
    setIsSavingSettings(true);
    try {
      const updated = await updateBackupSettings(data);
      setSettings(updated);
      showAlert("success", tl("Backup settings updated successfully."));
      await loadData();
    } catch (err: any) {
      showAlert("error", err.message || tl("Failed to update backup settings."));
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSaveGoogleDrivePath = async (folderPath: string) => {
    setIsSavingGdrive(true);
    try {
      const updated = await setGoogleDriveFolder(folderPath);
      setGdriveStatus(updated);
      showAlert("success", tl("Google Drive backup folder updated successfully."));
      await loadData();
    } catch (err: any) {
      showAlert("error", err.message || tl("Failed to update Google Drive folder."));
    } finally {
      setIsSavingGdrive(false);
    }
  };

  const handleClearGoogleDrivePath = async () => {
    setIsSavingGdrive(true);
    try {
      const updated = await clearGoogleDriveFolder();
      setGdriveStatus(updated);
      showAlert("success", tl("Google Drive backup folder cleared."));
      await loadData();
    } catch (err: any) {
      showAlert("error", err.message || tl("Failed to clear Google Drive folder."));
    } finally {
      setIsSavingGdrive(false);
    }
  };


  const handleRunTestBackup = async () => {
    setShowTestModal(true);
    setIsTesting(true);
    try {
      const res = await testBackup();
      setTestResult(res);
    } catch (err: any) {
      showAlert("error", err.message || tl("Test backup failed."));
    } finally {
      setIsTesting(false);
    }
  };

  const handleExecuteRestore = async (backupId: number) => {
    setIsRestoring(true);
    try {
      const res = await restoreBackup(backupId, true);
      if (res.success) {
        showAlert("success", tlf("Database restored from '{0}'. Safety snapshot created.", res.restored_backup.filename));
        setSelectedRestoreBackup(null);
        await loadData();
      }
    } catch (err: any) {
      showAlert("error", err.message || tl("Restore failed. Previous database preserved."));
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Database Backup & Safety")}
        description={tl("Download a JSON backup of your school data and keep it safe.")}
        icon={<DatabaseBackup size={24} color="#fff" />}
        accentColor="#059669"
        accentBg="#F0FDF4"
        tag={tl("Data Safety")}
        adminOnly={true}
        actions={

          <Button
            variant="outline"
            icon={<RefreshCw size={14} />}
            onClick={loadData}
            style={{
              background: "rgba(255,255,255,0.15)",
              color: "#fff",
              border: "1px solid rgba(255,255,255,0.3)",
            }}
          >
            {tl("Refresh")} </Button>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>

          {/* Alert Banner */}
          {alertBanner && (
            <div style={{
              padding: "0.875rem 1.125rem",
              borderRadius: "var(--radius-md)",
              border: `1px solid ${alertBanner.type === "success" ? "var(--color-success-border)" : "var(--color-error-border)"}`,
              background: alertBanner.type === "success" ? "var(--color-success-light)" : "var(--color-error-light)",
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                {alertBanner.type === "success"
                  ? <CheckCircle2 size={18} color="var(--color-success)" />
                  : <AlertCircle size={18} color="var(--color-error)" />
                }
                <span style={{
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  color: alertBanner.type === "success" ? "var(--color-success)" : "var(--color-error)",
                  whiteSpace: "pre-line",
                  lineHeight: 1.5,
                }}>
                  {tl(String(alertBanner.message ?? ""))}
                </span>

              </div>
              <button
                onClick={() => setAlertBanner(null)}
                style={{
                  fontSize: "0.75rem", fontWeight: 600,
                  color: alertBanner.type === "success" ? "var(--color-success)" : "var(--color-error)",
                  opacity: 0.75, background: "none", border: "none", cursor: "pointer",
                }}
              >
                {tl("Dismiss")} </button>
            </div>
          )}

          {/* Health Card */}
          <BackupHealthCard
            health={health}
            isLoading={isLoadingHealth}
            onBackupNow={handleBackupNow}
            onTestBackup={handleRunTestBackup}
            onRestoreClick={() => setShowUploadModal(true)}
            isBackingUp={isBackingUp}
          />

          {/* One-click cloud backup download */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap", padding: "1rem 1.125rem", backgroundColor: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)" }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.9375rem" }}>{tl("Download Full Backup")}</div>
              <div style={{ fontSize: "0.8125rem", opacity: 0.8, marginTop: "0.25rem" }}>
                {tl("One file with all students, fees and payments. Keep it safe — your school owns its data.")} {tl("Keep the file safe, for example in Google Drive or on a USB. Download a fresh backup every week.")}</div>
            </div>
            <Button onClick={async () => {
              try {
                await downloadBackupExport();
                showAlert("success", tl("Backup downloaded successfully."));
                await loadData();
              } catch (err: any) {
                showAlert("error", err?.message || tl("Backup could not be prepared. Please try again."));
              }
            }}>
              {tl("Download Backup")} </Button>
          </div>

          <GoogleDriveOnlineCard onChanged={loadData} />

          {/* Restore from downloaded JSON backup (dry-run preview first) */}
          <RestoreJsonSection onRestored={loadData} />

          {/* Important Backup Responsibility Notice */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "0.75rem",
              padding: "0.875rem 1.125rem",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
            }}
          >
            <Info size={18} color="var(--color-primary)" style={{ flexShrink: 0, marginTop: "2px" }} />
            <div style={{ fontSize: "0.8125rem", lineHeight: 1.5, color: "var(--color-text-secondary)" }}>
              <strong style={{ color: "var(--color-text)" }}>{tl("Important:")}</strong>{' '}{tl("Backups are provided as a data-protection feature. Please periodically verify that your backups are being created successfully and can be restored. Maintaining reliable backups remains the user's responsibility.")}</div>
          </div>

          {health?.hosted && (
            <details style={{ padding: "0.875rem 1.125rem", backgroundColor: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)" }}>
              <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: "0.875rem", minHeight: "44px", display: "flex", alignItems: "center" }}>{tl("Desktop version options")}</summary>
              <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", lineHeight: 1.6, margin: "0.5rem 0 0" }}>
                {tl("Local folders and scheduled snapshots work only in the desktop version. On this online version, use Download Full Backup or Google Drive Backup above.")}
              </p>
            </details>
          )}

          {/* Settings Grid (desktop version only) */}
          {health && !health.hosted && (<>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "1.25rem" }}>

            <LocalBackupSettingsCard
              settings={settings}
              onUpdate={handleUpdateSettings}
              isSaving={isSavingSettings}
            />
            <GoogleDriveSettingsCard
              status={gdriveStatus}
              onSavePath={handleSaveGoogleDrivePath}
              onClearPath={handleClearGoogleDrivePath}
              isLoading={isSavingGdrive}
            />

          </div>

          {/* Archive & History */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
            <div>
              <h2 style={{ fontSize: "1rem", fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.25rem", letterSpacing: "-0.01em" }}>
                {tl("Backup Archive & Restore History")} </h2>
              <p style={{ fontSize: "0.78125rem", color: "var(--color-text-secondary)", margin: 0 }}>
                {tl("Select any verified snapshot to view checksums or perform a safe database restore.")} </p>
            </div>
            <BackupHistoryTable
              records={history}
              isLoading={isLoadingHistory}
              onRestoreClick={(rec) => setSelectedRestoreBackup(rec)}
              destinationFilter={destinationFilter}
              onDestinationChange={setDestinationFilter}
              statusFilter={statusFilter}
              onStatusChange={setStatusFilter}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
            />
          </div>
          </>)}

          {/* Modals */}
          <RestoreUploadModal
            isOpen={showUploadModal}
            onClose={() => setShowUploadModal(false)}
            onRestoreSuccess={loadData}
          />
          <RestoreConfirmationModal
            backup={selectedRestoreBackup}
            isOpen={Boolean(selectedRestoreBackup)}
            onClose={() => setSelectedRestoreBackup(null)}
            onConfirmRestore={handleExecuteRestore}
            isRestoring={isRestoring}
          />
          <TestBackupModal
            isOpen={showTestModal}
            onClose={() => setShowTestModal(false)}
            isLoading={isTesting}
            testResult={testResult}
            onRunTest={handleRunTestBackup}
          />
        </div>
      </SettingsPageShell>
    </AppShell>
  );
}
