"use client";
/**
 * Student shell: Online Exams for the student's own class.
 * No manual student ID and no exam-code entry: the signed-in student
 * sees upcoming / open / closed exams, attempts left and their result,
 * opens an open exam, answers MCQs and submits for an instant score.
 */
import React, { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n-context";
import { asList } from "@/lib/role-api";
import {
  getStudentOnlineExam, getStudentOnlineExams,
  submitStudentOnlineExamAttempt, Rec,
} from "@/lib/phase7c-api";
import { demoOnlineExams, demoQuestions } from "@/lib/role-demo";
import { ExamStatusBadge, examWindowStatus, fmtDateTime } from "./exam-shared";

export default function StudentExams({
  token, demo,
}: {
  token: string; demo: boolean;
}) {
  const { tl, tlf } = useLanguage();
  const [exams, setExams] = useState<Rec[] | null>(null);
  const [openExam, setOpenExam] = useState<Rec | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [startedAt, setStartedAt] = useState("");
  const [result, setResult] = useState<Rec | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    if (demo) {
      setExams((prev) => prev ?? demoOnlineExams);
      return;
    }
    try {
      setExams(asList(await getStudentOnlineExams(token)));
    } catch (e2: any) {
      setErr(e2?.message || tl("Online exams could not be loaded. Please try again."));
      setExams([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, token]);

  useEffect(() => { load(); }, [load]);

  const start = async (exam: Rec) => {
    setBusy(true); setErr(""); setResult(null);
    try {
      const detail = demo
        ? (demoOnlineExams.find((e) => e.id === exam.id) || exam)
        : await getStudentOnlineExam(token, exam.id);
      setOpenExam(detail);
      setAnswers({});
      setStartedAt(new Date().toISOString());
    } catch (e2: any) {
      setErr(e2?.message || tl("This exam could not be opened."));
    } finally { setBusy(false); }
  };

  const submit = async () => {
    if (!openExam) return;
    setBusy(true); setErr("");
    try {
      let r: Rec;
      if (demo) {
        // Demo marking only, against the labelled sample answer key.
        const questions: Rec[] = openExam.questions || [];
        let score = 0; let correct = 0; let wrong = 0;
        questions.forEach((q) => {
          const key = demoQuestions.find((d) => d.id === (q.question_id ?? q.id));
          const given = answers[String(q.question_id ?? q.id)];
          if (!given) return;
          if (key && given === key.correct_answer) { correct += 1; score += Number(q.marks) || 0; }
          else wrong += 1;
        });
        const total = openExam.total_marks
          || questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
        const percentage = total ? Math.round((score / total) * 1000) / 10 : 0;
        r = {
          score, total_marks: total, percentage,
          passed: percentage >= (openExam.pass_percentage ?? 40),
          correct_count: correct, wrong_count: wrong,
          unanswered_count: questions.length - correct - wrong,
        };
        setExams((prev) => (prev || []).map((e) => (e.id === openExam.id
          ? { ...e, attempts_used: (e.attempts_used || 0) + 1,
              attempts_left: Math.max(0, (e.attempts_left ?? 1) - 1), result: r }
          : e)));
      } else {
        r = await submitStudentOnlineExamAttempt(token, openExam.id, {
          answers, started_at: startedAt,
        });
        await load();
      }
      setResult(r);
      setOpenExam(null);
    } catch (e2: any) {
      setErr(e2?.message || tl("Your answers could not be submitted. Please try again."));
    } finally { setBusy(false); }
  };

  const questions: Rec[] = openExam?.questions || [];
  const answered = questions.filter((q) => answers[String(q.question_id ?? q.id)]).length;

  return (
    <section className="role-card">
      <h2>{tl("Online Exams")}</h2>
      {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{tl(err)}</div>}
      {result && (
        <div className="role-alert role-alert--ok" role="status" style={{ marginBottom: "1rem" }}>
          <strong style={{ fontSize: "1.3rem" }}>{result.score}/{result.total_marks}</strong>
          {" "}({result.percentage}%) — {result.passed ? tl("PASS") : tl("FAIL")}
          {result.correct_count != null && (
            <>{" · "}{tlf("{0} correct, {1} wrong, {2} unanswered",
              result.correct_count, result.wrong_count ?? 0, result.unanswered_count ?? 0)}</>
          )}
        </div>
      )}

      {openExam ? (
        <div>
          <h3 style={{ marginBottom: ".35rem" }}>{openExam.title}</h3>
          <p style={{ fontSize: ".9rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
            {[openExam.subject, openExam.class_name].filter(Boolean).join(" · ")}
            {" · "}{tlf("{0} marks", openExam.total_marks ?? 0)}
            {openExam.duration_minutes ? ` · ${tlf("{0} minutes", openExam.duration_minutes)}` : ""}
            {" · "}{tlf("{0} of {1} answered", answered, questions.length)}
          </p>
          {questions.map((q, i) => {
            const qid = String(q.question_id ?? q.id);
            return (
              <fieldset key={qid} style={{
                border: "1px solid var(--color-border)", borderRadius: "var(--radius-md, 12px)",
                padding: "1rem", marginBottom: "1rem",
              }}>
                <legend style={{ fontWeight: 700, padding: "0 .4rem" }}>
                  {i + 1}. {q.question_text || q.question}
                  {q.marks != null && <>{" "}<span className="badge badge-neutral">{tlf("{0} marks", q.marks)}</span></>}
                </legend>
                {(q.options || []).map((opt: string, j: number) => {
                  const letter = String.fromCharCode(65 + j);
                  const picked = answers[qid] === letter;
                  return (
                    <label key={j} style={{
                      display: "flex", alignItems: "center", gap: ".6rem", minHeight: 48,
                      padding: ".45rem .7rem", marginTop: ".45rem", cursor: "pointer",
                      border: `1.5px solid ${picked ? "var(--color-ink)" : "var(--color-border)"}`,
                      borderRadius: "var(--radius-md, 12px)",
                      background: picked ? "var(--color-surface-soft, #f6f7f9)" : "#fff",
                      fontWeight: picked ? 700 : 400,
                    }}>
                      <input type="radio" name={`exam-q-${qid}`} style={{ width: 20, height: 20 }}
                        checked={picked}
                        onChange={() => setAnswers({ ...answers, [qid]: letter })} />
                      {letter}. {opt}
                    </label>
                  );
                })}
              </fieldset>
            );
          })}
          <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={submit}>
              {busy ? tl("Submitting…") : tl("Submit answers")}
            </button>
            <button type="button" className="btn btn-secondary btn-lg" disabled={busy}
              onClick={() => setOpenExam(null)}>
              {tl("Back to exams")}
            </button>
          </div>
          {answered < questions.length && (
            <p style={{ fontSize: ".9rem", color: "var(--color-text-secondary)", marginTop: ".6rem" }}>
              {tlf("{0} question(s) are still unanswered. You can submit, but unanswered questions get 0 marks.",
                questions.length - answered)}
            </p>
          )}
        </div>
      ) : exams === null ? (
        <p>{tl("Loading exams…")}</p>
      ) : exams.length === 0 ? (
        <p style={{ fontSize: ".95rem" }}>
          {tl("No online exams for your class yet. When your teacher creates one, it will appear here.")}
        </p>
      ) : (
        exams.map((exam) => {
          const status = examWindowStatus(exam);
          const attemptsLeft = exam.attempts_left
            ?? (exam.max_attempts != null
              ? Math.max(0, exam.max_attempts - (exam.attempts_used || 0)) : null);
          const canStart = status === "open" && (attemptsLeft == null || attemptsLeft > 0);
          return (
            <div key={exam.id} style={{
              display: "flex", flexWrap: "wrap", gap: ".75rem", alignItems: "center",
              padding: ".9rem 0", borderBottom: "1px solid var(--color-border)",
            }}>
              <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                <div style={{ display: "flex", gap: ".5rem", alignItems: "center", flexWrap: "wrap" }}>
                  <strong>{exam.title}</strong>
                  <ExamStatusBadge exam={exam} />
                  {exam.result && (
                    <span className={`badge ${exam.result.passed ? "badge-success" : "badge-error"}`}>
                      {exam.result.score}/{exam.result.total_marks} · {exam.result.percentage}%
                      {" · "}{exam.result.passed ? tl("PASS") : tl("FAIL")}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: ".88rem", color: "var(--color-text-secondary)", marginTop: ".25rem" }}>
                  {[exam.subject, exam.class_name].filter(Boolean).join(" · ")}
                  {" · "}{tlf("{0} questions", exam.question_count ?? 0)}
                  {" · "}{tlf("{0} marks", exam.total_marks ?? 0)}
                  {exam.duration_minutes ? ` · ${tlf("{0} minutes", exam.duration_minutes)}` : ""}
                </div>
                <div style={{ fontSize: ".88rem", color: "var(--color-text-secondary)" }}>
                  {status === "upcoming" && tlf("Opens {0}. Come back then to start.", fmtDateTime(exam.starts_at))}
                  {status === "open" && tlf("Closes {0}.", fmtDateTime(exam.ends_at))}
                  {status === "closed" && tlf("Closed {0}. This exam can no longer be attempted.", fmtDateTime(exam.ends_at))}
                  {attemptsLeft != null && (
                    <>{" "}{attemptsLeft > 0
                      ? tlf("Attempts left: {0}", attemptsLeft)
                      : tl("No attempts left.")}</>
                  )}
                </div>
              </div>
              {canStart ? (
                <button type="button" className="btn btn-primary btn-lg" disabled={busy}
                  onClick={() => start(exam)}>
                  {tl("Start exam")}
                </button>
              ) : (
                <button type="button" className="btn btn-secondary btn-lg" disabled
                  style={{ backgroundColor: "#d1d5db", color: "#6b7280", opacity: 1 }}>
                  {status === "upcoming" ? tl("Not open yet")
                    : status === "closed" ? tl("Closed")
                    : tl("No attempts left")}
                </button>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}
