"use client";
/**
 * Teacher shell: Online Exams + Question Bank.
 * Teacher creates exams for assigned classes only, sees own exams and
 * results, and adds questions through the teacher question-bank API.
 * Demo mode uses labelled sample data and keeps changes locally.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/lib/i18n-context";
import { asList } from "@/lib/role-api";
import {
  createTeacherOnlineExam, createTeacherQuestion, getTeacherOnlineExamResults,
  getTeacherOnlineExams, getTeacherQuestionSummary, getTeacherQuestions, Rec,
} from "@/lib/phase7c-api";
import { demoExamResults, demoOnlineExams, demoQuestions } from "@/lib/role-demo";
import ExamCreateForm from "./ExamCreateForm";
import QuestionForm from "./QuestionForm";
import {
  ExamResultsView, ExamRow, difficultyLabel, typeLabel, uniq,
} from "./exam-shared";

export default function TeacherExams({
  token, demo, classes,
}: {
  token: string; demo: boolean; classes: Rec[];
}) {
  const { tl, tlf } = useLanguage();
  const [view, setView] = useState<"exams" | "bank">("exams");
  const [exams, setExams] = useState<Rec[]>([]);
  const [questions, setQuestions] = useState<Rec[]>([]);
  const [summary, setSummary] = useState<Rec | null>(null);
  const [results, setResults] = useState<Rec | null>(null);
  const [resultsFor, setResultsFor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const classNames = useMemo(() => uniq(classes.map((c) => c.class_name)), [classes]);
  const subjects = useMemo(() => uniq([
    ...classes.flatMap((c) => (Array.isArray(c.subjects) ? c.subjects : [])),
    ...questions.map((q) => q.subject),
    ...Object.keys(summary?.by_subject || {}),
  ]), [classes, questions, summary]);
  const chapters = useMemo(() => uniq(questions.map((q) => q.chapter)), [questions]);

  const load = useCallback(async () => {
    if (demo) {
      setExams((prev) => (prev.length ? prev : demoOnlineExams));
      setQuestions((prev) => (prev.length ? prev : demoQuestions));
      setLoading(false);
      return;
    }
    try {
      const [e, q, s] = await Promise.all([
        getTeacherOnlineExams(token).then(asList),
        getTeacherQuestions(token).then(asList),
        getTeacherQuestionSummary(token).catch(() => null),
      ]);
      setExams(e); setQuestions(q); setSummary(s);
    } catch (e2: any) {
      setErr(e2?.message || tl("Online exams could not be loaded. Please try again."));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, token]);

  useEffect(() => { load(); }, [load]);

  const createExam = async (payload: Rec) => {
    if (demo) {
      const picked = questions.filter((q) => payload.question_ids.includes(q.id));
      setExams((prev) => [{
        ...payload, id: Date.now(), exam_code: payload.exam_code || "DEMO42XY",
        question_count: picked.length,
        total_marks: picked.reduce((sum, q) => sum + (Number(q.marks) || 0), 0),
        attempt_count: 0,
      }, ...prev]);
      setMsg(tl("Exam created (demo). Students in this class will see it in their portal."));
      return;
    }
    const created = await createTeacherOnlineExam(token, payload);
    setMsg(tlf("Exam created. Code: {0}. Students in this class will see it in their portal.",
      created?.exam_code || payload.exam_code || "—"));
    await load();
  };

  const showResults = async (exam: Rec) => {
    if (resultsFor === exam.id) { setResults(null); setResultsFor(null); return; }
    setBusy(true); setErr("");
    try {
      const r = demo
        ? { ...demoExamResults, exam: { ...demoExamResults.exam, title: exam.title } }
        : await getTeacherOnlineExamResults(token, exam.id);
      setResults(r); setResultsFor(exam.id);
    } catch (e2: any) {
      setErr(e2?.message || tl("Results could not be loaded."));
    } finally { setBusy(false); }
  };

  const addQuestion = async (payload: Rec) => {
    setBusy(true); setErr(""); setMsg("");
    try {
      if (demo) {
        setQuestions((prev) => [{ ...payload, id: Date.now() }, ...prev]);
      } else {
        await createTeacherQuestion(token, payload);
        await load();
      }
      setMsg(tl("Question added to the Question Bank."));
    } catch (e2: any) {
      setErr(e2?.message || tl("The question could not be added."));
    } finally { setBusy(false); }
  };

  return (
    <>
      <div className="pill-tabs" role="tablist" aria-label={tl("Online exams and question bank")}
        style={{ marginBottom: "1rem" }}>
        <button type="button" role="tab" aria-selected={view === "exams"}
          className={`pill-tab${view === "exams" ? " active" : ""}`}
          onClick={() => setView("exams")}>
          {tl("Online Exams")}
        </button>
        <button type="button" role="tab" aria-selected={view === "bank"}
          className={`pill-tab${view === "bank" ? " active" : ""}`}
          onClick={() => setView("bank")}>
          {tl("Question Bank")}
        </button>
      </div>

      {msg && <div className="role-alert role-alert--ok" role="status" style={{ marginBottom: "1rem" }}>{msg}</div>}
      {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{tl(err)}</div>}

      {view === "exams" ? (
        <>
          <section className="role-card">
            <h2>{tl("Create online exam")}</h2>
            <p style={{ fontSize: ".92rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
              {tl("For your assigned classes only. Pick MCQ questions from the Question Bank; students in the class see the exam in their own portal.")}
            </p>
            {classNames.length === 0 ? (
              <p>{tl("No classes are assigned to you yet. Please ask the school office to assign your classes.")}</p>
            ) : (
              <ExamCreateForm
                classes={classNames}
                subjects={subjects}
                questions={questions}
                loadingQuestions={loading}
                onGoQuestionBank={() => setView("bank")}
                onCreate={createExam}
              />
            )}
          </section>

          <section className="role-card">
            <h2>{tl("My online exams")}</h2>
            {loading ? (
              <p>{tl("Loading exams…")}</p>
            ) : exams.length === 0 ? (
              <p style={{ fontSize: ".95rem" }}>
                {tl("You have not created any online exam yet. Create your first exam above.")}
              </p>
            ) : (
              exams.map((exam) => (
                <React.Fragment key={exam.id}>
                  <ExamRow exam={exam} actions={(
                    <button type="button" className="btn btn-secondary" disabled={busy}
                      onClick={() => showResults(exam)}>
                      {resultsFor === exam.id ? tl("Hide results") : tl("Results")}
                    </button>
                  )} />
                  {resultsFor === exam.id && results && <ExamResultsView results={results} />}
                </React.Fragment>
              ))
            )}
          </section>
        </>
      ) : (
        <>
          <section className="role-card">
            <h2>{tl("Add question")}</h2>
            <QuestionForm
              classes={classNames}
              subjects={subjects}
              chapters={chapters}
              submitLabel={tl("Add question")}
              busy={busy}
              onSubmit={addQuestion}
            />
          </section>
          <section className="role-card">
            <h2>{tl("Questions")}</h2>
            {loading ? (
              <p>{tl("Loading questions…")}</p>
            ) : questions.length === 0 ? (
              <p>{tl("No questions yet. Add your first question above, then use it in an online exam.")}</p>
            ) : (
              questions.slice(0, 100).map((q) => (
                <div key={q.id} style={{
                  padding: ".7rem 0", borderBottom: "1px solid var(--color-border)",
                }}>
                  <div>{q.question_text}</div>
                  <div style={{ fontSize: ".85rem", color: "var(--color-text-secondary)" }}>
                    {[q.class_name, q.subject, q.chapter].filter(Boolean).join(" · ")}
                    {" · "}{typeLabel(tl, q.question_type)}
                    {" · "}{difficultyLabel(tl, q.difficulty)}
                    {" · "}{tlf("{0} marks", q.marks ?? 1)}
                  </div>
                </div>
              ))
            )}
          </section>
        </>
      )}
    </>
  );
}
