"use client";
/**
 * Blueprint paper builder (replaces the old JSON textarea).
 * Section rows: type, difficulty, chapter (from real chapters), count
 * and marks-each steppers, with a live available count per section.
 * Validation runs before submit and names the exact shortfall in the
 * selected language; the backend structured error maps to the same
 * message. No generic toast for known validation problems.
 */
import React, { useMemo, useState } from "react";
import { useLanguage } from "@/lib/i18n-context";
import {
  DIFFICULTIES, Field, QUESTION_TYPES, Rec, blueprintErrorMessage,
  difficultyLabel, typeLabel, uniq,
} from "./exam-shared";

interface Section {
  question_type: string;
  difficulty: string;
  chapter: string;
  count: number;
  marks_each: number;
}

export interface BlueprintBuilderProps {
  classes: string[];
  subjects: string[];
  /** All question-bank questions (for live available counts). */
  questions: Rec[];
  onGenerate: (payload: Rec) => Promise<void> | void;
}

const newSection = (): Section => ({
  question_type: "mcq", difficulty: "easy", chapter: "", count: 5, marks_each: 1,
});

function Stepper({
  label, value, min, step = 1, onChange,
}: {
  label: string; value: number; min: number; step?: number;
  onChange: (v: number) => void;
}) {
  const { tl } = useLanguage();
  const btn: React.CSSProperties = {
    width: 44, height: 44, borderRadius: 999, border: "1px solid var(--color-border)",
    background: "#fff", fontSize: "1.1rem", fontWeight: 700, cursor: "pointer",
  };
  return (
    <div>
      <span style={{ display: "block", fontWeight: 600, fontSize: ".88rem", marginBottom: ".4rem" }}>{label}</span>
      <span style={{ display: "inline-flex", alignItems: "center", gap: ".45rem" }}>
        <button type="button" style={btn} aria-label={tl("Decrease")}
          onClick={() => onChange(Math.max(min, +(value - step).toFixed(2)))}>−</button>
        <input className="role-input" type="number" min={min} step={step} value={value}
          aria-label={label} style={{ marginTop: 0, width: 84, textAlign: "center" }}
          onChange={(e) => onChange(e.target.value === "" ? min : Number(e.target.value))} />
        <button type="button" style={btn} aria-label={tl("Increase")}
          onClick={() => onChange(+(value + step).toFixed(2))}>+</button>
      </span>
    </div>
  );
}

