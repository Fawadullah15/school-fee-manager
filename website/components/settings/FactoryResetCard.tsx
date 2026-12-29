"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { performFactoryReset, createBackup } from "@/lib/api";
import {
  AlertTriangle,
  RotateCcw,
  ShieldAlert,
  Save,
  CheckCircle2,
  Lock,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export function FactoryResetCard() {
  const { tl } = useLanguage();
  const { success, warning, error, info } = useToast();
  const [adminPin, setAdminPin] = useState("");
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [isResetting, setIsResetting] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [backupCreated, setBackupCreated] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);

  const handlePreBackup = async () => {
    setIsBackingUp(true);
    try {
      await createBackup("Local");
      setBackupCreated(true);
      success(tl("Safety Snapshot Created"), tl("A complete database backup was saved before resetting."));
    } catch (err: any) {
      warning(tl("Backup Notice"), tl("Could not complete local backup, but you may still proceed if needed."));
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleExecuteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmPhrase.trim().toUpperCase() !== "RESET") {
      warning(tl("Confirmation Phrase Mismatch"), tl("You must type exactly 'RESET' in uppercase to confirm."));
      return;
    }
    if (!adminPin.trim()) {
      warning(tl("PIN Required"), tl("Please enter your administrator PIN."));
      return;
    }

    setIsResetting(true);
    try {
      const res = await performFactoryReset({
        admin_pin: adminPin.trim(),
        confirmation_phrase: confirmPhrase.trim().toUpperCase(),
      });
      if (res.success) {
        success(tl("Factory Reset Completed"), tl("All school records have been cleared. Reloading initial setup..."));
        setTimeout(() => {
          window.location.href = "/login";
        }, 1500);
      } else {
        error(tl("Reset Failed"), res.message);
      }
    } catch (err: any) {
      error(tl("Reset Error"), err.message || tl("Failed to execute factory reset. Verify your administrator PIN."));
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div
      style={{
        background: "var(--color-card)",
        border: "1.5px solid #FCA5A5",
        borderRadius: "var(--radius-lg)",
        overflow: "hidden",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      {/* Danger Header */}
      <div
        style={{
          padding: "1.25rem 1.5rem",
          background: "#FEF2F2",
          borderBottom: "1px solid #FCA5A5",
          display: "flex",
          alignItems: "center",
          gap: "0.75rem",
        }}
      >
        <div
          style={{
            width: "36px",
            height: "36px",
            borderRadius: "var(--radius-md)",
            backgroundColor: "#DC2626",
            color: "#FFFFFF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <AlertTriangle size={20} />
        </div>
        <div>
          <h3 style={{ fontSize: "1rem", fontWeight: 700, margin: 0, color: "#991B1B" }}>
            {tl("Danger Zone: Software Factory Reset")} </h3>
          <p style={{ fontSize: "0.78125rem", color: "#B91C1C", marginTop: "0.15rem", marginBottom: 0 }}>
            {tl("Completely purges all student records, fee vouchers, payments, classes, and staff accounts.")} </p>
        </div>
      </div>

      {/* Body */}
      <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        <div
          style={{
            padding: "1rem",
            backgroundColor: "#FFF5F5",
            borderRadius: "8px",
            border: "1px solid #FED7D7",
            fontSize: "0.8125rem",
            color: "#742A2A",
            lineHeight: 1.5,
          }}
        >
          <strong>{tl("What happens during a Factory Reset:")}</strong>
          <ul style={{ margin: "0.5rem 0 0 1.25rem", padding: 0 }}>
            <li>{tl("All student enrollment profiles and contact details are deleted.")}</li>
            <li>{tl("All fee structures, fee generation batches, and monthly vouchers are deleted.")}</li>
            <li>{tl("All historical payment receipts and audit trail logs are purged.")}</li>
            <li>{tl("All custom classes, sections, and school branding preferences are reset.")}</li>
            <li>{tl("Staff and administrator accounts are removed to allow a fresh first-time setup.")}</li>
            <li><strong>{tl("Note:")}</strong>  {tl("Your software license registration and backup files are safely preserved.")}</li>
          </ul>
        </div>

        {/* Safety Backup Button */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0.875rem 1rem",
            backgroundColor: "var(--color-surface)",
            borderRadius: "8px",
            border: "1px solid var(--color-border)",
          }}
        >
          <div style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
            <strong>{tl("Recommended Step:")}</strong>  {tl("Create a safety backup snapshot before proceeding.")} </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBackingUp || backupCreated}
            icon={backupCreated ? <CheckCircle2 size={14} color="var(--color-success)" /> : <Save size={14} />}
            onClick={handlePreBackup}
          >
            {backupCreated ? tl("Snapshot Created ✓") : isBackingUp ? tl("Creating Snapshot...") : tl("Create Backup Snapshot")}
          </Button>
        </div>

        {/* Trigger Button or Confirmation Form */}
        {!showConfirmDialog ? (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button
              type="button"
              variant="outline"
              size="md"
              icon={<RotateCcw size={15} />}
              onClick={() => {
                setConfirmPhrase("");
                setAdminPin("");
                setShowConfirmDialog(true);
              }}
              style={{
                borderColor: "#DC2626",
                color: "#DC2626",
                fontWeight: 600,
              }}
            >
              {tl("Initiate Factory Reset...")} </Button>
          </div>
        ) : (
          <form
            onSubmit={handleExecuteReset}
            autoComplete="off"
            style={{
              padding: "1.25rem",
              backgroundColor: "#FFF1F2",
              borderRadius: "10px",
              border: "1.5px solid #E11D48",
              display: "flex",
              flexDirection: "column",
              gap: "1rem",
            }}
          >
            <div style={{ fontWeight: 700, fontSize: "0.875rem", color: "#9F1239" }}>
              {tl("Final Security Verification Required")} </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.78125rem", fontWeight: 600, color: "#881337", marginBottom: "0.35rem" }}>
                  {tl("Type \"RESET\" to confirm:")} </label>
                <Input
                  name="factory_reset_phrase_input"
                  autoComplete="off"
                  placeholder={tl("Type RESET here")}
                  value={confirmPhrase}
                  onChange={(e) => setConfirmPhrase(e.target.value)}
                  required
                  style={{ textTransform: "uppercase", fontFamily: "monospace", letterSpacing: "0.1em" }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "0.78125rem", fontWeight: 600, color: "#881337", marginBottom: "0.35rem" }}>
                  {tl("Administrator PIN:")} </label>
                <Input
                  type="password"
                  name="factory_reset_admin_security_pin"
                  autoComplete="new-password"
                  placeholder={tl("Enter administrator PIN")}
                  maxLength={8}
                  value={adminPin}
                  onChange={(e) => setAdminPin(e.target.value)}
                  required
                />
              </div>
            </div>


            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "0.5rem" }}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowConfirmDialog(false);
                  setConfirmPhrase("");
                  setAdminPin("");
                }}
              >
                {tl("Cancel")} </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isResetting || confirmPhrase.trim().toUpperCase() !== "RESET" || !adminPin.trim()}
                style={{
                  backgroundColor: "#DC2626",
                  borderColor: "#DC2626",
                  color: "#FFFFFF",
                }}
              >
                {isResetting ? tl("Purging System Data...") : tl("Confirm & Permanently Reset All Data")}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
