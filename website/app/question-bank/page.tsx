"use client";
/**
 * Admin Question Bank — redesigned (2026-12-29 refinement).
 * Labelled filters from real data, clear empty states, add/edit with
 * the shared QuestionForm, delete with confirm, and the blueprint
 * builder (no JSON) with paper preview / print / answer key.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/Toast";
import { getSchoolClasses } from "@/lib/api";
import {
  createQuestion, deleteQuestion, generatePaper, getPapers,
  getQuestionSummary, getQuestions, printAnswerKey, printPaper,
  updateQuestion, Rec,
} from "@/lib/phase7c-api";
import { useLanguage } from "@/lib/i18n-context";
import BlueprintBuilder from "@/components/exams/BlueprintBuilder";
import QuestionForm from "@/components/exams/QuestionForm";
import {
  DIFFICULTIES, Field, QUESTION_TYPES, cardStyle, difficultyLabel,
  typeLabel, uniq,
} from "@/components/exams/exam-shared";

const EMPTY_FILTER = { subject: "", class_name: "", chapter: "", difficulty: "", question_type: "", search: "" };

export default function QuestionBankPage() {
  const { tl, tlf } = useLanguage();
  const { success, error } = useToast();
  const [questions, setQuestions] = useState<Rec[]>([]);
  const [papers, setPapers] = useState<Rec[]>([]);
  const [summary, setSummary] = useState<Rec | null>(null);
  const [schoolClasses, setSchoolClasses] = useState<string[]>([]);
  const [filter, setFilter] = useState({ ...EMPTY_FILTER });
  const [editing, setEditing] = useState<Rec | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [previewPaper, setPreviewPaper] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const formRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const [q, p, s] = await Promise.all([
        getQuestions(), getPapers().catch(() => []),
        getQuestionSummary().catch(() => null),
      ]);
      setQuestions(Array.isArray(q) ? q : []);
      setPapers(Array.isArray(p) ? p : []);
      setSummary(s);
      setLoadError("");
    } catch (err: any) {
      setLoadError(err?.message || tl("The Question Bank could not be loaded. Please try again."));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
    getSchoolClasses(true)
      .then((cls) => setSchoolClasses(uniq((cls || []).map((c: any) => c.name))))
      .catch(() => setSchoolClasses([]));
  }, [load]);

  const classes = useMemo(() => uniq([
    ...schoolClasses, ...questions.map((q) => q.class_name),
  ]), [schoolClasses, questions]);
  const subjects = useMemo(() => uniq([
    ...Object.keys(summary?.by_subject || {}), ...questions.map((q) => q.subject),
  ]), [summary, questions]);
  const chapters = useMemo(() => uniq(questions
    .filter((q) => !filter.subject || q.subject === filter.subject)
    .map((q) => q.chapter)), [questions, filter.subject]);

  const filtered = useMemo(() => questions.filter((q) => {
    if (filter.subject && q.subject !== filter.subject) return false;
    if (filter.class_name && q.class_name !== filter.class_name) return false;
    if (filter.chapter && q.chapter !== filter.chapter) return false;
    if (filter.difficulty && q.difficulty !== filter.difficulty) return false;
    if (filter.question_type && q.question_type !== filter.question_type) return false;
    if (filter.search
      && !String(q.question_text || "").toLowerCase().includes(filter.search.toLowerCase())) return false;
    return true;
  }), [questions, filter]);
  const filtersActive = Object.values(filter).some(Boolean);

  const openAdd = () => {
    setEditing(null);
    setShowAdd(true);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const openEdit = (q: Rec) => {
    setEditing(q);
    setShowAdd(true);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const saveQuestion = async (payload: Rec) => {
    setBusy(true);
    try {
      if (editing) {
        await updateQuestion(editing.id, payload);
        success(tl("Question updated"));
      } else {
        await createQuestion(payload);
        success(tl("Question added"));
      }
      setEditing(null);
      setShowAdd(false);
      await load();
    } catch (err: any) {
      error(err?.message || tl("The question could not be saved."));
    } finally { setBusy(false); }
  };

  const removeQuestion = async (q: Rec) => {
    setBusy(true);
    try {
      await deleteQuestion(q.id);
      success(tl("Question deleted"));
      setConfirmDelete(null);
      await load();
    } catch (err: any) {
      error(err?.message || tl("The question could not be deleted."));
    } finally { setBusy(false); }
  };

  const makePaper = async (payload: Rec) => {
    await generatePaper(payload);
    success(tl("Paper generated"));
    await load();
  };

  const paperQuestions = (paper: Rec): Rec[] => {
    if (Array.isArray(paper.questions) && paper.questions.length) return paper.questions;
    const ids: number[] = paper.question_ids || [];
    return ids
      .map((id) => questions.find((q) => q.id === id))
      .filter(Boolean) as Rec[];
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold">{tl("Question Bank")}</h1>
          <p style={{ color: "var(--color-text-secondary)", marginTop: ".35rem" }}>
            {tl("Questions for online exams and printed papers. Teachers can also add questions from the Teacher portal.")}
          </p>
        </div>

        {loadError && <div className="role-alert role-alert--error" role="alert">{tl(loadError)}</div>}

        <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
          <div style={{ ...cardStyle, flex: "1 1 160px" }}>
            <div style={{ fontSize: "2rem", fontWeight: 800 }}>{summary?.total ?? questions.length}</div>
            <div style={{ color: "var(--color-text-secondary)" }}>{tl("questions in total")}</div>
          </div>
          <div style={{ ...cardStyle, flex: "1 1 160px" }}>
            <div style={{ fontSize: "2rem", fontWeight: 800 }}>{subjects.length}</div>
            <div style={{ color: "var(--color-text-secondary)" }}>{tl("subjects")}</div>
          </div>
          <div style={{ ...cardStyle, flex: "1 1 160px" }}>
            <div style={{ fontSize: "2rem", fontWeight: 800 }}>{papers.length}</div>
            <div style={{ color: "var(--color-text-secondary)" }}>{tl("papers generated")}</div>
          </div>
        </div>

        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: ".75rem" }}>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 700 }}>{tl("Questions")}</h2>
            <button type="button" className="btn btn-primary" onClick={openAdd}>
              {tl("Add question")}
            </button>
          </div>

          <div className="role-form-grid" style={{ marginTop: "1rem" }}>
            <Field label={tl("Subject")}>
              <select className="role-input" value={filter.subject}
                onChange={(e) => setFilter({ ...filter, subject: e.target.value, chapter: "" })}>
                <option value="">{tl("All subjects")}</option>
                {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label={tl("Class")}>
              <select className="role-input" value={filter.class_name}
                onChange={(e) => setFilter({ ...filter, class_name: e.target.value })}>
                <option value="">{tl("All classes")}</option>
                {classes.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label={tl("Chapter")}>
              <select className="role-input" value={filter.chapter}
                onChange={(e) => setFilter({ ...filter, chapter: e.target.value })}>
                <option value="">{tl("All chapters")}</option>
                {chapters.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label={tl("Difficulty")}>
              <select className="role-input" value={filter.difficulty}
                onChange={(e) => setFilter({ ...filter, difficulty: e.target.value })}>
                <option value="">{tl("All difficulties")}</option>
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>{difficultyLabel(tl, d)}</option>
                ))}
              </select>
            </Field>
            <Field label={tl("Type")}>
              <select className="role-input" value={filter.question_type}
                onChange={(e) => setFilter({ ...filter, question_type: e.target.value })}>
                <option value="">{tl("All types")}</option>
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>{typeLabel(tl, t)}</option>
                ))}
              </select>
            </Field>
            <Field label={tl("Search")}>
              <input className="role-input" value={filter.search}
                placeholder={tl("Search question text")}
                onChange={(e) => setFilter({ ...filter, search: e.target.value })} />
            </Field>
          </div>
          {filtersActive && (
            <button type="button" className="btn btn-secondary" style={{ marginTop: ".85rem" }}
              onClick={() => setFilter({ ...EMPTY_FILTER })}>
              {tl("Clear filters")}
            </button>
          )}

          <div style={{ marginTop: "1rem" }}>
            {loading ? (
              <p>{tl("Loading questions…")}</p>
            ) : questions.length === 0 ? (
              <div style={{ padding: ".5rem 0" }}>
                <p style={{ fontWeight: 600 }}>{tl("No questions yet.")}</p>
                <p style={{ color: "var(--color-text-secondary)", margin: ".35rem 0 1rem" }}>
                  {tl("Add your first question. Teachers and Admin can then use it in online exams and papers.")}
                </p>
                <button type="button" className="btn btn-primary" onClick={openAdd}>
                  {tl("Add question")}
                </button>
              </div>
            ) : filtered.length === 0 ? (
              <div style={{ padding: ".5rem 0" }}>
                <p style={{ fontWeight: 600 }}>{tl("No questions match these filters.")}</p>
                <p style={{ color: "var(--color-text-secondary)", margin: ".35rem 0 1rem" }}>
                  {tl("Try a different subject, class or chapter, or clear the filters to see every question.")}
                </p>
                <button type="button" className="btn btn-secondary"
                  onClick={() => setFilter({ ...EMPTY_FILTER })}>
                  {tl("Clear filters")}
                </button>
              </div>
            ) : (
              <>
                <p style={{ fontSize: ".9rem", color: "var(--color-text-secondary)", marginBottom: ".5rem" }}>
                  {tlf("Showing {0} of {1} questions", Math.min(filtered.length, 100), filtered.length)}
                </p>
                {filtered.slice(0, 100).map((q) => (
                  <div key={q.id} style={{
                    display: "flex", flexWrap: "wrap", gap: ".75rem", alignItems: "center",
                    padding: ".8rem 0", borderBottom: "1px solid var(--color-border)",
                  }}>
                    <div style={{ flex: "1 1 300px", minWidth: 0 }}>
                      <div>{q.question_text}</div>
                      <div style={{ fontSize: ".85rem", color: "var(--color-text-secondary)", marginTop: ".2rem" }}>
                        {[q.class_name || tl("All classes"), q.subject, q.chapter]
                          .filter(Boolean).join(" · ")}
                        {" · "}{typeLabel(tl, q.question_type)}
                        {" · "}{difficultyLabel(tl, q.difficulty)}
                        {" · "}{tlf("{0} marks", q.marks ?? 1)}
                      </div>
                      {confirmDelete === q.id && (
                        <p role="alert" style={{ color: "#b91c1c", fontWeight: 600, fontSize: ".9rem", marginTop: ".4rem" }}>
                          {tl("Delete this question? Exams and papers already made will keep their copy.")}
                        </p>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
                      <button type="button" className="btn btn-secondary" disabled={busy}
                        onClick={() => openEdit(q)}>
                        {tl("Edit")}
                      </button>
                      {confirmDelete === q.id ? (
                        <>
                          <button type="button" className="btn btn-danger" disabled={busy}
                            onClick={() => removeQuestion(q)}>
                            {tl("Yes, delete")}
                          </button>
                          <button type="button" className="btn btn-ghost" disabled={busy}
                            onClick={() => setConfirmDelete(null)}>
                            {tl("Keep")}
                          </button>
                        </>
                      ) : (
                        <button type="button" className="btn btn-outline" disabled={busy}
                          onClick={() => setConfirmDelete(q.id)}>
                          {tl("Delete")}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        </section>

        {showAdd && (
          <section style={cardStyle} ref={formRef}>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "1rem" }}>
              {editing ? tl("Edit question") : tl("Add question")}
            </h2>
            <QuestionForm
              key={editing?.id ?? "new"}
              classes={classes}
              subjects={subjects}
              chapters={uniq(questions.map((q) => q.chapter))}
              initial={editing}
              submitLabel={editing ? tl("Save changes") : tl("Add question")}
              busy={busy}
              onSubmit={saveQuestion}
              onCancel={() => { setShowAdd(false); setEditing(null); }}
            />
          </section>
        )}

        <section style={cardStyle}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: ".35rem" }}>
            {tl("Generate paper")}
          </h2>
          <p style={{ color: "var(--color-text-secondary)", marginBottom: "1rem", fontSize: ".92rem" }}>
            {tl("Build a printable paper section by section. Counts are checked against the questions available.")}
          </p>
          <BlueprintBuilder
            classes={classes}
            subjects={subjects}
            questions={questions}
            onGenerate={makePaper}
          />
        </section>

        <section style={cardStyle}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: ".35rem" }}>
            {tl("Generated papers")}
          </h2>
          {papers.length === 0 ? (
            <p style={{ color: "var(--color-text-secondary)" }}>
              {tl("No papers generated yet. Use Generate paper above to make the first one.")}
            </p>
          ) : (
            papers.map((paper) => {
              const pqs = paperQuestions(paper);
              return (
                <div key={paper.id} style={{ padding: ".8rem 0", borderBottom: "1px solid var(--color-border)" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: ".75rem", alignItems: "center" }}>
                    <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                      <strong>{paper.title}</strong>
                      <div style={{ fontSize: ".88rem", color: "var(--color-text-secondary)" }}>
                        {[paper.class_name, paper.subject].filter(Boolean).join(" · ")}
                        {" · "}{tlf("{0} questions", paper.question_ids?.length ?? pqs.length)}
                        {" · "}{tlf("{0} marks", paper.total_marks ?? 0)}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
                      <button type="button" className="btn btn-secondary"
                        onClick={() => setPreviewPaper(previewPaper === paper.id ? null : paper.id)}>
                        {previewPaper === paper.id ? tl("Hide preview") : tl("Preview")}
                      </button>
                      <button type="button" className="btn btn-secondary"
                        onClick={() => printPaper(paper.id).catch((e) => error(e.message))}>
                        {tl("Print paper")}
                      </button>
                      <button type="button" className="btn btn-outline"
                        onClick={() => printAnswerKey(paper.id).catch((e) => error(e.message))}>
                        {tl("Answer key")}
                      </button>
                    </div>
                  </div>
                  {previewPaper === paper.id && (
                    <ol style={{ margin: ".85rem 0 0", paddingInlineStart: "1.4rem" }}>
                      {pqs.length === 0 ? (
                        <p style={{ color: "var(--color-text-secondary)" }}>
                          {tl("Preview is not available for this paper. Use Print paper to see it.")}
                        </p>
                      ) : pqs.map((q, i) => (
                        <li key={q.id ?? i} style={{ marginBottom: ".6rem" }}>
                          {q.question_text || q.question}
                          {q.marks != null && (
                            <>{" "}<span className="badge badge-neutral">{tlf("{0} marks", q.marks)}</span></>
                          )}
                          {Array.isArray(q.options) && q.options.length > 0 && (
                            <div style={{ fontSize: ".9rem", color: "var(--color-text-secondary)" }}>
                              {q.options.map((opt: string, j: number) => (
                                <span key={j} style={{ marginInlineEnd: "1rem" }}>
                                  {String.fromCharCode(65 + j)}. {opt}
                                </span>
                              ))}
                            </div>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              );
            })
          )}
        </section>
      </div>
    </AppShell>
  );
}
