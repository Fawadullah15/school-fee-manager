"use client";
/**
 * Shared online-exam / question-bank pieces (2026-12-29 refinement).
 * Used by the Admin pages and the Teacher / Student / Parent shells so
 * every role sees the same validation, status labels and design.
 * All UI strings go through tl()/tlf() (Urdu = whole screen Urdu RTL).
 */
import React from "react";
import { useLanguage } from "@/lib/i18n-context";
import type { Rec } from "@/lib/phase7c-api";

export type { Rec };

export const QUESTION_TYPES = ["mcq", "short", "long", "true_false", "fill_blank"] as const;
export const DIFFICULTIES = ["easy", "medium", "hard"] as const;

export function typeLabel(tl: (s: string) => string, value?: string): string {
  switch ((value || "").toLowerCase()) {
    case "mcq": return tl("MCQ (multiple choice)");
    case "short": return tl("Short question");
    case "long": return tl("Long question");
    case "true_false": return tl("True / False");
    case "fill_blank": return tl("Fill in the blank");
    default: return value || "";
  }
}

export function difficultyLabel(tl: (s: string) => string, value?: string): string {
  switch ((value || "").toLowerCase()) {
    case "easy": return tl("Easy");
    case "medium": return tl("Medium");
    case "hard": return tl("Hard");
    default: return value || "";
  }
}

/** Upcoming / Open / Closed from window_status, else from the dates. */
export function examWindowStatus(exam: Rec): "upcoming" | "open" | "closed" {
  const raw = String(exam?.window_status || exam?.status || "").toLowerCase();
  if (raw.includes("upcoming") || raw.includes("scheduled") || raw.includes("not_started")) return "upcoming";
  if (raw.includes("open") || raw.includes("active") || raw.includes("live")) return "open";
  if (raw.includes("closed") || raw.includes("ended") || raw.includes("finished")) return "closed";
  const now = Date.now();
  const start = exam?.starts_at ? new Date(exam.starts_at).getTime() : NaN;
  const end = exam?.ends_at ? new Date(exam.ends_at).getTime() : NaN;
  if (!Number.isNaN(start) && now < start) return "upcoming";
  if (!Number.isNaN(end) && now > end) return "closed";
  return "open";
}

export function ExamStatusBadge({ exam }: { exam: Rec }) {
  const { tl } = useLanguage();
  const status = examWindowStatus(exam);
  const cls = status === "open" ? "badge-success" : status === "upcoming" ? "badge-info" : "badge-neutral";
  const label = status === "open" ? tl("Open now") : status === "upcoming" ? tl("Upcoming") : tl("Closed");
  return <span className={`badge ${cls}`}>{label}</span>;
}

export function fmtDateTime(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("en-PK", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  });
}

/** Label + control + inline error (errors live under the field). */
export function Field({
  label, error, hint, children, span,
}: {
  label: string; error?: string; hint?: string;
  children: React.ReactNode; span?: boolean;
}) {
  return (
    <label className={`role-field${span ? " span-2" : ""}`} style={{ marginBottom: 0 }}>
      {label}
      {children}
      {hint && !error && (
        <span style={{ display: "block", fontWeight: 400, fontSize: ".82rem", color: "var(--color-text-secondary)", marginTop: ".3rem" }}>
          {hint}
        </span>
      )}
      {error && (
        <span role="alert" style={{ display: "block", fontWeight: 600, fontSize: ".85rem", color: "#b91c1c", marginTop: ".3rem" }}>
          {error}
        </span>
      )}
    </label>
  );
}

export const cardStyle: React.CSSProperties = {
  background: "#fff", border: "1px solid var(--color-border)",
  borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-card)",
  padding: "1.25rem",
};

