"use client";
/**
 * Add / edit one question-bank question (Admin + Teacher).
 * MCQ options are separate fields with a correct-answer radio picker;
 * class and subject are pickers from real data (subject can be created
 * inline where allowed). Validation errors sit under their fields.
 */
import React, { useMemo, useState } from "react";
import { useLanguage } from "@/lib/i18n-context";
import {
  DIFFICULTIES, Field, QUESTION_TYPES, Rec, difficultyLabel, typeLabel, uniq,
} from "./exam-shared";

export interface QuestionFormProps {
  classes: string[];
  subjects: string[];
  chapters?: string[];
  allowCreateSubject?: boolean;
  initial?: Rec | null;
  submitLabel: string;
  busy?: boolean;
  onSubmit: (payload: Rec) => Promise<void> | void;
  onCancel?: () => void;
}

const letters = ["A", "B", "C", "D", "E", "F"];

export default function QuestionForm({
  classes, subjects, chapters = [], allowCreateSubject = true,
  initial, submitLabel, busy, onSubmit, onCancel,
}: QuestionFormProps) {
  const { tl, tlf } = useLanguage();
  const [subjectOptions, setSubjectOptions] = useState<string[]>(() => uniq(subjects));
  const [newSubject, setNewSubject] = useState("");
  const [form, setForm] = useState({
    subject: initial?.subject || "",
    class_name: initial?.class_name || "",
    chapter: initial?.chapter || "",
    difficulty: initial?.difficulty || "easy",
    question_type: initial?.question_type || "mcq",
    question_text: initial?.question_text || "",
    marks: initial?.marks ?? 1,
    correct_answer: initial?.correct_answer || "A",
  });
  const [options, setOptions] = useState<string[]>(() => {
    const existing: string[] = Array.isArray(initial?.options) ? initial.options : [];
    return existing.length >= 2 ? [...existing] : ["", "", "", ""];
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState(false);

  const isMcq = form.question_type === "mcq";
  const isTrueFalse = form.question_type === "true_false";

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.subject.trim()) e.subject = tl("Choose a subject.");
    if (!form.class_name.trim()) e.class_name = tl("Choose a class.");
    if (!form.question_text.trim()) e.question_text = tl("Write the question.");
    if (!(Number(form.marks) > 0)) e.marks = tl("Marks must be more than 0.");
    if (isMcq) {
      const filled = options.map((o) => o.trim()).filter(Boolean);
      if (filled.length < 2) e.options = tl("Write at least 2 options.");
      else if (options.some((o) => !o.trim())) e.options = tl("Fill every option, or remove the empty one.");
      const correctIndex = letters.indexOf(String(form.correct_answer).toUpperCase());
      if (correctIndex < 0 || !options[correctIndex]?.trim()) {
        e.correct_answer = tl("Mark which option is correct.");
      }
    } else if (isTrueFalse) {
      if (!["true", "false"].includes(String(form.correct_answer).toLowerCase())) {
        e.correct_answer = tl("Choose True or False as the correct answer.");
      }
    } else if (!String(form.correct_answer).trim() || form.correct_answer === "A") {
      e.correct_answer = tl("Write the correct / model answer.");
    }
    return e;
  };

  const liveErrors = useMemo(() => (touched ? validate() : {}), // eslint-disable-next-line react-hooks/exhaustive-deps
    [touched, form, options]);
  const shown = { ...liveErrors, ...errors };

  const set = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors({});
  };

  const addSubject = () => {
    const name = newSubject.trim();
    if (!name) return;
    setSubjectOptions((s) => uniq([...s, name]));
    set({ subject: name });
    setNewSubject("");
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTouched(true);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    await onSubmit({
      subject: form.subject.trim(),
      class_name: form.class_name.trim(),
      chapter: form.chapter.trim() || null,
      difficulty: form.difficulty,
      question_type: form.question_type,
      question_text: form.question_text.trim(),
      options: isMcq ? options.map((o) => o.trim()) : isTrueFalse ? ["True", "False"] : [],
      correct_answer: isMcq
        ? String(form.correct_answer).toUpperCase()
        : String(form.correct_answer).trim(),
      marks: Number(form.marks),
    });
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="role-form-grid">
        <Field label={tl("Class")} error={shown.class_name}>
          <select className="role-input" value={form.class_name}
            onChange={(e) => set({ class_name: e.target.value })}>
            <option value="">{tl("Choose a class")}</option>
            {uniq([...classes, form.class_name]).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label={tl("Subject")} error={shown.subject}>
          <select className="role-input" value={form.subject}
            onChange={(e) => set({ subject: e.target.value })}>
            <option value="">{tl("Choose a subject")}</option>
            {uniq([...subjectOptions, form.subject]).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        {allowCreateSubject && (
          <Field label={tl("New subject (if not in the list)")} hint={tl("Type a new subject name and press Add subject.")}>
            <span style={{ display: "flex", gap: ".5rem" }}>
              <input className="role-input" value={newSubject} style={{ flex: 1 }}
                placeholder={tl("e.g. Computer Science")}
                onChange={(e) => setNewSubject(e.target.value)} />
              <button type="button" className="btn btn-secondary" style={{ marginTop: ".4rem" }}
                disabled={!newSubject.trim()} onClick={addSubject}>
                {tl("Add subject")}
              </button>
            </span>
          </Field>
        )}
        <Field label={tl("Chapter")}>
          <input className="role-input" value={form.chapter} list="qb-chapters"
            placeholder={tl("e.g. Fractions")}
            onChange={(e) => set({ chapter: e.target.value })} />
          <datalist id="qb-chapters">
            {uniq(chapters).map((c) => <option key={c} value={c} />)}
          </datalist>
        </Field>
        <Field label={tl("Question type")}>
          <select className="role-input" value={form.question_type}
            onChange={(e) => set({
              question_type: e.target.value,
              correct_answer: e.target.value === "mcq" ? "A" : e.target.value === "true_false" ? "True" : "",
            })}>
            {QUESTION_TYPES.map((t) => (
              <option key={t} value={t}>{typeLabel(tl, t)}</option>
            ))}
          </select>
        </Field>
        <Field label={tl("Difficulty")}>
          <select className="role-input" value={form.difficulty}
            onChange={(e) => set({ difficulty: e.target.value })}>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>{difficultyLabel(tl, d)}</option>
            ))}
          </select>
        </Field>
        <Field label={tl("Marks")} error={shown.marks}>
          <input className="role-input" type="number" min={0.5} step={0.5} value={form.marks}
            onChange={(e) => set({ marks: e.target.value === "" ? "" as any : Number(e.target.value) })} />
        </Field>
      </div>

      <div style={{ marginTop: "1rem" }}>
        <Field label={tl("Question")} error={shown.question_text} span>
          <textarea className="role-input" rows={2} value={form.question_text}
            placeholder={tl("Write the question here")}
            onChange={(e) => set({ question_text: e.target.value })} />
        </Field>
      </div>

      {isMcq && (
        <fieldset style={{ border: "none", padding: 0, margin: "1rem 0 0" }}>
          <legend style={{ fontWeight: 600, fontSize: ".88rem", marginBottom: ".4rem" }}>
            {tl("Options — select the correct answer")}
          </legend>
          {options.map((opt, i) => (
            <div key={i} style={{ display: "flex", gap: ".6rem", alignItems: "center", marginBottom: ".5rem" }}>
              <label style={{ display: "flex", alignItems: "center", gap: ".35rem", minHeight: 44, fontWeight: 700 }}>
                <input type="radio" name="correct-option" style={{ width: 20, height: 20 }}
                  checked={String(form.correct_answer).toUpperCase() === letters[i]}
                  onChange={() => set({ correct_answer: letters[i] })} />
                {letters[i]}
              </label>
              <input className="role-input" style={{ marginTop: 0, flex: 1 }} value={opt}
                placeholder={tlf("Option {0}", letters[i])}
                onChange={(e) => {
                  const next = [...options]; next[i] = e.target.value; setOptions(next); setErrors({});
                }} />
              {options.length > 2 && (
                <button type="button" className="btn btn-ghost" aria-label={tlf("Remove option {0}", letters[i])}
                  onClick={() => setOptions(options.filter((_, j) => j !== i))}>
                  {tl("Remove")}
                </button>
              )}
            </div>
          ))}
          {options.length < 6 && (
            <button type="button" className="btn btn-secondary"
              onClick={() => setOptions([...options, ""])}>
              {tl("Add another option")}
            </button>
          )}
          {(shown.options || shown.correct_answer) && (
            <p role="alert" style={{ color: "#b91c1c", fontWeight: 600, fontSize: ".85rem", marginTop: ".4rem" }}>
              {shown.options || shown.correct_answer}
            </p>
          )}
        </fieldset>
      )}

      {isTrueFalse && (
        <fieldset style={{ border: "none", padding: 0, margin: "1rem 0 0" }}>
          <legend style={{ fontWeight: 600, fontSize: ".88rem", marginBottom: ".4rem" }}>
            {tl("Correct answer")}
          </legend>
          <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap" }}>
            {["True", "False"].map((v) => (
              <label key={v} style={{ display: "flex", alignItems: "center", gap: ".4rem", minHeight: 44, fontWeight: 600 }}>
                <input type="radio" name="correct-tf" style={{ width: 20, height: 20 }}
                  checked={String(form.correct_answer).toLowerCase() === v.toLowerCase()}
                  onChange={() => set({ correct_answer: v })} />
                {tl(v)}
              </label>
            ))}
          </div>
          {shown.correct_answer && (
            <p role="alert" style={{ color: "#b91c1c", fontWeight: 600, fontSize: ".85rem" }}>{shown.correct_answer}</p>
          )}
        </fieldset>
      )}

      {!isMcq && !isTrueFalse && (
        <div style={{ marginTop: "1rem" }}>
          <Field label={tl("Correct / model answer")} error={shown.correct_answer} span>
            <textarea className="role-input" rows={2} value={form.correct_answer === "A" ? "" : form.correct_answer}
              placeholder={tl("Write the answer used for marking")}
              onChange={(e) => set({ correct_answer: e.target.value })} />
          </Field>
        </div>
      )}

      {(form.question_text.trim() || options.some((o) => o.trim())) && (
        <div style={{
          marginTop: "1rem", background: "var(--color-surface-soft, #f6f7f9)",
          border: "1px dashed var(--color-border)", borderRadius: "var(--radius-md, 12px)",
          padding: ".9rem 1rem",
        }}>
          <p style={{ fontSize: ".8rem", fontWeight: 700, letterSpacing: ".04em", marginBottom: ".35rem" }}>
            {tl("Preview")}
          </p>
          <p style={{ fontWeight: 600 }}>
            {form.question_text || tl("Your question will appear here")}
            {" "}<span className="badge badge-neutral">{tlf("{0} marks", form.marks || 0)}</span>
          </p>
          {isMcq && options.map((opt, i) => opt.trim() && (
            <p key={i} style={{ marginTop: ".25rem" }}>
              {letters[i]}. {opt}
              {String(form.correct_answer).toUpperCase() === letters[i] && (
                <> <span className="badge badge-success">{tl("Correct")}</span></>
              )}
            </p>
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1.1rem" }}>
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? tl("Saving…") : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-secondary btn-lg" disabled={busy} onClick={onCancel}>
            {tl("Cancel")}
          </button>
        )}
      </div>
    </form>
  );
}
