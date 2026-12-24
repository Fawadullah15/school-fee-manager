"use client";

import React, { useState, useRef } from "react";
import {
  Upload,
  FileCheck,
  AlertTriangle,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  Users,
  CreditCard,
  FileText,
  School,
  X,
  RefreshCw,
  HelpCircle,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { uploadBackupForPreview, restoreFromUploadedBackup } from "@/lib/api";
import type { RestorePreviewResponse } from "@/types/backup";

interface RestoreUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestoreSuccess: () => void;
}

type ModalStep = "select" | "validating" | "preview" | "restoring" | "success" | "error";

export function RestoreUploadModal({
  isOpen,
  onClose,
  onRestoreSuccess,
}: RestoreUploadModalProps) {
  const [step, setStep] = useState<ModalStep>("select");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<RestorePreviewResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedLoss, setConfirmedLoss] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [countdown, setCountdown] = useState(3);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const resetModal = () => {
    setStep("select");
    setSelectedFile(null);
    setPreviewData(null);
    setErrorMessage(null);
    setConfirmedLoss(false);
    setIsDragOver(false);
    setCountdown(3);
  };

  const handleClose = () => {
    if (step === "restoring") return;
    resetModal();
    onClose();
  };

  const processSelectedFile = async (file: File) => {
    setSelectedFile(file);
    setStep("validating");
    setErrorMessage(null);

    try {
      const preview = await uploadBackupForPreview(file);
      if (preview.is_valid && preview.temp_file_token) {
        setPreviewData(preview);
        setStep("preview");
      } else {
        setErrorMessage(
          preview.error_message ||
            "This file is not a valid School Fee Management database or is not compatible with this version."
        );
        setStep("error");
      }
    } catch (err: any) {
      setErrorMessage(
        err.message ||
          "This file is not a valid School Fee Management database or is not compatible with this version."
      );
      setStep("error");
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      processSelectedFile(files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processSelectedFile(files[0]);
    }
  };

  const handleExecuteRestore = async () => {
    if (!previewData?.temp_file_token || !confirmedLoss) return;

    setStep("restoring");
    try {
      const res = await restoreFromUploadedBackup(previewData.temp_file_token, true);
      if (res.success) {
        setStep("success");
        onRestoreSuccess();

        // Start countdown to reload
        let remaining = 3;
        const timer = setInterval(() => {
          remaining -= 1;
          setCountdown(remaining);
          if (remaining <= 0) {
            clearInterval(timer);
            window.location.reload();
          }
        }, 1000);
      }
    } catch (err: any) {
      setErrorMessage(
        err.message ||
          "The database could not be restored. Your current data has not been replaced."
      );
      setStep("error");
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", color: "var(--color-text)" }}>
          <RotateCcw size={18} color="var(--color-primary)" />
          <span style={{ fontWeight: 700 }}>Restore Database from Backup</span>
        </div>
      }
      maxWidth="540px"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

        {/* Step 1: Select / Drop File */}
        {step === "select" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: 0, lineHeight: 1.5 }}>
              Select a valid database backup file (<code>.db</code>, <code>.sqlite</code>) from your computer, USB drive, or external storage.
            </p>

            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: `2px dashed ${isDragOver ? "var(--color-primary)" : "var(--color-border)"}`,
                borderRadius: "var(--radius-lg)",
                background: isDragOver ? "rgba(37, 99, 235, 0.05)" : "var(--color-surface)",
                padding: "2.5rem 1.5rem",
                textAlign: "center",
                cursor: "pointer",
                transition: "all 0.2s ease",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "0.75rem",
              }}
            >
              <div
                style={{
                  width: "48px",
                  height: "48px",
                  borderRadius: "50%",
                  background: "var(--color-primary-light)",
                  color: "var(--color-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Upload size={24} />
              </div>
              <div>
                <span style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)" }}>
                  Click to browse or drag & drop backup file
                </span>
                <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: "0.25rem 0 0" }}>
                  Supports SQLite database snapshots (*.db, *.sqlite)
                </p>
              </div>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileInputChange}
                accept=".db,.sqlite,.sqlite3"
                style={{ display: "none" }}
              />
            </div>

            <div style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "0.625rem",
              padding: "0.75rem 1rem",
              background: "var(--color-surface)",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-border)",
            }}>
              <HelpCircle size={16} color="var(--color-text-muted)" style={{ flexShrink: 0, marginTop: "2px" }} />
              <p style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)", margin: 0, lineHeight: 1.4 }}>
                This is ideal when moving from an old computer to a new computer, or recovering school financial data after reinstalling the system.
              </p>
            </div>
          </div>
        )}

        {/* Step 2: Validating */}
        {step === "validating" && (
          <div style={{
            padding: "3rem 1.5rem",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "1rem",
            textAlign: "center",
          }}>
            <RefreshCw size={36} color="var(--color-primary)" className="animate-spin" />
            <div>
              <h3 style={{ fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
                Validating Backup Integrity
              </h3>
              <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", margin: "0.375rem 0 0" }}>
                Verifying SQLite schema, tables, and cryptographic checksums...
              </p>
            </div>
          </div>
        )}

        {/* Step 3: Preview */}
        {step === "preview" && previewData && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.125rem" }}>
            {/* Header Badge */}
            <div style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0.625rem 0.875rem",
              borderRadius: "var(--radius-md)",
              background: "var(--color-success-light)",
              border: "1px solid var(--color-success-border)",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <FileCheck size={16} color="var(--color-success)" />
                <span style={{ fontSize: "0.78125rem", fontWeight: 700, color: "var(--color-success)" }}>
                  Valid Database Backup Verified
                </span>
              </div>
              <span style={{ fontSize: "0.71875rem", color: "var(--color-text-secondary)", fontFamily: "monospace" }}>
                {previewData.formatted_file_size}
              </span>
            </div>

            {/* School Profile Card */}
            {previewData.school_name && (
              <div style={{
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
                padding: "0.75rem 1rem",
                borderRadius: "var(--radius-md)",
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
              }}>
                <div style={{
                  width: "36px",
                  height: "36px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--color-primary-light)",
                  color: "var(--color-primary)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}>
                  <School size={20} />
                </div>
                <div>
                  <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)" }}>
                    {previewData.school_name}
                  </div>
                  <div style={{ fontSize: "0.71875rem", color: "var(--color-text-secondary)" }}>
                    Backup Timestamp: {previewData.backup_timestamp || "Unknown"}
                  </div>
                </div>
              </div>
            )}

            {/* Counts Grid */}
            <div style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "0.75rem",
            }}>
              <div style={{
                padding: "0.75rem",
                borderRadius: "var(--radius-md)",
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                textAlign: "center",
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.25rem", color: "var(--color-text-secondary)", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase" }}>
                  <Users size={12} color="var(--color-primary)" />
                  <span>Students</span>
                </div>
                <div style={{ fontSize: "1.125rem", fontWeight: 800, color: "var(--color-text)", marginTop: "0.25rem" }}>
                  {previewData.student_count.toLocaleString()}
                </div>
              </div>

              <div style={{
                padding: "0.75rem",
                borderRadius: "var(--radius-md)",
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                textAlign: "center",
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.25rem", color: "var(--color-text-secondary)", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase" }}>
                  <CreditCard size={12} color="var(--color-success)" />
                  <span>Payments</span>
                </div>
                <div style={{ fontSize: "1.125rem", fontWeight: 800, color: "var(--color-text)", marginTop: "0.25rem" }}>
                  {previewData.payment_count.toLocaleString()}
                </div>
              </div>

              <div style={{
                padding: "0.75rem",
                borderRadius: "var(--radius-md)",
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                textAlign: "center",
              }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.25rem", color: "var(--color-text-secondary)", fontSize: "0.6875rem", fontWeight: 700, textTransform: "uppercase" }}>
                  <FileText size={12} color="var(--color-warning)" />
                  <span>Fee Records</span>
                </div>
                <div style={{ fontSize: "1.125rem", fontWeight: 800, color: "var(--color-text)", marginTop: "0.25rem" }}>
                  {previewData.monthly_fee_count.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Pre-Restore Safety Snapshot Guarantee */}
            <div style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "0.625rem",
              padding: "0.75rem 0.875rem",
              borderRadius: "var(--radius-md)",
              background: "rgba(22, 163, 74, 0.08)",
              border: "1px solid var(--color-success-border)",
            }}>
              <ShieldCheck size={18} color="var(--color-success)" style={{ flexShrink: 0, marginTop: "2px" }} />
              <div>
                <span style={{ fontSize: "0.78125rem", fontWeight: 700, color: "var(--color-success)" }}>
                  Automatic Pre-Restore Safety Snapshot
                </span>
                <p style={{ fontSize: "0.71875rem", color: "var(--color-text)", margin: "0.125rem 0 0", lineHeight: 1.4 }}>
                  The system will create a safety backup of your current database before replacing it. If any issue occurs, your current data is restored automatically.
                </p>
              </div>
            </div>

            {/* Risk Warning & Confirmation */}
            <div style={{
              display: "flex",
              flexDirection: "column",
              gap: "0.625rem",
              padding: "0.875rem",
              borderRadius: "var(--radius-md)",
              background: "var(--color-error-light)",
              border: "1px solid var(--color-error-border)",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <AlertTriangle size={16} color="var(--color-error)" />
                <span style={{ fontSize: "0.78125rem", fontWeight: 700, color: "var(--color-error)" }}>
                  This backup will replace the current school data.
                </span>
              </div>

              <label style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                cursor: "pointer",
                fontSize: "0.78125rem",
                userSelect: "none",
                color: "var(--color-text)",
                marginTop: "0.25rem",
              }}>
                <input
                  type="checkbox"
                  checked={confirmedLoss}
                  onChange={(e) => setConfirmedLoss(e.target.checked)}
                  style={{ width: "16px", height: "16px", cursor: "pointer" }}
                />
                <span style={{ fontWeight: 600 }}>I confirm and wish to restore this database.</span>
              </label>
            </div>

            {/* Action Buttons */}
            <div style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              paddingTop: "0.75rem",
              borderTop: "1px solid var(--color-border)",
            }}>
              <Button
                type="button"
                variant="outline"
                onClick={resetModal}
              >
                Choose Different File
              </Button>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleClose}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleExecuteRestore}
                  disabled={!confirmedLoss}
                  icon={<RotateCcw size={14} />}
                  style={{
                    background: "var(--color-error)",
                    borderColor: "var(--color-error-border)",
                    color: "#fff",
                  }}
                >
                  Restore Database
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Step 4: Restoring in Progress */}
        {step === "restoring" && (
          <div style={{
            padding: "3.5rem 1.5rem",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "1.25rem",
            textAlign: "center",
          }}>
            <RefreshCw size={40} color="var(--color-primary)" className="animate-spin" />
            <div>
              <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
                Restoring Database...
              </h3>
              <p style={{ fontSize: "0.78125rem", color: "var(--color-text-secondary)", margin: "0.375rem 0 0" }}>
                Creating safety snapshot, writing data tables, and verifying integrity. Please do not close the software.
              </p>
            </div>
          </div>
        )}

        {/* Step 5: Success & Reload */}
        {step === "success" && (
          <div style={{
            padding: "2.5rem 1.5rem",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "1.25rem",
            textAlign: "center",
          }}>
            <div style={{
              width: "56px",
              height: "56px",
              borderRadius: "50%",
              background: "var(--color-success-light)",
              color: "var(--color-success)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}>
              <CheckCircle2 size={32} />
            </div>
            <div>
              <h3 style={{ fontSize: "1.125rem", fontWeight: 800, color: "var(--color-text)", margin: 0 }}>
                Database Restored Successfully!
              </h3>
              <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: "0.5rem 0 0", lineHeight: 1.5 }}>
                All school records, fees, and payments have been restored.
              </p>
              <div style={{
                marginTop: "1.25rem",
                padding: "0.625rem 1rem",
                borderRadius: "var(--radius-md)",
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                fontSize: "0.78125rem",
                color: "var(--color-primary)",
                fontWeight: 700,
              }}>
                Application reloading in {countdown} second(s)...
              </div>
            </div>
          </div>
        )}

        {/* Error State */}
        {step === "error" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            <div style={{
              padding: "1rem",
              borderRadius: "var(--radius-md)",
              background: "var(--color-error-light)",
              border: "1px solid var(--color-error-border)",
              display: "flex",
              alignItems: "flex-start",
              gap: "0.75rem",
            }}>
              <AlertTriangle size={20} color="var(--color-error)" style={{ flexShrink: 0, marginTop: "2px" }} />
              <div>
                <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-error)" }}>
                  Restore Could Not Proceed
                </div>
                <p style={{ fontSize: "0.78125rem", color: "var(--color-text)", margin: "0.25rem 0 0", lineHeight: 1.4 }}>
                  {errorMessage || "The selected file is not a valid database or could not be restored. Your current data has not been replaced."}
                </p>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              <Button variant="outline" onClick={handleClose}>
                Close
              </Button>
              <Button variant="primary" onClick={resetModal}>
                Try Another File
              </Button>
            </div>
          </div>
        )}

      </div>
    </Modal>
  );
}