/** Exam results table (admin + teacher). */
export function ExamResultsView({ results }: { results: Rec }) {
  const { tl, tlf } = useLanguage();
  const attempts: Rec[] = results?.attempts || results?.results || [];
  if (!results) return null;
  return (
    <div style={{ marginTop: "1rem" }}>
      <p style={{ fontWeight: 700, marginBottom: ".5rem" }}>
        {results.exam?.title || results.title || tl("Results")}
      </p>
      <p style={{ fontSize: ".9rem", color: "var(--color-text-secondary)", marginBottom: ".75rem" }}>
        {tlf("{0} attempts · average {1}% · {2} passed · {3} failed · highest {4}",
          results.attempt_count ?? attempts.length,
          results.average_percentage ?? "—",
          results.pass_count ?? attempts.filter((a) => a.passed).length,
          results.fail_count ?? attempts.filter((a) => !a.passed).length,
          results.highest_score ?? "—")}
      </p>
      {attempts.length === 0 ? (
        <p style={{ fontSize: ".9rem" }}>{tl("No student has attempted this exam yet.")}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".92rem" }}>
            <thead>
              <tr style={{ textAlign: "start" }}>
                <th style={{ padding: ".5rem" }}>{tl("Rank")}</th>
                <th style={{ padding: ".5rem" }}>{tl("Student")}</th>
                <th style={{ padding: ".5rem" }}>{tl("Score")}</th>
                <th style={{ padding: ".5rem" }}>{tl("Result")}</th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((a, i) => (
                <tr key={a.id ?? i} style={{ borderTop: "1px solid var(--color-border)" }}>
                  <td style={{ padding: ".5rem" }}>{a.rank ?? i + 1}</td>
                  <td style={{ padding: ".5rem" }}>
                    {a.student_name || a.name || ""}{a.student_code ? ` (${a.student_code})` : ""}
                  </td>
                  <td style={{ padding: ".5rem" }}>
                    <strong>{a.score}/{a.total_marks}</strong>
                    {a.percentage != null ? ` · ${a.percentage}%` : ""}
                  </td>
                  <td style={{ padding: ".5rem" }}>
                    <span className={`badge ${a.passed ? "badge-success" : "badge-error"}`}>
                      {a.passed ? tl("PASS") : tl("FAIL")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** One exam row: title, status, class/subject/code/questions/marks. */
export function ExamRow({
  exam, actions,
}: {
  exam: Rec; actions?: React.ReactNode;
}) {
  const { tl, tlf } = useLanguage();
  const status = examWindowStatus(exam);
  return (
    <div
      style={{
        display: "flex", flexWrap: "wrap", gap: ".75rem", alignItems: "center",
        padding: ".85rem 0", borderBottom: "1px solid var(--color-border)",
      }}
    >
      <div style={{ flex: "1 1 260px", minWidth: 0 }}>
        <div style={{ display: "flex", gap: ".5rem", alignItems: "center", flexWrap: "wrap" }}>
          <strong style={{ fontSize: "1.02rem" }}>{exam.title}</strong>
          <ExamStatusBadge exam={exam} />
          {exam.exam_code && (
            <span className="badge badge-neutral">{tl("Code")}: {exam.exam_code}</span>
          )}
        </div>
        <div style={{ fontSize: ".88rem", color: "var(--color-text-secondary)", marginTop: ".25rem" }}>
          {[exam.class_name, exam.subject].filter(Boolean).join(" · ")}
          {" · "}{tlf("{0} questions", exam.question_count ?? exam.questions?.length ?? 0)}
          {" · "}{tlf("{0} marks", exam.total_marks ?? 0)}
          {exam.max_attempts != null && <>{" · "}{tlf("{0} attempt(s) allowed", exam.max_attempts)}</>}
          {exam.attempt_count != null && <>{" · "}{tlf("{0} attempt(s) so far", exam.attempt_count)}</>}
        </div>
        {(exam.starts_at || exam.ends_at) && (
          <div style={{ fontSize: ".85rem", color: "var(--color-text-secondary)" }}>
            {status === "upcoming"
              ? tlf("Opens {0}", fmtDateTime(exam.starts_at))
              : status === "open"
                ? tlf("Closes {0}", fmtDateTime(exam.ends_at))
                : tlf("Closed {0}", fmtDateTime(exam.ends_at))}
            {exam.duration_minutes ? ` · ${tlf("{0} minutes", exam.duration_minutes)}` : ""}
          </div>
        )}
      </div>
      {actions && (
        <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>{actions}</div>
      )}
    </div>
  );
}

/** Guessable custom exam codes are refused before they reach the API. */
export function examCodeProblem(code: string): string | null {
  const c = code.trim();
  if (!c) return null; // blank = auto-generated strong code
  if (c.length < 6 || c.length > 12) return "Exam code must be 6 to 12 characters, or leave it blank and we will make a strong code for you.";
  if (!/^[A-Za-z0-9-]+$/.test(c)) return "Exam code can only use letters, numbers and dashes.";
  const lower = c.toLowerCase().replace(/-/g, "");
  if (!/[a-z]/.test(lower) || !/[0-9]/.test(lower)) return "Exam code is too easy to guess. Mix letters and numbers, or leave it blank for an auto code.";
  if (/^(.)\1+$/.test(lower)) return "Exam code is too easy to guess. Do not repeat the same character.";
  const sequences = ["0123456789", "9876543210", "abcdefghijklmnopqrstuvwxyz", "zyxwvutsrqponmlkjihgfedcba", "qwertyuiop"];
  if (sequences.some((s) => s.includes(lower))) return "Exam code is too easy to guess. Avoid sequences like 123456 or abcdef.";
  const common = ["password", "exam123", "school", "student", "test123", "admin123", "letmein", "welcome"];
  if (common.some((w) => lower.includes(w))) return "Exam code is too easy to guess. Avoid common words like password or school.";
  return null;
}

/** Map a backend error (incl. structured detail) to a clear message. */
export function blueprintErrorMessage(
  err: any,
  tlf: (template: string, ...values: (string | number | null | undefined)[]) => string,
  tl: (s: string) => string,
): string | null {
  const detail = err?.detail;
  if (detail && typeof detail === "object" && (detail.available != null || detail.needed != null)) {
    return tlf(
      "Not enough questions for this section: you need {0}, but only {1} are available. Add more questions to the Question Bank or reduce the count.",
      detail.needed, detail.available,
    );
  }
  if (detail && typeof detail === "object" && typeof detail.message === "string") {
    return tl(detail.message);
  }
  return null;
}

export const uniq = (values: (string | null | undefined)[]): string[] =>
  Array.from(new Set(values.map((v) => (v || "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
