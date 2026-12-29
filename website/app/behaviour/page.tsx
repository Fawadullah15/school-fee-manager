"use client";
/** Phase 7C: Behaviour & skills — domain ratings per student + reports. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getBehaviourDomains, createBehaviour, getBehaviour, deleteBehaviour,
  getStudentBehaviourReport, getClassBehaviourReport,
} from "@/lib/phase7c-api";

import { StudentPicker, PickedStudent } from "@/components/ui/StudentPicker";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export default function BehaviourPage() {
  const { tl } = useLanguage();
  const { success, error } = useToast();
  const [domains, setDomains] = useState<string[]>(["behaviour", "punctuality", "teamwork"]);
  const [records, setRecords] = useState<any[]>([]);
  const [report, setReport] = useState<any>(null);
  const [form, setForm] = useState({ student_code: "", term: "Term 1",
    domain: "behaviour", rating: 3, comment: "" });
  const [lookup, setLookup] = useState({ student_code: "", class_name: "", term: "" });
  const [picked, setPicked] = useState<PickedStudent | null>(null);
  const [pickedLookup, setPickedLookup] = useState<PickedStudent | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setRecords(await getBehaviour()); } catch { /* not integrated yet */ }
  }, []);
  useEffect(() => {
    load();
    getBehaviourDomains().then((d) => d.domains && setDomains(d.domains)).catch(() => {});
  }, [load]);

  const run = async (fn: () => Promise<any>, msg?: string) => {
    setBusy(true);
    try { const r = await fn(); if (msg) success(msg); load(); return r; }
    catch (e: any) { error(e?.message || tl("Action failed")); }
    finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Behaviour & Skills")}</h1>
        <section className="border rounded p-4 bg-white space-y-3">
          <h2 className="font-semibold">{tl("Record a rating (1–5)")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-sm">{tl("Student")} <StudentPicker value={picked} onPick={(s) => { setPicked(s);
                setForm({ ...form, student_code: s ? s.student_id : "" }); }} /></label>
            <label className="text-sm">{tl("Term")} <input className={inputCls} value={form.term}
                onChange={(e) => setForm({ ...form, term: e.target.value })} /></label>
            <label className="text-sm">{tl("Domain")} <select className={inputCls} value={form.domain}
                onChange={(e) => setForm({ ...form, domain: e.target.value })}>
                {domains.map((d) => <option key={d} value={d}>{tl(String(d ?? ""))}</option>)}
              </select></label>
            <label className="text-sm">{tl("Rating")} <select className={inputCls} value={form.rating}
                onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{tl(String(n ?? ""))}</option>)}
              </select></label>
            <label className="text-sm sm:col-span-2">{tl("Comment")} <input className={inputCls} value={form.comment}
                onChange={(e) => setForm({ ...form, comment: e.target.value })} /></label>
          </div>
          <Button disabled={busy || !form.student_code} className="min-h-[48px]"
            onClick={() => run(() => createBehaviour(form), tl("Rating saved"))}>{tl("Save rating")}</Button>
        </section>

        <section className="border rounded p-4 bg-white space-y-3">
          <h2 className="font-semibold">{tl("Reports")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-sm">{tl("Student")} <StudentPicker value={pickedLookup} onPick={(s) => { setPickedLookup(s);
                setLookup({ ...lookup, student_code: s ? s.student_id : "" }); }} /></label>
            <label className="text-sm">{tl("Class (for class report)")} <input className={inputCls} value={lookup.class_name}
                onChange={(e) => setLookup({ ...lookup, class_name: e.target.value })} /></label>
            <label className="text-sm">{tl("Term (optional)")} <input className={inputCls} value={lookup.term}
                onChange={(e) => setLookup({ ...lookup, term: e.target.value })} /></label>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button disabled={busy || !lookup.student_code} className="min-h-[48px]"
              onClick={async () => setReport(await run(() =>
                getStudentBehaviourReport({ student_code: lookup.student_code, term: lookup.term })))}>
              {tl("Student report")}</Button>
            <Button disabled={busy || !lookup.class_name} className="min-h-[48px]"
              onClick={async () => setReport(await run(() =>
                getClassBehaviourReport({ class_name: lookup.class_name, term: lookup.term })))}>
              {tl("Class report")}</Button>
          </div>
          {report?.domains && (
            <div className="text-sm space-y-1">
              <p><strong>{report.student_name}</strong> ({report.student_code}{tl(") — overall")}{" "}
                {report.overall_average}/5 · {report.overall_label} · {report.record_count}  {tl("records")}</p>
              {report.domains.map((d: any) => (
                <div key={d.domain} className="flex justify-between border-b py-1">
                  <span className="capitalize">{d.domain}</span>
                  <span>{d.average}/5 · {tl(String(d.label ?? ""))} ({d.count})</span></div>))}
            </div>)}
          {report?.students && (
            <div className="text-sm space-y-1">
              <p><strong>{report.class_name}</strong> — {report.record_count}  {tl("records")}</p>
              {report.students.map((s: any) => (
                <div key={s.student_code} className="flex justify-between border-b py-1">
                  <span>{s.student_name} ({s.student_code})</span>
                  <span>{s.overall_average}/5 · {tl(String(s.label ?? ""))}</span></div>))}
            </div>)}
        </section>

        <section className="border rounded p-4 bg-white">
          <h2 className="font-semibold mb-2">{tl("Recent records")}</h2>
          {records.slice(0, 50).map((r) => (
            <div key={r.id} className="flex flex-wrap gap-3 items-center py-1 text-sm border-b">
              <span>{r.assessment_date} · {r.student_name} ({r.student_code || "—"}) ·{" "}
                <span className="capitalize">{r.domain}</span> {r.rating}/5 · {tl(String(r.term ?? ""))}
                {r.comment ? ` · ${r.comment}` : ""}</span>
              <Button disabled={busy}
                onClick={() => run(() => deleteBehaviour(r.id), tl("Deleted"))}>{tl("Delete")}</Button>
            </div>))}
          {records.length === 0 && <p className="text-sm text-gray-500">{tl("No records yet.")}</p>}
        </section>
      </div>
    </AppShell>
  );
}
