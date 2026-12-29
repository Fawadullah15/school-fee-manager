"use client";

import React, { useState } from "react";
import { AlertTriangle, RotateCcw, ShieldCheck } from "lucide-react";
import type { BackupRecord } from "@/types/backup";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useLanguage } from "@/lib/i18n-context";

interface RestoreConfirmationModalProps {
  backup: BackupRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirmRestore: (backupId: number) => Promise<void>;
  isRestoring: boolean;
}

export function RestoreConfirmationModal({
  backup,
  isOpen,
  onClose,
  onConfirmRestore,
  isRestoring,
}: RestoreConfirmationModalProps) {
  const { tl } = useLanguage();
  const [confirmedLoss, setConfirmedLoss] = useState(false);

  if (!backup) return null;

  const handleConfirm = async () => {
    if (!confirmedLoss) return;
    await onConfirmRestore(backup.id);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-error)" }}>
          <AlertTriangle size={18} />
          <span>{tl("Confirm System Restore?")}</span>
        </div>
      }
      maxWidth="480px"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        {/* Warning Details */}
        <div style={{
          padding: "1rem",
          borderRadius: "var(--radius-md)",
          background: "var(--color-error-light)",
          border: "1px solid var(--color-error-border)",
        }}>
          <p style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-error)", margin: "0 0 0.5rem 0" }}>
            {tl("HIGH-RISK OPERATION: Overwrites current database state!")} </p>
          <div style={{
            padding: "0.75rem",
            borderRadius: "var(--radius-xs)",
            background: "var(--color-bg)",
            border: "1px solid var(--color-border)",
            fontFamily: "monospace",
            fontSize: "0.72rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem",
            color: "var(--color-text)",
          }}>
            <div><span style={{ color: "var(--color-text-secondary)" }}>{tl("File:")}</span> {backup.filename}</div>
            <div><span style={{ color: "var(--color-text-secondary)" }}>{tl("Date:")}</span> {new Date(backup.created_at).toLocaleString()}</div>
            <div><span style={{ color: "var(--color-text-secondary)" }}>{tl("Source:")}</span> {backup.destination}</div>
            <div>
              <span style={{ color: "var(--color-text-secondary)" }}>{tl("SHA-256:")}</span>{" "}
              {backup.checksum_sha256 ? `${backup.checksum_sha256.substring(0, 24)}…` : tl("Verified")}
            </div>
          </div>
          <p style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)", margin: "0.5rem 0 0 0", lineHeight: 1.4 }}>{tl("Any fee configuration, student registrations, or payments recorded")}{' '}<strong>{tl("after")}</strong>{' '}{tl("this snapshot's creation date will be permanently deleted.")}</p>
        </div>

        {/* Safety Guarantee Info */}
        <div style={{
          padding: "0.875rem 1rem",
          borderRadius: "var(--radius-md)",
          background: "var(--color-success-light)",
          border: "1px solid var(--color-success-border)",
          display: "flex",
          alignItems: "flex-start",
          gap: "0.5rem",
        }}>
          <ShieldCheck size={18} color="var(--color-success)" style={{ flexShrink: 0, marginTop: "2px" }} />
          <div>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--color-success)" }}>
              {tl("Pre-Restore Snapshot Security")} </span>
            <p style={{ fontSize: "0.72rem", color: "var(--color-success)", margin: "0.125rem 0 0 0", opacity: 0.9, lineHeight: 1.4 }}>{tl("The system will automatically snapshot your current database before starting the restore. If the restoration cycle fails, the current state rolls back automatically.")}</p>
          </div>
        </div>

        {/* Confirm Loss check */}
        <label style={{
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
          cursor: "pointer",
          fontSize: "0.78rem",
          userSelect: "none",
          color: "var(--color-text)",
        }}>
          <input
            type="checkbox"
            checked={confirmedLoss}
            onChange={(e) => setConfirmedLoss(e.target.checked)}
            style={{ width: "16px", height: "16px", cursor: "pointer" }}
          />
          <span>{tl("I accept that current database records will be replaced.")}</span>
        </label>

        {/* Action Buttons */}
        <div style={{
          display: "flex",
          justifyContent: "flex-end",
          gap: "0.5rem",
          paddingTop: "0.75rem",
          borderTop: "1px solid var(--color-border)",
        }}>
          <Button type="button" variant="outline" onClick={onClose} disabled={isRestoring}>
            {tl("Cancel")} </Button>
          <Button
            type="button"
            variant="primary"
            onClick={handleConfirm}
            disabled={!confirmedLoss || isRestoring}
            isLoading={isRestoring}
            icon={<RotateCcw size={14} />}
            style={{ background: "var(--color-error)", color: "#fff", borderColor: "var(--color-error-border)" }}
          >
            {tl("Confirm & Restore")} </Button>
        </div>
      </div>
    </Modal>
  );
}
