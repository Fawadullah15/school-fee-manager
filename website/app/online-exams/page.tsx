"use client";
/** Phase 7C: Online MCQ exams — staff create/results, student attempt by code. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  createOnlineExam, getOnlineExams, deleteOnlineExam, getOnlineExamResults,
  fetchExamByCode, submitExamAttempt, getQuestions,
} from "@/lib/phase7c-api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export default function OnlineExamsPage() {
  const { success, error } = useToast();
  const [exams, setExams] = useState<any[]>([]);
  const [mcqs, setMcqs] = useState<any[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [results, setResults] = useState<any>(null);
  const [form, setForm] = useState({ title: "", subject: "", class_name: "",
    exam_code: "", starts_at: "", ends_at: "", duration_minutes: 30,
    pass_percentage: 40, negative_marking: 0, max_attempts: 1 });
  const [student, setStudent] = useState({ code: "", student_code: "" });
  const [attemptExam, setAttemptExam] = useState<any>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [attemptResult, setAttemptResult] = useState<any>(null);
  const [startedAt, setStartedAt] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [e, q] = await Promise.all([getOnlineExams(), getQuestions({ question_type: "mcq" })]);
      setExams(e); setMcqs(q);
    } catch { /* not integrated yet */ }
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, msg?: string) => {
    setBusy(true);
    try { const r = await fn(); if (msg) success(msg); load(); return r; }
    catch (e: any) { error(e?.message || "Action failed"); }
    finally { setBusy(false); }
  };

  const startAttempt = async () => {
    const exam = await run(() => fetchExamByCode(student.code));
    if (exam) {
      setAttemptExam(exam); setAnswers({}); setAttemptResult(null);
      setStartedAt(new Date().toISOString());
    }
  };

  const submitAttempt = async () => {
    const r = await run(() => submitExamAttempt(student.code, {
      student_code: student.student_code, answers, started_at: startedAt }));
    if (r) { setAttemptResult(r); setAttemptExam(null); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">Online Exams (MCQ, auto-marked)</h1>

        <section className="border rounded p-4 bg-white space-y-3">
          <h2 className="font-semibold">Student: take an exam</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-sm">Exam code
              <input className={inputCls} value={student.code}
                onChange={(e) => setStudent({ ...student, code: e.target.value.toUpperCase() })} /></label>
            <label className="text-sm">Your student ID
              <input className={inputCls} value={student.student_code}
                onChange={(e) => setStudent({ ...student, student_code: e.target.value })} /></label>
          </div>
          {!attemptExam && (
            <Button disabled={busy || !student.code || !student.student_code}
              className="min-h-[48px]" onClick={startAttempt}>Open exam</Button>)}
          {attemptExam && (
            <div className="space-y-4">
              <p className="font-medium">{attemptExam.title} · {attemptExam.total_marks} marks
                {attemptExam.duration_minutes ? ` · ${attemptExam.duration_minutes} minutes` : ""}</p>
              {attemptExam.questions.map((q: any, i: number) => (
                <fieldset key={q.question_id} className="border rounded p-3">
                  <legend className="text-sm font-medium px-1">
                    {i + 1}. {q.question_text} [{q.marks}]</legend>
                  {q.options.map((opt: string, j: number) => {
                    const letter = String.fromCharCode(65 + j);
                    return (
                      <label key={j} className="flex items-center gap-2 min-h-[44px] text-sm">
                        <input type="radio" name={`q-${q.question_id}`}
                          checked={answers[String(q.question_id)] === letter}
                          onChange={() => setAnswers({ ...answers, [String(q.question_id)]: letter })} />
                        {letter}. {opt}</label>);
                  })}
                </fieldset>))}
              <Button disabled={busy} className="min-h-[48px]" onClick={submitAttempt}>
                Submit answers</Button>
            </div>)}
          {attemptResult && (
            <div className="bg-green-50 border border-green-300 rounded p-3 text-sm">
              {attemptResult.message || (
                <>Score: <strong>{attemptResult.score}/{attemptResult.total_marks}</strong> (
                {attemptResult.percentage}%) — {attemptResult.passed ? "PASS" : "FAIL"} ·{" "}
                {attemptResult.correct_count} correct, {attemptResult.wrong_count} wrong,{" "}
                {attemptResult.unanswered_count} unanswered</>)}
            </div>)}
        </section>

        <section className="border rounded p-4 bg-white space-y-3">
          <h2 className="font-semibold">Teacher: create exam from question bank MCQs</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(["title", "subject", "class_name", "exam_code"] as const).map((k) => (
              <label key={k} className="text-sm capitalize">{k.replace("_", " ")}
                {k === "exam_code" ? " (blank = auto)" : ""}
                <input className={inputCls} value={form[k]}
                  onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>))}
            <label className="text-sm">Starts at
              <input type="datetime-local" className={inputCls} value={form.starts_at}
                onChange={(e) => setForm({ ...form, starts_at: e.target.value })} /></label>
            <label className="text-sm">Ends at
              <input type="datetime-local" className={inputCls} value={form.ends_at}
                onChange={(e) => setForm({ ...form, ends_at: e.target.value })} /></label>
            {([["duration_minutes", "Duration (minutes)"], ["pass_percentage", "Pass %"],
               ["negative_marking", "Negative marking / wrong"], ["max_attempts", "Max attempts"]] as const)
              .map(([k, label]) => (
                <label key={k} className="text-sm">{label}
                  <input type="number" step="any" className={inputCls} value={form[k]}
                    onChange={(e) => setForm({ ...form, [k]: Number(e.target.value) })} /></label>))}
          </div>
          <div className="max-h-56 overflow-y-auto border rounded p-2">
            {mcqs.length === 0 && <p className="text-sm text-gray-500">
              No MCQs in the question bank yet — add some on the Question Bank page.</p>}
            {mcqs.map((q) => (
              <label key={q.id} className="flex items-center gap-2 min-h-[44px] text-sm">
                <input type="checkbox" checked={selected.includes(q.id)}
                  onChange={(e) => setSelected(e.target.checked
                    ? [...selected, q.id] : selected.filter((x) => x !== q.id))} />
                [{q.subject} · {q.difficulty} · {q.marks} marks] {q.question_text}</label>))}
          </div>
          <Button disabled={busy || !form.title || selected.length === 0} className="min-h-[48px]"
            onClick={() => run(() => createOnlineExam({
              ...form, question_ids: selected,
              exam_code: form.exam_code || undefined,
              starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : undefined,
              ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : undefined,
            }), "Exam created — share its code with students")}>
            Create exam ({selected.length} questions)</Button>
        </section>

        <section className="border rounded p-4 bg-white space-y-2">
          <h2 className="font-semibold">Exams &amp; results</h2>
          {exams.map((e) => (
            <div key={e.id} className="flex flex-wrap gap-3 items-center py-1 text-sm border-b">
              <span>{e.title} · code <strong>{e.exam_code}</strong> · {e.class_name || "all classes"} ·{" "}
                {e.question_count} questions · {e.total_marks} marks · {e.window_status} ·{" "}
                {e.attempt_count} attempts</span>
              <Button disabled={busy} onClick={async () =>
                setResults(await run(() => getOnlineExamResults(e.id)))}>Results</Button>
              <Button disabled={busy}
                onClick={() => run(() => deleteOnlineExam(e.id), "Deleted")}>Delete</Button>
            </div>))}
          {results && (
            <div className="text-sm space-y-1 pt-2">
              <p><strong>{results.exam.title}</strong> — {results.attempt_count} attempts,
                average {results.average_percentage}%, pass {results.pass_count},
                fail {results.fail_count}, highest {results.highest_score}</p>
              {results.attempts.map((a: any) => (
                <div key={a.id} className="flex justify-between border-b py-1">
                  <span>#{a.rank} {a.student_name} ({a.student_code})</span>
                  <span>{a.score}/{a.total_marks} · {a.percentage}% · {a.passed ? "PASS" : "FAIL"}</span>
                </div>))}
            </div>)}
        </section>
      </div>
    </AppShell>
  );
}
