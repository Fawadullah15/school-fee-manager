"use client";
/**
 * Admin Online Exams — oversight only (2026-12-29 refinement).
 * Students take exams in the Student shell and teachers create exams
 * in the Teacher shell; neither flow lives on this page any more.
 * Admin sees every exam with status/results, can delete, and may also
 * create an exam with the same shared form (labelled Admin).
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { useToast } from "@/components/ui/Toast";
import { getSchoolClasses } from "@/lib/api";
import {
  createOnlineExam, deleteOnlineExam, getOnlineExamResults,
  getOnlineExams, getQuestionSummary, getQuestions, Rec,
} from "@/lib/phase7c-api";
import { useLanguage } from "@/lib/i18n-context";
import ExamCreateForm from "@/components/exams/ExamCreateForm";
import { ExamResultsView, ExamRow, cardStyle, uniq } from "@/components/exams/exam-shared";

export default function OnlineExamsPage() {
  const { tl, tlf } = useLanguage();
  const { success, error } = useToast();
  const [exams, setExams] = useState<Rec[]>([]);
  const [questions, setQuestions] = useState<Rec[]>([]);
  const [summary, setSummary] = useState<Rec | null>(null);
  const [schoolClasses, setSchoolClasses] = useState<string[]>([]);
  const [results, setResults] = useState<Rec | null>(null);
  const [resultsFor, setResultsFor] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    try {
      const [e, q, s] = await Promise.all([
        getOnlineExams(), getQuestions(), getQuestionSummary().catch(() => null),
      ]);
      setExams(Array.isArray(e) ? e : []);
      setQuestions(Array.isArray(q) ? q : []);
      setSummary(s);
      setLoadError("");
    } catch (err: any) {
      setLoadError(err?.message || tl("Online exams could not be loaded. Please try again."));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
    // Canonical class names (Grade names) from the school classes API.
    getSchoolClasses(true)
      .then((cls) => setSchoolClasses(uniq((cls || []).map((c: any) => c.name))))
      .catch(() => setSchoolClasses([]));
  }, [load]);

  const classes = useMemo(() => uniq([
    ...schoolClasses,
    ...questions.map((q) => q.class_name),
    ...exams.map((e) => e.class_name),
  ]), [schoolClasses, questions, exams]);
  const subjects = useMemo(() => uniq([
    ...Object.keys(summary?.by_subject || {}),
    ...questions.map((q) => q.subject),
    ...exams.map((e) => e.subject),
  ]), [summary, questions, exams]);

  const createExam = async (payload: Rec) => {
    const created = await createOnlineExam(payload);
    success(tlf("Exam created. Code: {0}. Students in this class will see it in their portal.",
      created?.exam_code || payload.exam_code || "—"));
    await load();
  };

  const showResults = async (exam: Rec) => {
    if (resultsFor === exam.id) { setResults(null); setResultsFor(null); return; }
    setBusy(true);
    try {
      setResults(await getOnlineExamResults(exam.id));
      setResultsFor(exam.id);
    } catch (err: any) {
      error(err?.message || tl("Results could not be loaded."));
    } finally { setBusy(false); }
  };

  const removeExam = async (exam: Rec) => {
    setBusy(true);
    try {
      await deleteOnlineExam(exam.id);
      success(tl("Exam deleted"));
      setConfirmDelete(null);
      if (resultsFor === exam.id) { setResults(null); setResultsFor(null); }
      await load();
    } catch (err: any) {
      error(err?.message || tl("The exam could not be deleted."));
    } finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold">{tl("Online Exams")}</h1>
          <p style={{ color: "var(--color-text-secondary)", marginTop: ".35rem" }}>
            {tl("Oversight for Admin: every online exam, its status and results. Teachers create exams in the Teacher portal and students attempt them in the Student portal.")}
          </p>
        </div>

        {loadError && (
          <div className="role-alert role-alert--error" role="alert">{tl(loadError)}</div>
        )}

        <section style={cardStyle}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: ".35rem" }}>
            {tl("All online exams")}
          </h2>
          {loading ? (
            <p>{tl("Loading exams…")}</p>
          ) : exams.length === 0 ? (
            <div style={{ padding: ".5rem 0" }}>
              <p style={{ fontWeight: 600 }}>{tl("No online exams yet.")}</p>
              <p style={{ color: "var(--color-text-secondary)", margin: ".35rem 0 1rem" }}>
                {tl("Teachers create exams in the Teacher portal from Question Bank questions. You can also create the first exam below as Admin.")}
              </p>
              <Link className="btn btn-secondary" href="/question-bank">
                {tl("Go to Question Bank")}
              </Link>
            </div>
          ) : (
            exams.map((exam) => (
              <React.Fragment key={exam.id}>
                <ExamRow exam={exam} actions={(
                  <>
                    <button type="button" className="btn btn-secondary" disabled={busy}
                      onClick={() => showResults(exam)}>
                      {resultsFor === exam.id ? tl("Hide results") : tl("Results")}
                    </button>
                    {confirmDelete === exam.id ? (
                      <>
                        <button type="button" className="btn btn-danger" disabled={busy}
                          onClick={() => removeExam(exam)}>
                          {tl("Yes, delete")}
                        </button>
                        <button type="button" className="btn btn-ghost" disabled={busy}
                          onClick={() => setConfirmDelete(null)}>
                          {tl("Keep")}
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-outline" disabled={busy}
                        onClick={() => setConfirmDelete(exam.id)}>
                        {tl("Delete")}
                      </button>
                    )}
                  </>
                )} />
                {confirmDelete === exam.id && (
                  <p role="alert" style={{ color: "#b91c1c", fontWeight: 600, fontSize: ".9rem", paddingBottom: ".6rem" }}>
                    {tlf("Delete “{0}”? Student attempts and results for this exam will also be removed.", exam.title)}
                  </p>
                )}
                {resultsFor === exam.id && results && <ExamResultsView results={results} />}
              </React.Fragment>
            ))
          )}
        </section>

        <section style={cardStyle}>
          <h2 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: ".35rem" }}>
            {tl("Create exam (Admin)")}
          </h2>
          <p style={{ color: "var(--color-text-secondary)", marginBottom: "1rem", fontSize: ".92rem" }}>
            {tl("The same form teachers use. Pick MCQ questions from the Question Bank; students in the class see the exam in their own portal.")}
          </p>
          <ExamCreateForm
            classes={classes}
            subjects={subjects}
            questions={questions}
            loadingQuestions={loading}
            questionBankHref="/question-bank"
            onCreate={createExam}
          />
        </section>
      </div>
    </AppShell>
  );
}
