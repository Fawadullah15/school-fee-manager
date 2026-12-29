"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  downloadStudentImportTemplate,
  previewStudentImport,
  importStudents,
  StudentImportMode,
} from "@/lib/api";
import { Download, Upload, X, AlertCircle, Copy } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

interface ImportRow {
  rowNumber: string;
  name: string;
  studentId: string;
  className: string;
  errors: string[];
  duplicate: boolean;
  status: string;
}

function normalizeRows(data: any): ImportRow[] {
  const raw: any[] = Array.isArray(data)
    ? data
    : data?.rows || data?.items || data?.preview || data?.results || [];
  if (!Array.isArray(raw)) return [];
  return raw.map((r: any, i: number) => {
    const errors: string[] = Array.isArray(r?.errors)
      ? r.errors.map(String)
      : r?.error
        ? [String(r.error)]
        : [];
    const status = String(r?.status || "");
    return {
      rowNumber: String(r?.row_number ?? r?.row ?? i + 1),
      name:
        r?.full_name ||
        [r?.first_name, r?.last_name].filter(Boolean).join(" ") ||
        r?.name ||
        "—",
      studentId: String(r?.student_id ?? r?.admission_id ?? "—"),
      className: String(r?.class_name ?? r?.class ?? "—"),
      errors,
      duplicate: Boolean(r?.duplicate ?? r?.is_duplicate) || /duplicate/i.test(status),
      status,
    };
  });
}

function summaryText(data: any, tl: (s: string) => string): string {
  if (!data || typeof data !== "object") return tl("Import finished.");
  if (typeof data.message === "string" && data.message) return data.message;
  const parts: string[] = [];
  const pick = (label: string, ...keys: string[]) => {
    for (const k of keys) {
      if (typeof data[k] === "number") {
        parts.push(`${tl(label)}: ${data[k]}`);
        return;
      }
    }
  };
  pick("Created", "created", "created_count", "imported", "imported_count", "added");
  pick("Updated", "updated", "updated_count");
  pick("Skipped", "skipped", "skipped_count");
  pick("Duplicates", "duplicates", "duplicate_count");
  pick("Errors", "errors", "error_count", "failed", "failed_count");
  pick("Total rows", "total", "total_rows");
  return parts.length ? parts.join(" · ") : tl("Import finished.");
}

