"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { restoreBackupJson } from "@/lib/api";
import { AlertTriangle, Upload } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

/** Count rows per table in a backup bundle, whatever its exact nesting. */
function bundleCounts(bundle: any): { table: string; count: number }[] {
  const source =
    bundle?.tables && typeof bundle.tables === "object"
      ? bundle.tables
      : bundle?.data && typeof bundle.data === "object"
        ? bundle.data
        : bundle;
  if (!source || typeof source !== "object") return [];
  return Object.entries(source)
    .filter(([, v]) => Array.isArray(v))
    .map(([table, v]) => ({ table, count: (v as any[]).length }));
}

function countsFromResponse(data: any): { table: string; count: number }[] {
  const counts = data?.counts || data?.table_counts || data?.restored_counts || data?.tables;
  if (counts && typeof counts === "object" && !Array.isArray(counts)) {
    return Object.entries(counts)
      .filter(([, v]) => typeof v === "number")
      .map(([table, v]) => ({ table, count: v as number }));
  }
  return [];
}

export function RestoreJsonSection({ onRestored }: { onRestored?: () => void }) {
  const { tl } = useLanguage();
  const [fileName, setFileName] = useState<string>("");
  const [bundle, setBundle] = useState<any>(null);
  const [parseError, setParseError] = useState<string>("");
  const [preview, setPreview] = useState<{ table: string; count: number }[] | null>(null);
  const [previewMessage, setPreviewMessage] = useState<string>("");
  const [confirmText, setConfirmText] = useState<string>("");
  const [busy, setBusy] = useState<"preview" | "restore" | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleFile = async (file: File | null) => {
    setPreview(null);
    setPreviewMessage("");
    setResult(null);
    setConfirmText("");
    setParseError("");
    setBundle(null);
    setFileName(file?.name || "");
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setParseError(tl("That backup file is too large (over 25 MB). Choose the backup file downloaded from this software; nothing was changed."));
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object") throw new Error("not an object");
      setBundle(parsed);
    } catch {
      setParseError(tl("That file is not a valid backup JSON file. Choose the backup file you downloaded from this software."));
    }
  };

  const handleDryRun = async () => {
    if (!bundle) return;
    setBusy("preview");
    setResult(null);
    try {
      const data = await restoreBackupJson(bundle, true);
      const fromServer = countsFromResponse(data);
      setPreview(fromServer.length ? fromServer : bundleCounts(bundle));
      setPreviewMessage(
        typeof data?.message === "string" && data.message
          ? data.message
          : tl("Preview only — nothing has been changed yet.")
      );
    } catch (err: any) {
      setResult({ ok: false, message: err?.message || tl("This backup could not be checked. Nothing was changed.") });
    } finally {
      setBusy(null);
    }
  };

  const handleRestore = async () => {
    if (!bundle || confirmText !== "RESTORE") return;
    setBusy("restore");
    try {
      const data = await restoreBackupJson(bundle, false);
      setResult({
        ok: true,
        message:
          typeof data?.message === "string" && data.message
            ? data.message
            : tl("Backup restored. Your school data now matches the backup file; staff logins were kept."),
      });
      setConfirmText("");
      if (onRestored) onRestored();
    } catch (err: any) {
      setResult({ ok: false, message: err?.message || tl("Restore failed. Your current data was not replaced.") });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      aria-label={tl("Restore from backup file")}
      style={{
        padding: "1.125rem",
        backgroundColor: "#FFFFFF",
        border: "1px solid var(--color-warning-border)",
        borderRadius: "var(--radius-md)",
        display: "flex",
        flexDirection: "column",
        gap: "0.875rem",
      }}
    >
      <div>
        <h2 style={{ fontSize: "1rem", fontWeight: 700, margin: 0 }}>{tl("Restore from Backup File")}</h2>
        <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: "0.25rem 0 0" }}>{tl("Choose a backup JSON file downloaded from this software. Preview it first — restoring replaces students, fees, payments and other school data with the file&apos;s contents. Staff user accounts and logins are preserved.")}</p>
      </div>

      <div
        role="alert"
        style={{
          display: "flex",
          gap: "0.625rem",
          alignItems: "flex-start",
          padding: "0.75rem 1rem",
          borderRadius: "var(--radius-sm)",
          backgroundColor: "var(--color-warning-light)",
          border: "1px solid var(--color-warning-border)",
          fontSize: "0.8125rem",
        }}
      >
        <AlertTriangle size={16} color="var(--color-warning)" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          <strong>{tl("Warning:")}</strong>{' '}{tl("restoring will replace your current school data. Anything entered after this backup was made will be lost. Download a fresh backup first if you are unsure.")}</span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "flex-end" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
          <label htmlFor="restore-json-file" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
            {tl("Backup file (JSON)")} </label>
          <input
            id="restore-json-file"
            type="file"
            accept=".json,application/json"
            onChange={(e) => handleFile(e.target.files?.[0] || null)}
          />
          {fileName && (
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>{fileName}</span>
          )}
        </div>
        <Button variant="outline" onClick={handleDryRun} disabled={!bundle} isLoading={busy === "preview"}>
          {tl("Preview Restore (Dry Run)")} </Button>
      </div>

      {parseError && (
        <p role="alert" style={{ fontSize: "0.8125rem", color: "var(--color-error)", margin: 0 }}>{parseError}</p>
      )}

      {preview !== null && (
        <div>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: "0 0 0.5rem" }}>
            {previewMessage}
          </p>
          {preview.length === 0 ? (
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: 0 }}>{tl("The backup was accepted for preview, but no record counts were returned.")}</p>
          ) : (
            <div style={{ overflowX: "auto", maxWidth: "100%" }}>
            <table style={{ borderCollapse: "collapse", fontSize: "0.8125rem", minWidth: "280px", width: "100%" }}>
              <thead>
                <tr>
                  <th scope="col" style={{ textAlign: "start", padding: "0.45rem 0.75rem", borderBottom: "1px solid var(--color-border)" }}>{tl("Records")}</th>
                  <th scope="col" style={{ textAlign: "end", padding: "0.45rem 0.75rem", borderBottom: "1px solid var(--color-border)" }}>{tl("Count in backup")}</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((row) => (
                  <tr key={row.table}>
                    <td style={{ padding: "0.45rem 0.75rem", borderBottom: "1px solid var(--color-border)", textTransform: "capitalize" }}>
                      {row.table.replace(/_/g, " ")}
                    </td>
                    <td style={{ padding: "0.45rem 0.75rem", borderBottom: "1px solid var(--color-border)", textAlign: "end" }}>
                      {row.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "flex-end", marginTop: "1rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
              <label htmlFor="restore-confirm" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
                {tl("Type RESTORE to confirm")} </label>
              <input
                id="restore-confirm"
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                autoComplete="off"
                placeholder={tl("RESTORE")}
                style={{
                  padding: "0.5rem 0.65rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                }}
              />
            </div>
            <Button
              variant="danger"
              icon={<Upload size={14} />}
              onClick={handleRestore}
              disabled={confirmText !== "RESTORE"}
              isLoading={busy === "restore"}
            >
              {tl("Restore Backup Now")} </Button>
          </div>
        </div>
      )}

      {result && (
        <div
          role="status"
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "var(--radius-sm)",
            backgroundColor: result.ok ? "var(--color-success-light)" : "var(--color-error-light)",
            border: `1px solid ${result.ok ? "var(--color-success-border)" : "var(--color-error-border)"}`,
            color: result.ok ? "var(--color-success)" : "var(--color-error)",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          {tl(String(result.message ?? ""))}
        </div>
      )}
    </section>
  );
}
