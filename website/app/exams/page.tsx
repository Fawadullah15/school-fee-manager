"use client";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getAvailableClasses, getExamTerms, createExamTerm, getExamSubjects,
  createExamSubject, getMarksSheet, saveMarks, getExamResults,
  fetchResultCardObjectUrl,
} from "@/lib/api";
import { useLanguage } from "@/lib/i18n-context";

export default function ExamsPage() {
  const { tl } = useLanguage();
  const { success, error } = useToast();
  const [classes, setClasses] = useState<string[]>([]);
  const [className, setClassName] = useState("");
  const [terms, setTerms] = useState<any[]>([]);
  const [termId, setTermId] = useState<number | null>(null);
  const [termName, setTermName] = useState("");
  const [subjects, setSubjects] = useState<any[]>([]);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [subjectName, setSubjectName] = useState("");
  const [totalMarks, setTotalMarks] = useState(100);
  const [passMarks, setPassMarks] = useState(40);
  const [sheet, setSheet] = useState<any[]>([]);
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [absentIds, setAbsentIds] = useState<Record<number, boolean>>({});
  const [results, setResults] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const loadTerms = useCallback(async () => {
    const t = await getExamTerms();
    setTerms(t);
    if (t.length && termId == null) setTermId(t[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    getAvailableClasses().then((c) => {
      setClasses(c);
      if (c.length) setClassName(c[0]);
    }).catch(() => error(tl("Could not load classes")));
    loadTerms().catch(() => error(tl("Could not load exam terms")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadSubjects = useCallback(async () => {
    if (termId == null || !className) return;
    const s = await getExamSubjects(termId, className);
    setSubjects(s);
    setSubjectId(s.length ? s[0].id : null);
    const r = await getExamResults(termId, className);
    setResults(r.students || []);
  }, [termId, className]);

  useEffect(() => { loadSubjects().catch(() => {}); }, [loadSubjects]);

  useEffect(() => {
    if (subjectId == null) { setSheet([]); return; }
    getMarksSheet(subjectId).then((res) => {
      setSheet(res.students || []);
      const m: Record<number, string> = {};
      const a: Record<number, boolean> = {};
      (res.students || []).forEach((s: any) => {
        if (s.marks_obtained != null) m[s.id] = String(s.marks_obtained);
        a[s.id] = !!s.is_absent;
      });
      setMarks(m); setAbsentIds(a);
    }).catch(() => error(tl("Could not load marks sheet")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjectId]);

  const addTerm = async () => {
    if (!termName.trim()) return;
    try {
      const t = await createExamTerm({ name: termName.trim() });
      setTermName(""); await loadTerms(); setTermId(t.id);
      success(tl("Exam term created"));
    } catch { error(tl("Could not create exam term")); }
  };

  const addSubject = async () => {
    if (termId == null || !subjectName.trim()) return;
    try {
      await createExamSubject({
        exam_term_id: termId, class_name: className,
        name: subjectName.trim(), total_marks: totalMarks,
        pass_marks: passMarks,
      });
      setSubjectName(""); await loadSubjects();
      success(tl("Subject added"));
    } catch { error(tl("Could not add subject")); }
  };

  const save = async () => {
    if (subjectId == null) return;
    setBusy(true);
    try {
      const entries = sheet.map((s) => ({
        student_id: s.id,
        marks_obtained: absentIds[s.id] || marks[s.id] === "" || marks[s.id] == null
          ? null : Number(marks[s.id]),
        is_absent: !!absentIds[s.id],
      }));
      await saveMarks({ exam_subject_id: subjectId, entries });
      success(tl("Marks saved"));
      await loadSubjects();
    } catch { error(tl("Could not save marks — check values are within total marks")); }
    setBusy(false);
  };

  const openCard = async (studentId: number) => {
    if (termId == null) return;
    try {
      const url = await fetchResultCardObjectUrl(studentId, termId);
      window.open(url, "_blank");
    } catch { error(tl("Could not open result card")); }
  };

  const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px]";

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Exams & Results")}</h1>

        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-sm">{tl("Class")} <select className={inputCls} value={className}
              onChange={(e) => setClassName(e.target.value)}>
              {classes.map((c) => <option key={c} value={c}>{tl(String(c ?? ""))}</option>)}
            </select>
          </label>
          <label className="text-sm">{tl("Exam term")} <select className={inputCls} value={termId ?? ""}
              onChange={(e) => setTermId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{terms.length ? tl("Select term") : tl("No terms yet")}</option>
              {terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="text-sm">{tl("New exam term")} <input className={inputCls} value={termName}
              placeholder={tl("e.g. First Term 2026")}
              onChange={(e) => setTermName(e.target.value)} />
          </label>
          <Button onClick={addTerm}>{tl("Add Term")}</Button>
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-sm">{tl("Subject")} <select className={inputCls} value={subjectId ?? ""}
              onChange={(e) => setSubjectId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{subjects.length ? tl("Select subject") : tl("No subjects yet")}</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (/{s.total_marks})
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">{tl("New subject")} <input className={inputCls} value={subjectName}
              placeholder={tl("e.g. English")}
              onChange={(e) => setSubjectName(e.target.value)} />
          </label>
          <label className="text-sm">{tl("Total marks")} <input type="number" className={inputCls} value={totalMarks}
              onChange={(e) => setTotalMarks(Number(e.target.value))} />
          </label>
          <label className="text-sm">{tl("Pass marks")} <input type="number" className={inputCls} value={passMarks}
              onChange={(e) => setPassMarks(Number(e.target.value))} />
          </label>
          <Button onClick={addSubject}>{tl("Add Subject")}</Button>
        </div>

        <section>
          <h2 className="text-lg font-semibold mb-2">{tl("Marks entry")}</h2>
          <div className="overflow-x-auto border rounded">
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b">
                <th className="p-3">{tl("Student")}</th><th className="p-3">{tl("ID")}</th>
                <th className="p-3">{tl("Marks obtained")}</th><th className="p-3">{tl("Absent")}</th>
              </tr></thead>
              <tbody>
                {sheet.map((s) => (
                  <tr key={s.id} className="border-b">
                    <td className="p-3">{s.full_name}</td>
                    <td className="p-3">{s.student_id}</td>
                    <td className="p-3">
                      <input type="number" min={0}
                        className="border rounded px-3 py-2 min-h-[44px] w-32"
                        value={marks[s.id] ?? ""} disabled={!!absentIds[s.id]}
                        onChange={(e) => setMarks({ ...marks, [s.id]: e.target.value })} />
                    </td>
                    <td className="p-3">
                      <input type="checkbox" className="w-5 h-5"
                        checked={!!absentIds[s.id]}
                        onChange={(e) => setAbsentIds({ ...absentIds, [s.id]: e.target.checked })} />
                    </td>
                  </tr>
                ))}
                {!sheet.length && (
                  <tr><td className="p-3" colSpan={4}>
                    {tl("Add a subject for this class to enter marks.")} </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-3">
            <Button onClick={save} disabled={busy || subjectId == null}>
              {tl("Save Marks")} </Button>
          </div>
        </section>

        <section>
          <h2 className="text-lg font-semibold mb-2">{tl("Class results")}</h2>
          <div className="overflow-x-auto border rounded">
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b">
                <th className="p-3">{tl("Position")}</th><th className="p-3">{tl("Student")}</th>
                <th className="p-3">{tl("Obtained / Total")}</th>
                <th className="p-3">%</th><th className="p-3">{tl("Grade")}</th>
                <th className="p-3">{tl("Result")}</th><th className="p-3">{tl("Result card")}</th>
              </tr></thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.id} className="border-b">
                    <td className="p-3">{r.position}</td>
                    <td className="p-3">{r.full_name}</td>
                    <td className="p-3">{r.obtained_marks} / {r.total_marks}</td>
                    <td className="p-3">{r.percentage}%</td>
                    <td className="p-3">{r.grade}</td>
                    <td className="p-3">{r.result}</td>
                    <td className="p-3">
                      <button type="button" className="underline min-h-[44px]"
                        onClick={() => openCard(r.id)}>
                        {tl("Print / PDF")} </button>
                    </td>
                  </tr>
                ))}
                {!results.length && (
                  <tr><td className="p-3" colSpan={7}>{tl("No results yet.")}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