export default function BlueprintBuilder({
  classes, subjects, questions, onGenerate,
}: BlueprintBuilderProps) {
  const { tl, tlf } = useLanguage();
  const [paper, setPaper] = useState({
    title: "", subject: "", class_name: "", duration_minutes: 60,
    instructions: tl("Attempt all questions."),
  });
  const [sections, setSections] = useState<Section[]>([
    { question_type: "mcq", difficulty: "easy", chapter: "", count: 5, marks_each: 1 },
    { question_type: "short", difficulty: "medium", chapter: "", count: 3, marks_each: 3 },
  ]);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const chapters = useMemo(() => uniq(questions
    .filter((q) => (!paper.subject || q.subject === paper.subject)
      && (!paper.class_name || !q.class_name || q.class_name === paper.class_name))
    .map((q) => q.chapter)), [questions, paper.subject, paper.class_name]);

  const availableFor = (s: Section): number => questions.filter((q) => {
    if (paper.subject && q.subject !== paper.subject) return false;
    if (paper.class_name && q.class_name && q.class_name !== paper.class_name) return false;
    if (q.question_type !== s.question_type) return false;
    if (s.difficulty && q.difficulty !== s.difficulty) return false;
    if (s.chapter && q.chapter !== s.chapter) return false;
    return true;
  }).length;

  const totals = useMemo(() => ({
    questions: sections.reduce((sum, s) => sum + (Number(s.count) || 0), 0),
    marks: sections.reduce((sum, s) => sum + (Number(s.count) || 0) * (Number(s.marks_each) || 0), 0),
  }), [sections]);

  const validate = (): { fields: Record<string, string>; sections: (string | null)[] } => {
    const fields: Record<string, string> = {};
    if (!paper.title.trim()) fields.title = tl("Give the paper a title.");
    if (!paper.subject) fields.subject = tl("Choose a subject.");
    if (!paper.class_name) fields.class_name = tl("Choose a class.");
    if (!(Number(paper.duration_minutes) > 0)) fields.duration_minutes = tl("Duration must be at least 1 minute.");
    const sectionErrors = sections.map((s) => {
      if (!(Number(s.count) >= 1)) return tl("Count must be at least 1.");
      if (!(Number(s.marks_each) > 0)) return tl("Marks each must be more than 0.");
      const available = availableFor(s);
      if (Number(s.count) > available) {
        return tlf(
          "Not enough questions for this section: you need {0}, but only {1} are available. Add more questions to the Question Bank or reduce the count.",
          s.count, available);
      }
      return null;
    });
    return { fields, sections: sectionErrors };
  };

  const { fields: fieldErrors, sections: sectionErrors } = touched
    ? validate() : { fields: {}, sections: sections.map(() => null) };
  const hasShortfall = sections.some((s) => Number(s.count) > availableFor(s));

  const setSection = (i: number, patch: Partial<Section>) => {
    setSections((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)));
    setSubmitError("");
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTouched(true);
    const v = validate();
    if (Object.keys(v.fields).length || v.sections.some(Boolean)) return;
    setBusy(true);
    setSubmitError("");
    try {
      await onGenerate({
        title: paper.title.trim(),
        subject: paper.subject,
        class_name: paper.class_name,
        duration_minutes: Number(paper.duration_minutes),
        instructions: paper.instructions,
        blueprint: sections.map((s) => ({
          question_type: s.question_type,
          difficulty: s.difficulty || undefined,
          chapter: s.chapter || undefined,
          count: Number(s.count),
          marks_each: Number(s.marks_each),
        })),
      });
    } catch (err: any) {
      setSubmitError(
        blueprintErrorMessage(err, tlf, tl)
        || tl(err?.message || "The paper could not be generated. Please check the sections and try again."),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="role-form-grid">
        <Field label={tl("Paper title")} error={fieldErrors.title} span>
          <input className="role-input" value={paper.title}
            placeholder={tl("e.g. Class 6 Mathematics — First Term paper")}
            onChange={(e) => setPaper({ ...paper, title: e.target.value })} />
        </Field>
        <Field label={tl("Class")} error={fieldErrors.class_name}>
          <select className="role-input" value={paper.class_name}
            onChange={(e) => setPaper({ ...paper, class_name: e.target.value })}>
            <option value="">{tl("Choose a class")}</option>
            {uniq(classes).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label={tl("Subject")} error={fieldErrors.subject}>
          <select className="role-input" value={paper.subject}
            onChange={(e) => setPaper({ ...paper, subject: e.target.value })}>
            <option value="">{tl("Choose a subject")}</option>
            {uniq(subjects).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
        <Field label={tl("Duration (minutes)")} error={fieldErrors.duration_minutes}>
          <input className="role-input" type="number" min={1} value={paper.duration_minutes}
            onChange={(e) => setPaper({ ...paper, duration_minutes: e.target.value === "" ? "" as any : Number(e.target.value) })} />
        </Field>
        <Field label={tl("Instructions")}>
          <input className="role-input" value={paper.instructions}
            onChange={(e) => setPaper({ ...paper, instructions: e.target.value })} />
        </Field>
      </div>

      <p style={{ fontWeight: 700, margin: "1.25rem 0 .25rem" }}>{tl("Paper sections")}</p>
      <p style={{ fontSize: ".9rem", color: "var(--color-text-secondary)", marginBottom: ".75rem" }}>
        {tl("Each section picks questions of one type. The available count updates live from the Question Bank.")}
      </p>

      {sections.map((s, i) => {
        const available = availableFor(s);
        const short = Number(s.count) > available;
        return (
          <div key={i} style={{
            border: `1px solid ${short && touched ? "#fca5a5" : "var(--color-border)"}`,
            borderRadius: "var(--radius-md, 12px)", padding: "1rem", marginBottom: ".85rem",
            background: short && touched ? "#fef2f2" : "#fff",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: ".5rem" }}>
              <strong>{tlf("Section {0}", i + 1)}</strong>
              <span className={`badge ${short ? "badge-error" : "badge-success"}`}>
                {tlf("{0} available", available)}
              </span>
            </div>
            <div className="role-form-grid" style={{ marginTop: ".75rem" }}>
              <Field label={tl("Question type")}>
                <select className="role-input" value={s.question_type}
                  onChange={(e) => setSection(i, { question_type: e.target.value })}>
                  {QUESTION_TYPES.map((t) => (
                    <option key={t} value={t}>{typeLabel(tl, t)}</option>
                  ))}
                </select>
              </Field>
              <Field label={tl("Difficulty")}>
                <select className="role-input" value={s.difficulty}
                  onChange={(e) => setSection(i, { difficulty: e.target.value })}>
                  <option value="">{tl("Any difficulty")}</option>
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>{difficultyLabel(tl, d)}</option>
                  ))}
                </select>
              </Field>
              <Field label={tl("Chapter")}>
                <input className="role-input" value={s.chapter} list="blueprint-chapters"
                  placeholder={tl("Any chapter")}
                  onChange={(e) => setSection(i, { chapter: e.target.value })} />
              </Field>
            </div>
            <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap", marginTop: ".9rem", alignItems: "flex-end" }}>
              <Stepper label={tl("How many questions")} value={Number(s.count) || 0} min={1}
                onChange={(v) => setSection(i, { count: v })} />
              <Stepper label={tl("Marks each")} value={Number(s.marks_each) || 0} min={0.5} step={0.5}
                onChange={(v) => setSection(i, { marks_each: v })} />
              <span style={{ fontSize: ".92rem", paddingBottom: ".6rem" }}>
                {tlf("= {0} marks", (Number(s.count) || 0) * (Number(s.marks_each) || 0))}
              </span>
              {sections.length > 1 && (
                <button type="button" className="btn btn-ghost" style={{ marginInlineStart: "auto" }}
                  onClick={() => setSections(sections.filter((_, j) => j !== i))}>
                  {tl("Remove section")}
                </button>
              )}
            </div>
            {sectionErrors[i] && (
              <p role="alert" style={{ color: "#b91c1c", fontWeight: 600, fontSize: ".9rem", marginTop: ".6rem" }}>
                {sectionErrors[i]}
              </p>
            )}
          </div>
        );
      })}
      <datalist id="blueprint-chapters">
        {chapters.map((c) => <option key={c} value={c} />)}
      </datalist>

      <button type="button" className="btn btn-secondary"
        onClick={() => setSections([...sections, newSection()])}>
        {tl("Add section")}
      </button>

      <div style={{
        display: "flex", gap: "2rem", flexWrap: "wrap", marginTop: "1.1rem",
        background: "var(--color-surface-soft, #f6f7f9)", borderRadius: "var(--radius-md, 12px)",
        padding: ".9rem 1.1rem",
      }}>
        <span><strong style={{ fontSize: "1.5rem" }}>{totals.questions}</strong> {tl("questions in total")}</span>
        <span><strong style={{ fontSize: "1.5rem" }}>{totals.marks}</strong> {tl("marks in total")}</span>
      </div>

      {submitError && (
        <div className="role-alert role-alert--error" role="alert" style={{ marginTop: "1rem" }}>
          {submitError}
        </div>
      )}

      <button type="submit" className="btn btn-primary btn-lg" disabled={busy}
        style={{ marginTop: "1.1rem" }}>
        {busy ? tl("Generating…") : tl("Generate paper")}
      </button>
      {hasShortfall && (
        <p style={{ fontSize: ".9rem", color: "var(--color-text-secondary)", marginTop: ".5rem" }}>
          {tl("One section asks for more questions than the Question Bank has. Add questions or reduce the count before generating.")}
        </p>
      )}
    </form>
  );
}