export function StudentImportPanel({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => void;
}) {
  const { tl , tlf } = useLanguage();
  const { success, error: toastError } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<StudentImportMode>("skip_duplicates");
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [previewSummary, setPreviewSummary] = useState<string>("");
  const [result, setResult] = useState<string>("");
  const [busy, setBusy] = useState<"template" | "preview" | "import" | null>(null);

  const handleTemplate = async () => {
    setBusy("template");
    try {
      await downloadStudentImportTemplate();
    } catch (err: any) {
      toastError(tl("Template Download Failed"), err?.message || tl("Could not download the template."));
    } finally {
      setBusy(null);
    }
  };

  const handlePreview = async () => {
    if (!file) return;
    setBusy("preview");
    setResult("");
    try {
      const data = await previewStudentImport(file);
      setRows(normalizeRows(data));
      setPreviewSummary(summaryText(data, tl));
    } catch (err: any) {
      toastError(tl("Preview Failed"), err?.message || "Could not read that file.");
    } finally {
      setBusy(null);
    }
  };

  const handleImport = async () => {
    if (!file) return;
    setBusy("import");
    try {
      const data = await importStudents(file, mode);
      const text = summaryText(data, tl);
      setResult(text);
      success(tl("Student Import Complete"), text);
      onImported();
    } catch (err: any) {
      toastError(tl("Import Failed"), err?.message || tl("Students could not be imported."));
    } finally {
      setBusy(null);
    }
  };

  const errorCount = rows?.filter((r) => r.errors.length > 0).length ?? 0;
  const duplicateCount = rows?.filter((r) => r.duplicate).length ?? 0;

  return (
    <section
      aria-label={tl("Import students")}
      style={{
        backgroundColor: "#FFFFFF",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-md)",
        padding: "1.25rem 1.5rem",
        boxShadow: "var(--shadow-xs)",
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem" }}>
        <div>
          <h2 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0 }}>{tl("Import Students")}</h2>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: "0.25rem 0 0" }}>
            {tl("Download the template, fill it in, then preview before importing. Nothing is saved during preview.")} </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={tl("Close import panel")}
          style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-secondary)", padding: "0.25rem" }}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "flex-end" }}>
        <Button variant="outline" icon={<Download size={14} />} onClick={handleTemplate} isLoading={busy === "template"}>
          {tl("Download Template")} </Button>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
          <label htmlFor="student-import-file" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
            {tl("Student file (CSV or Excel)")} </label>
          <input
            id="student-import-file"
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setRows(null);
              setResult("");
            }}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
          <label htmlFor="student-import-mode" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>{tl("If a student already exists")}</label>
          <select
            id="student-import-mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as StudentImportMode)}
            style={{
              padding: "0.5rem 0.65rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              backgroundColor: "#FFFFFF",
            }}
          >
            <option value="skip_duplicates">{tl("Skip duplicates")}</option>
            <option value="update">{tl("Update existing students")}</option>
          </select>
        </div>

        <Button variant="outline" onClick={handlePreview} disabled={!file} isLoading={busy === "preview"}>
          {tl("Preview")} </Button>
        <Button
          variant="primary"
          icon={<Upload size={14} />}
          onClick={handleImport}
          disabled={!file || rows === null}
          isLoading={busy === "import"}
        >
          {tl("Import Students")} </Button>
      </div>

      {rows !== null && (
        <div>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: "0 0 0.5rem" }}>
            {rows.length}  {tl("row")}{rows.length === 1 ? "" : "s"}{' '}{tl("in file")}{errorCount > 0 ? tlf(" · {0} with errors", errorCount) : ""}
            {duplicateCount > 0 ? ` · ${duplicateCount} duplicate${duplicateCount === 1 ? "" : "s"}` : ""}
            {previewSummary && previewSummary !== "Import finished." ? ` · ${previewSummary}` : ""}
          </p>
          {rows.length === 0 ? (
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)" }}>
              {tl("No student rows were found in this file. Check it against the template and preview again.")} </p>
          ) : (
            <div style={{ overflowX: "auto", maxHeight: "360px", overflowY: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
                <thead>
                  <tr>
                    {["Row", "Student", "Student ID", "Class", "Status"].map((h) => (
                      <th
                        key={h}
                        scope="col"
                        style={{ textAlign: "start", padding: "0.5rem", borderBottom: "1px solid var(--color-border)", color: "var(--color-text-secondary)" }}
                      >
                        {tl(String(h ?? ""))}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.rowNumber}-${i}`}>
                      <td style={{ padding: "0.5rem", borderBottom: "1px solid var(--color-border)" }}>{r.rowNumber}</td>
                      <td style={{ padding: "0.5rem", borderBottom: "1px solid var(--color-border)" }}>{r.name}</td>
                      <td style={{ padding: "0.5rem", borderBottom: "1px solid var(--color-border)" }}>{r.studentId}</td>
                      <td style={{ padding: "0.5rem", borderBottom: "1px solid var(--color-border)" }}>{r.className}</td>
                      <td style={{ padding: "0.5rem", borderBottom: "1px solid var(--color-border)" }}>
                        {r.errors.length > 0 ? (
                          <span className="badge badge-error">
                            <AlertCircle size={12} aria-hidden="true" /> {r.errors.join("; ")}
                          </span>
                        ) : r.duplicate ? (
                          <span className="badge badge-warning">
                            <Copy size={12} aria-hidden="true" />  {tl("Duplicate")} </span>
                        ) : (
                          <span className="badge badge-success">{r.status || tl("Ready")}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {result && (
        <div
          role="status"
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--color-success-light)",
            border: "1px solid var(--color-success-border)",
            color: "var(--color-success)",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          {result}
        </div>
      )}
    </section>
  );
}
