"use client";

import React from "react";
import { CheckCircle2, XCircle, RefreshCw, ShieldCheck, HardDrive, Cloud } from "lucide-react";
import type { TestBackupResponse } from "@/types/backup";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useLanguage } from "@/lib/i18n-context";

interface TestBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLoading: boolean;
  testResult: TestBackupResponse | null;
  onRunTest: () => void;
}

export function TestBackupModal({
  isOpen,
  onClose,
  isLoading,
  testResult,
  onRunTest,
}: TestBackupModalProps) {
  const { tl } = useLanguage();
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <ShieldCheck size={18} color="var(--color-primary)" />
          <span>{tl("Backup Diagnostics")}</span>
        </div>
      }
      maxWidth="440px"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        {/* Diagnostic States */}
        {isLoading ? (
          <div style={{
            padding: "2rem 0",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.75rem",
            textAlign: "center",
          }}>
            <RefreshCw size={32} color="var(--color-primary)" className="animate-spin" />
            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)" }}>
              {tl("Running diagnostics cycle…")} </div>
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", margin: 0, maxWidth: "280px", lineHeight: 1.4 }}>{tl("Testing atomic write capabilities, SQLite integrity constraints, and read accessibility.")}</p>
          </div>
        ) : testResult ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {/* Local Storage diagnostic */}
            <div
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "var(--radius-md)",
                border: `1px solid ${testResult.local_verified ? "var(--color-success-border)" : "var(--color-error-border)"}`,
                background: testResult.local_verified ? "var(--color-success-light)" : "var(--color-error-light)",
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <HardDrive size={18} color="var(--color-primary)" style={{ flexShrink: 0 }} />
              <div style={{ fontSize: "0.75rem", flex: 1 }}>
                <div style={{ fontWeight: 700, color: testResult.local_verified ? "var(--color-success)" : "var(--color-error)" }}>
                  {tl("Local Storage Invariants")} </div>
                <div style={{ color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {testResult.local_verified ? tl("PASSED (Integrity OK & Read-Write success)") : tl("FAILED (Read or Write permission blocked)")}
                </div>
              </div>
              {testResult.local_verified ? (
                <CheckCircle2 size={18} color="var(--color-success)" />
              ) : (
                <XCircle size={18} color="var(--color-error)" />
              )}
            </div>

            {/* Cloud Storage diagnostic */}
            <div
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-border)",
                background: "var(--color-surface)",
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <Cloud size={18} color="var(--color-info)" style={{ flexShrink: 0 }} />
              <div style={{ fontSize: "0.75rem", flex: 1 }}>
                <div style={{ fontWeight: 700, color: "var(--color-text)" }}>
                  {tl("Cloud Synchronizer")} </div>
                <div style={{ color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {tl("Status:")} {testResult.details?.cloud_status || tl("Google Drive Disabled")}
                </div>
              </div>
              {testResult.cloud_verified ? (
                <CheckCircle2 size={18} color="var(--color-success)" />
              ) : (
                <span style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)", fontWeight: 600 }}>{tl("Skipped")}</span>
              )}
            </div>

            <p style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)", textAlign: "center", marginTop: "0.5rem", margin: 0 }}>{tl("All temporary verification files cleaned up. No live records were modified.")}</p>
          </div>
        ) : null}

        {/* Action Buttons */}
        <div style={{
          display: "flex",
          justifyContent: "flex-end",
          gap: "0.5rem",
          paddingTop: "0.75rem",
          borderTop: "1px solid var(--color-border)",
        }}>
          <Button type="button" variant="outline" onClick={onClose}>
            {tl("Close")} </Button>
          <Button
            type="button"
            variant="primary"
            onClick={onRunTest}
            disabled={isLoading}
            icon={<RefreshCw size={14} />}
          >
            {tl("Re-run Test")} </Button>
        </div>
      </div>
    </Modal>
  );
}
