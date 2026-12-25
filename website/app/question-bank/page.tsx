"use client";
/** Phase 7C: Question bank CRUD + blueprint paper generator (print + key). */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  createQuestion, getQuestions, deleteQuestion, getQuestionSummary,
  generatePaper, getPapers, printPaper, printAnswerKey,
} from "@/lib/phase7c-api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const TYPES = ["mcq", "short", "long", "true_false", "fill_blank"];

export default function QuestionBankPage() {
  const { success, error } = useToast();
  const [questions, setQuestions] = useState<any[]>([]);
  const [papers, setPapers] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [filter, setFilter] = useState({ subject: "", chapter: "", difficulty: "", question_type: "" });
  const [form, setForm] = useState({ subject: "", class_name: "", chapter: "",
    difficulty: "easy", question_type: "mcq", question_text: "",
    options: "Option A\nOption B\nOption C\nOption D", correct_answer: "A", marks: 1 });
  const [paper, setPaper] = useState({ title: "", subject: "", class_name: "",
    duration_minutes: 60, instructions: "Attempt all questions.",
    blueprint: JSON.stringify([
      { question_type: "mcq", difficulty: "easy", count: 5, marks_each: 1 },
      { question_type: "short", difficulty: "medium", count: 3, marks_each: 3 }], null, 1) });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [q, p, s] = await Promise.all([getQuestions(filter), getPapers(), getQuestionSummary()]);
      setQuestions(q); setPapers(p); setSummary(s);
    } catch { /* not integrated yet */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter.subject, filter.chapter, filter.difficulty, filter.question_type]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { const r = await fn(); success(msg); load(); return r; }
    catch (e: any) { error(e?.message || "Action failed"); }
    finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">Question Bank &amp; Paper Generator</h1>
        {summary && <p className="text-sm text-gray-600">{summary.total} active questions ·{" "}
          by subject: {Object.entries(summary.by_subject).map(([k, v]) => `${k}: ${v}`).join(", ") || "—"}</p>}

        <section className="border rounded p-4 bg-white space-y-3">
          <h2 className="font-semibold">Add question</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(["subject", "class_name", "chapter"] as const).map((k) => (
              <label key={k} className="text-sm capitalize">{k.replace("_", " ")}
                <input className={inputCls} value={form[k]}
                  onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>))}
            <label className="text-sm">Type
              <select className={inputCls} value={form.question_type}
                onChange={(e) => setForm({ ...form, question_type: e.target.value })}>
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
            <label className="text-sm">Difficulty
              <select className={inputCls} value={form.difficulty}
                onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
                {["easy", "medium", "hard"].map((d) => <option key={d}>{d}</option>)}</select></label>
            <label className="text-sm">Marks
              <input type="number" min={0.5} step={0.5} className={inputCls} value={form.marks}
                onChange={(e) => setForm({ ...form, marks: Number(e.target.value) })} /></label>
          </div>
          <label className="block text-sm">Question
            <textarea className={inputCls} rows={2} value={form.question_text}
              onChange={(e) => setForm({ ...form, question_text: e.target.value })} /></label>
          {form.question_type === "mcq" && (
            <label className="block text-sm">Options (one per line)
              <textarea className={inputCls} rows={4} value={form.options}
                onChange={(e) => setForm({ ...form, options: e.target.value })} /></label>)}
          <label className="block text-sm">Correct answer (MCQ: letter A/B/C/D, or model answer)
            <input className={inputCls} value={form.correct_answer}
              onChange={(e) => setForm({ ...form, correct_answer: e.target.value })} /></label>
          <Button disabled={busy || !form.subject || !form.question_text} className="min-h-[48px]"
            onClick={() => run(() => createQuestion({ ...form,
              options: form.question_type === "mcq"
                ? form.options.split("\n").map((s) => s.trim()).filter(Boolean) : [] }),
              "Question added")}>Add question</Button>
        </section>

        <section className="border rounded p-4 bg-white space-y-3">
          <h2 className="font-semibold">Questions</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(["subject", "chapter"] as const).map((k) => (
              <label key={k} className="text-sm capitalize">{k}
                <input className={inputCls} value={filter[k]}
                  onChange={(e) => setFilter({ ...filter, [k]: e.target.value })} /></label>))}
            <label className="text-sm">Difficulty
              <select className={inputCls} value={filter.difficulty}
                onChange={(e) => setFilter({ ...filter, difficulty: e.target.value })}>
                <option value="">All</option>
                {["easy", "medium", "hard"].map((d) => <option key={d}>{d}</option>)}</select></label>
            <label className="text-sm">Type
              <select className={inputCls} value={filter.question_type}
                onChange={(e) => setFilter({ ...filter, question_type: e.target.value })}>
                <option value="">All</option>
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
          </div>
          {questions.slice(0, 100).map((q) => (
            <div key={q.id} className="flex flex-wrap gap-3 items-center py-1 text-sm border-b">
              <span>[{q.subject}{q.chapter ? ` · ${q.chapter}` : ""} · {q.difficulty} ·{" "}
                {q.question_type} · {q.marks} marks] {q.question_text}</span>
              <Button disabled={busy}
                onClick={() => run(() => deleteQuestion(q.id), "Deleted")}>Delete</Button>
            </div>))}
          {questions.length === 0 && <p className="text-sm text-gray-500">No questions match.</p>}
        </section>

        <section className="border rounded p-4 bg-white space-y-3">
          <h2 className="font-semibold">Generate paper from blueprint</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(["title", "subject", "class_name"] as const).map((k) => (
              <label key={k} className="text-sm capitalize">{k.replace("_", " ")}
                <input className={inputCls} value={paper[k]}
                  onChange={(e) => setPaper({ ...paper, [k]: e.target.value })} /></label>))}
            <label className="text-sm">Duration (minutes)
              <input type="number" className={inputCls} value={paper.duration_minutes}
                onChange={(e) => setPaper({ ...paper, duration_minutes: Number(e.target.value) })} /></label>
            <label className="text-sm sm:col-span-2">Instructions
              <input className={inputCls} value={paper.instructions}
                onChange={(e) => setPaper({ ...paper, instructions: e.target.value })} /></label>
          </div>
          <label className="block text-sm">Blueprint sections (JSON: type / difficulty / chapter / count / marks_each)
            <textarea className={`${inputCls} font-mono text-xs`} rows={6} value={paper.blueprint}
              onChange={(e) => setPaper({ ...paper, blueprint: e.target.value })} /></label>
          <Button disabled={busy || !paper.title || !paper.subject} className="min-h-[48px]"
            onClick={() => {
              let blueprint: any;
              try { blueprint = JSON.parse(paper.blueprint); }
              catch { error("Blueprint JSON is invalid"); return; }
              run(() => generatePaper({ ...paper, blueprint }), "Paper generated");
            }}>Generate paper</Button>
          {papers.map((p) => (
            <div key={p.id} className="flex flex-wrap gap-3 items-center py-1 text-sm border-b">
              <span>{p.title} · {p.subject} · {p.total_marks} marks · {p.question_ids?.length} questions</span>
              <Button onClick={() => printPaper(p.id).catch((e) => error(e.message))}>
                Print paper / PDF</Button>
              <Button onClick={() => printAnswerKey(p.id).catch((e) => error(e.message))}>
                Answer key</Button>
            </div>))}
        </section>
      </div>
    </AppShell>
  );
}
