"use client";

import React, { useState, useEffect } from "react";
import { Cloud, CheckCircle, XCircle, Folder, Save, Trash2, AlertTriangle, Info } from "lucide-react";
import type { GoogleDriveStatusResponse } from "@/types/backup";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useLanguage } from "@/lib/i18n-context";

interface GoogleDriveSettingsCardProps {
  status: GoogleDriveStatusResponse | null;
  onSavePath: (folderPath: string) => Promise<void>;
  onClearPath: () => Promise<void>;
  isLoading: boolean;
}

export function GoogleDriveSettingsCard({
  status,
  onSavePath,
  onClearPath,
  isLoading,
}: GoogleDriveSettingsCardProps) {
  const { tl } = useLanguage();
  const [folderPathInput, setFolderPathInput] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [pathError, setPathError] = useState("");

  useEffect(() => {
    if (status?.folder_path) {
      setFolderPathInput(status.folder_path);
    } else {
      setFolderPathInput("");
    }
    setIsDirty(false);
  }, [status?.folder_path]);

  const isConfigured = status?.is_configured ?? false;
  const folderExists = status?.folder_exists ?? false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = folderPathInput.trim();
    if (!value) return;
    if (/^https?:\/\//i.test(value) || value.toLowerCase().includes("drive.google.com")) {
      setPathError(tl("That is a web link, not a folder on this computer. Enter the local Google Drive for Desktop folder path, for example G:\\My Drive\\SchoolBackups."));
      return;
    }
    setPathError("");
    await onSavePath(value);
    setIsDirty(false);
  };

  const handleClear = async () => {
    await onClearPath();
    setFolderPathInput("");
    setIsDirty(false);
  };

  return (
    <div
      style={{
        background: "var(--color-card)",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-lg)",
        padding: "1.5rem",
        boxShadow: "var(--shadow-sm)",
        display: "flex",
        flexDirection: "column",
        gap: "1.25rem",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          paddingBottom: "1rem",
          borderBottom: "1px solid var(--color-border)",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "var(--radius-md)",
              background: "rgba(59, 130, 246, 0.1)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--color-info)",
            }}
          >
            <Cloud size={20} />
          </div>
          <div>
            <h3 style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
              {tl("Google Drive Backup")} </h3>
            <p style={{ fontSize: "0.78rem", color: "var(--color-text-secondary)", margin: "0.125rem 0 0" }}>{tl("Mirror database backups to Google Drive for Desktop for cloud redundancy.")}</p>
          </div>
        </div>

        {/* Status Badge */}
        <span
          style={{
            fontSize: "0.72rem",
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            gap: "0.375rem",
            padding: "4px 10px",
            borderRadius: "9999px",
            background: !isConfigured
              ? "var(--color-surface)"
              : folderExists
              ? "var(--color-success-light)"
              : "var(--color-warning-light)",
            color: !isConfigured
              ? "var(--color-text-muted)"
              : folderExists
              ? "var(--color-success)"
              : "var(--color-warning)",
            border: `1px solid ${
              !isConfigured
                ? "var(--color-border)"
                : folderExists
                ? "var(--color-success-border)"
                : "var(--color-warning-border)"
            }`,
          }}
        >
          {!isConfigured ? (
            <>
              <XCircle size={12} />
              {tl("Google Drive backup not configured")} </>
          ) : folderExists ? (
            <>
              <CheckCircle size={12} />
              {tl("Google Drive backup enabled")} </>
          ) : (
            <>
              <AlertTriangle size={12} />
              {tl("Folder unavailable")} </>
          )}
        </span>
      </div>

      {/* Form & Input */}
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        <div>
          <label
            style={{
              display: "block",
              fontSize: "0.78125rem",
              fontWeight: 600,
              color: "var(--color-text)",
              marginBottom: "0.375rem",
            }}
          >
            {tl("Google Drive Backup Folder")} </label>
          <div style={{ position: "relative" }}>
            <input
              type="text"
              placeholder={tl("e.g. G:\\My Drive\\School Fee Manager Backups or C:\\Users\\School\\Google Drive\\Backups")}
              value={folderPathInput}
              onChange={(e) => {
                setFolderPathInput(e.target.value);
                setIsDirty(true);
              }}
              style={{
                width: "100%",
                padding: "0.625rem 0.75rem 0.625rem 2.25rem",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-border)",
                background: "var(--color-surface)",
                fontSize: "0.8125rem",
                color: "var(--color-text)",
                fontFamily: "monospace",
                outline: "none",
              }}
            />
            <Folder
              size={15}
              style={{
                position: "absolute",
                left: "0.75rem",
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--color-text-muted)",
              }}
            />
          </div>
          {pathError && <p role="alert" style={{ fontSize: "0.78rem", color: "var(--color-error)", marginTop: "0.375rem", lineHeight: 1.4, fontWeight: 600 }}>{pathError}</p>}
          <p style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)", marginTop: "0.375rem", lineHeight: 1.4 }}>{tl("Enter the local folder path synchronized by")}{' '}<strong>{tl("Google Drive for Desktop")}</strong>{' '}{tl("on this machine. When you create a backup, the software automatically copies the exact snapshot into this folder.")}</p>
        </div>

        {/* Warning if configured path doesn't exist */}
        {isConfigured && !folderExists && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "0.5rem",
              padding: "0.625rem 0.75rem",
              borderRadius: "var(--radius-md)",
              background: "var(--color-warning-light)",
              border: "1px solid var(--color-warning-border)",
              fontSize: "0.75rem",
              color: "var(--color-warning)",
            }}
          >
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: "2px" }} />
            <span>{tl("The configured folder path was not found. Please make sure Google Drive for Desktop is running and the folder exists on this computer.")}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: "0.5rem",
            borderTop: "1px solid var(--color-border)",
            flexWrap: "wrap",
            gap: "0.5rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.72rem", color: "var(--color-text-muted)" }}>
            <Info size={13} color="var(--color-info)" />
            <span>{tl("No Google account login, API keys, or OAuth credentials required.")}</span>
          </div>

          <div style={{ display: "flex", gap: "0.5rem" }}>
            {isConfigured && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                icon={<Trash2 size={13} />}
                onClick={handleClear}
                disabled={isLoading}
                style={{ color: "var(--color-error)", borderColor: "var(--color-error-border)" }}
              >
                {tl("Clear Folder")} </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              size="sm"
              icon={<Save size={13} />}
              disabled={isLoading || (!isDirty && isConfigured)}
            >
              {tl("Save Folder")} </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

