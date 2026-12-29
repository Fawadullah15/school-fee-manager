"use client";
/**
 * Shared "Create online exam" form — Admin page and Teacher shell.
 * Class picker uses canonical class names (Admin: school classes API;
 * Teacher: assigned classes only). Subject picker uses real subjects
 * with inline create where allowed. Questions are picked from the
 * Question Bank filtered by the chosen class + subject, with a live
 * available count. Create stays disabled (grey, never green/black
 * enabled) until at least one question is selected, and every field
 * validates inline in the selected language.
 */
import React, { useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/lib/i18n-context";
import { Field, Rec, difficultyLabel, examCodeProblem, uniq } from "./exam-shared";

export interface ExamCreateFormProps {
  classes: string[];
  subjects: string[];
  /** All MCQ questions the caller may use; filtered here by class+subject. */
  questions: Rec[];
  loadingQuestions?: boolean;
  allowCreateSubject?: boolean;
  /** Button/link shown when no questions are available/selected. */
  onGoQuestionBank?: () => void;
  questionBankHref?: string;
  onCreate: (payload: Rec) => Promise<void> | void;
}

function localInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ExamCreateForm({
  classes, subjects, questions, loadingQuestions,
  allowCreateSubject = true, onGoQuestionBank, questionBankHref, onCreate,
}: ExamCreateFormProps) {
  const { tl, tlf } = useLanguage();
  const [subjectOptions, setSubjectOptions] = useState<string[]>(() => uniq(subjects));
  useEffect(() => { setSubjectOptions((s) => uniq([...s, ...subjects])); }, [subjects]);
  const [newSubject, setNewSubject] = useState("");
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState("");
  const [form, setForm] = useState(() => {
    const start = new Date(); start.setDate(start.getDate() + 1); start.setHours(9, 0, 0, 0);
    const end = new Date(start); end.setHours(11, 0, 0, 0);
    return {
      title: "", subject: "", class_name: classes[0] || "", exam_code: "",
      starts_at: localInputValue(start), ends_at: localInputValue(end),
      duration_minutes: 30, pass_percentage: 40, negative_marking: 0, max_attempts: 1,
    };
  });
  useEffect(() => {
    if (!form.class_name && classes.length) setForm((f) => ({ ...f, class_name: classes[0] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classes]);

  const available = useMemo(() => questions.filter((q) => {
    if ((q.question_type || "mcq") !== "mcq") return false;
    if (!form.subject || q.subject !== form.subject) return false;
    // A question with no class is for every class; otherwise exact class.
    if (form.class_name && q.class_name && q.class_name !== form.class_name) return false;
    return true;
  }), [questions, form.subject, form.class_name]);

  // Drop selections that no longer match the chosen class/subject.
  useEffect(() => {
    setSelected((sel) => sel.filter((id) => available.some((q) => q.id === id)));
  }, [available]);

  const selectedQuestions = available.filter((q) => selected.includes(q.id));
  const totalMarks = selectedQuestions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!form.title.trim()) e.title = tl("Give the exam a title, for example: Mathematics fractions quiz.");
    if (!form.class_name) e.class_name = tl("Choose the class this exam is for.");
    if (!form.subject) e.subject = tl("Choose a subject.");
    const start = form.starts_at ? new Date(form.starts_at).getTime() : NaN;
    const end = form.ends_at ? new Date(form.ends_at).getTime() : NaN;
    if (Number.isNaN(start)) e.starts_at = tl("Choose when the exam opens.");
    if (Number.isNaN(end)) e.ends_at = tl("Choose when the exam closes.");
    if (!Number.isNaN(start) && !Number.isNaN(end) && end <= start) {
      e.ends_at = tl("Closing time must be after the opening time.");
    }
    const windowMinutes = (!Number.isNaN(start) && !Number.isNaN(end) && end > start)
      ? Math.floor((end - start) / 60000) : null;
    const duration = Number(form.duration_minutes);
    if (!(duration > 0)) e.duration_minutes = tl("Duration must be at least 1 minute.");
    else if (windowMinutes != null && duration > windowMinutes) {
      e.duration_minutes = tlf(
        "Duration ({0} minutes) is longer than the open window ({1} minutes). Shorten the duration or widen the window.",
        duration, windowMinutes);
    }
    const pass = Number(form.pass_percentage);
    if (!(pass >= 1 && pass <= 100)) e.pass_percentage = tl("Pass percentage must be between 1 and 100.");
    const negative = Number(form.negative_marking);
    if (!(negative >= 0 && negative <= 2)) {
      e.negative_marking = tl("Negative marking must be between 0 and 2 marks per wrong answer.");
    }
    const attempts = Number(form.max_attempts);
    if (!Number.isInteger(attempts) || attempts < 1 || attempts > 5) {
      e.max_attempts = tl("Attempts must be a whole number between 1 and 5.");
    }
    const codeProblem = examCodeProblem(form.exam_code);
    if (codeProblem) e.exam_code = tl(codeProblem);
    if (selected.length === 0) {
      e.questions = tl("Select at least 1 question. An exam cannot be created with 0 questions.");
    }
    return e;
  };

  const errors = touched ? validate() : {};
  const set = (patch: Partial<typeof form>) => { setForm((f) => ({ ...f, ...patch })); setServerError(""); };

  const addSubject = () => {
    const name = newSubject.trim();
    if (!name) return;
    setSubjectOptions((s) => uniq([...s, name]));
    set({ subject: name });
    setNewSubject("");
  };

  const goQuestionBank = questionBankHref ? (
    <a className="btn btn-secondary" href={questionBankHref}>{tl("Go to Question Bank")}</a>
  ) : onGoQuestionBank ? (
    <button type="button" className="btn btn-secondary" onClick={onGoQuestionBank}>
      {tl("Go to Question Bank")}
    </button>
  ) : null;

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTouched(true);
    const e = validate();
    if (Object.keys(e).length) return;
    setBusy(true);
    setServerError("");
    try {
      await onCreate({
        title: form.title.trim(),
        subject: form.subject,
        class_name: form.class_name,
        exam_code: form.exam_code.trim() ? form.exam_code.trim().toUpperCase() : undefined,
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: new Date(form.ends_at).toISOString(),
        duration_minutes: Number(form.duration_minutes),
        pass_percentage: Number(form.pass_percentage),
        negative_marking: Number(form.negative_marking),
        max_attempts: Number(form.max_attempts),
        question_ids: selected,
      });
      setSelected([]);
      setForm((f) => ({ ...f, title: "", exam_code: "" }));
      setTouched(false);
    } catch (err: any) {
      setServerError(err?.message || tl("The exam could not be created. Please check the form and try again."));
    } finally {
      setBusy(false);
    }
  };

  const createDisabled = busy || selected.length === 0;

  return (
    <form onSubmit={submit} noValidate>
      {serverError && (
        <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>
          {tl(serverError)}
        </div>
      )}
      <div className="role-form-grid">
        <Field label={tl("Exam title")} error={errors.title} span>
          <input className="role-input" value={form.title}
            placeholder={tl("e.g. Mathematics fractions quiz")}
            onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label={tl("Class")} error={errors.class_name}>
          <select className="role-input" value={form.class_name}
            onChange={(e) => set({ class_name: e.target.value })}>
            <option value="">{tl("Choose a class")}</option>
            {uniq(classes).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label={tl("Subject")} error={errors.subject}>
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
        <Field label={tl("Opens at")} error={errors.starts_at}>
          <input className="role-input" type="datetime-local" value={form.starts_at}
            onChange={(e) => set({ starts_at: e.target.value })} />
        </Field>
        <Field label={tl("Closes at")} error={errors.ends_at}>
          <input className="role-input" type="datetime-local" value={form.ends_at}
            onChange={(e) => set({ ends_at: e.target.value })} />
        </Field>
        <Field label={tl("Duration (minutes)")} error={errors.duration_minutes}
          hint={tl("Time each student gets once they start. It must fit inside the open window.")}>
          <input className="role-input" type="number" min={1} step={1} value={form.duration_minutes}
            onChange={(e) => set({ duration_minutes: e.target.value === "" ? "" as any : Number(e.target.value) })} />
        </Field>
        <Field label={tl("Pass percentage (%)")} error={errors.pass_percentage}>
          <input className="role-input" type="number" min={1} max={100} step={1} value={form.pass_percentage}
            onChange={(e) => set({ pass_percentage: e.target.value === "" ? "" as any : Number(e.target.value) })} />
        </Field>
        <Field label={tl("Negative marking (marks per wrong answer)")} error={errors.negative_marking}
          hint={tl("0 means no marks are deducted. Example: 0.25 deducts a quarter mark for each wrong answer. Maximum 2.")}>
          <input className="role-input" type="number" min={0} max={2} step={0.25} value={form.negative_marking}
            onChange={(e) => set({ negative_marking: e.target.value === "" ? "" as any : Number(e.target.value) })} />
        </Field>
        <Field label={tl("Attempts allowed per student")} error={errors.max_attempts}
          hint={tl("1 to 5. Most exams allow 1 attempt.")}>
          <input className="role-input" type="number" min={1} max={5} step={1} value={form.max_attempts}
            onChange={(e) => set({ max_attempts: e.target.value === "" ? "" as any : Number(e.target.value) })} />
        </Field>
        <Field label={tl("Exam code (optional)")} error={errors.exam_code}
          hint={tl("Leave blank and a strong code is made automatically. Students in this class see the exam in their own portal, so a code is only a backup.")}>
          <input className="role-input" value={form.exam_code} maxLength={12}
            placeholder={tl("Blank = auto code")}
            onChange={(e) => set({ exam_code: e.target.value.toUpperCase() })} />
        </Field>
      </div>

      <div style={{ marginTop: "1.25rem" }}>
        <p style={{ fontWeight: 700, marginBottom: ".35rem" }}>{tl("Questions for this exam")}</p>
        {!form.subject || !form.class_name ? (
          <p style={{ fontSize: ".92rem", color: "var(--color-text-secondary)" }}>
            {tl("Choose a class and subject first. Matching MCQ questions from the Question Bank will appear here.")}
          </p>
        ) : loadingQuestions ? (
          <p style={{ fontSize: ".92rem" }}>{tl("Loading questions…")}</p>
        ) : (
          <>
            <p style={{ fontSize: ".92rem", marginBottom: ".6rem" }}>
              <strong style={{ fontSize: "1.15rem" }}>{available.length}</strong>{" "}
              {tlf("MCQ question(s) available for {0} · {1}", form.class_name, form.subject)}
              {" · "}{tlf("{0} selected", selected.length)}
              {selected.length > 0 && <>{" · "}{tlf("{0} total marks", totalMarks)}</>}
            </p>
            {available.length === 0 ? (
              <div className="role-alert role-alert--info" style={{ display: "flex", gap: ".75rem", flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ flex: "1 1 240px" }}>
                  {tlf("No MCQ questions yet for {0} · {1}. Add questions in the Question Bank first, then come back and select them here.",
                    form.class_name, form.subject)}
                </span>
                {goQuestionBank}
              </div>
            ) : (
              <div style={{
                maxHeight: 320, overflowY: "auto", border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md, 12px)", padding: ".5rem .75rem",
              }}>
                {available.map((q) => (
                  <label key={q.id} style={{
                    display: "flex", gap: ".6rem", alignItems: "flex-start",
                    minHeight: 44, padding: ".45rem 0", cursor: "pointer",
                    borderBottom: "1px solid var(--color-border)",
                  }}>
                    <input type="checkbox" style={{ width: 20, height: 20, marginTop: 2 }}
                      checked={selected.includes(q.id)}
                      onChange={(e) => setSelected(e.target.checked
                        ? [...selected, q.id] : selected.filter((x) => x !== q.id))} />
                    <span style={{ flex: 1 }}>
                      {q.question_text}
                      <span style={{ display: "block", fontSize: ".82rem", color: "var(--color-text-secondary)" }}>
                        {[q.chapter, difficultyLabel(tl, q.difficulty), q.class_name || tl("All classes")]
                          .filter(Boolean).join(" · ")}
                        {" · "}{tlf("{0} marks", q.marks ?? 1)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </>
        )}
        {errors.questions && (
          <p role="alert" style={{ color: "#b91c1c", fontWeight: 600, fontSize: ".88rem", marginTop: ".5rem" }}>
            {errors.questions}
          </p>
        )}
        {selected.length === 0 && available.length > 0 && (
          <p style={{ fontSize: ".9rem", color: "var(--color-text-secondary)", marginTop: ".5rem" }}>
            {tl("Select at least 1 question above to enable Create exam.")}
          </p>
        )}
      </div>

      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", marginTop: "1.1rem", alignItems: "center" }}>
        <button
          type="submit"
          className="btn btn-primary btn-lg"
          disabled={createDisabled}
          style={createDisabled && !busy
            ? { backgroundColor: "#d1d5db", color: "#6b7280", opacity: 1 }
            : undefined}
        >
          {busy
            ? tl("Creating…")
            : selected.length === 0
              ? tl("Create exam — select questions first")
              : tlf("Create exam ({0} questions)", selected.length)}
        </button>
        {selected.length === 0 && goQuestionBank}
      </div>
    </form>
  );
}
