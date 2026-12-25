"use client";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { fetchFromApi, getApiBaseUrl, getAuthToken } from "@/lib/api";

type Entry = { id: number; class_name: string; section: string; day_of_week: string; period_number: number; subject: string; teacher_name?: string; room?: string };
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const input = { padding: "10px 12px", border: "1px solid var(--color-border, #ccc)", borderRadius: 8, minHeight: 44 } as React.CSSProperties;
const btn = { padding: "10px 16px", borderRadius: 8, minHeight: 44, cursor: "pointer" } as React.CSSProperties;

export default function TimetablePage() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ class_name: "Class 1", section: "A", day_of_week: "Monday", period_number: 1, subject: "", teacher_name: "", room: "" });

  const load = useCallback(async () => {
    try { setEntries(await fetchFromApi<Entry[]>(`/timetable?class_name=${encodeURIComponent(form.class_name)}&section=${form.section}`)); }
    catch { setMsg("Could not load timetable."); }
  }, [form.class_name, form.section]);
  useEffect(() => { load(); }, [load]);

  const add = async () => {
    try {
      await fetchFromApi("/timetable", { method: "POST", body: JSON.stringify(form) });
      setMsg("Lesson added."); load();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong."); }
  };
  const remove = async (id: number) => {
    await fetchFromApi(`/timetable/${id}`, { method: "DELETE" }); load();
  };
  const print = async () => {
    const res = await fetch(`${getApiBaseUrl()}/timetable/print?class_name=${encodeURIComponent(form.class_name)}&section=${form.section}`, {
      headers: { Authorization: `Bearer ${getAuthToken() || ""}` },
    });
    const w = window.open("", "_blank");
    if (w) { w.document.write(await res.text()); w.document.close(); }
  };

  const periods = Array.from(new Set(entries.map((e) => e.period_number))).sort((a, b) => a - b);
  const slot = (day: string, period: number) => entries.find((e) => e.day_of_week === day && e.period_number === period);

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold">Timetable</h1>
      <p>Class timetable grid. The system stops double-booking a class or a teacher in the same period.</p>
      {msg && <p role="status">{msg}</p>}
      <section className="border rounded bg-white p-4 space-y-3"><h2>Add lesson</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input style={input} aria-label="Class" value={form.class_name} onChange={(e) => setForm({ ...form, class_name: e.target.value })} />
        <input style={input} aria-label="Section" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} />
        <select style={input} aria-label="Day" value={form.day_of_week} onChange={(e) => setForm({ ...form, day_of_week: e.target.value })}>
          {DAYS.map((d) => <option key={d}>{d}</option>)}
        </select>
        <input style={input} type="number" aria-label="Period" min={1} max={12} value={form.period_number} onChange={(e) => setForm({ ...form, period_number: Number(e.target.value) })} />
        <input style={input} placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        <input style={input} placeholder="Teacher" value={form.teacher_name} onChange={(e) => setForm({ ...form, teacher_name: e.target.value })} />
        <input style={input} placeholder="Room" value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} />
        <button style={btn} onClick={add}>Add Lesson</button>
        <button style={btn} onClick={print}>Print Timetable</button>
      </div>
      </section>
      <section className="overflow-x-auto border rounded bg-white">
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead><tr><th style={{ border: "1px solid #ccc", padding: 8 }}>Period</th>
            {DAYS.map((d) => <th key={d} style={{ border: "1px solid #ccc", padding: 8 }}>{d}</th>)}</tr></thead>
          <tbody>
            {(periods.length ? periods : [1, 2, 3, 4, 5, 6, 7, 8]).map((period) => (
              <tr key={period}><td style={{ border: "1px solid #ccc", padding: 8, textAlign: "center" }}><b>{period}</b></td>
                {DAYS.map((day) => { const e = slot(day, period); return (
                  <td key={day} style={{ border: "1px solid #ccc", padding: 8, textAlign: "center" }}>
                    {e ? <>{e.subject}<br /><small>{e.teacher_name}</small><br />
                      <button onClick={() => remove(e.id)} aria-label={`Remove ${e.subject}`}>Remove</button></> : ""}
                  </td>); })}
              </tr>
            ))}
          </tbody>
        </table>
      </div></section>
      </div>
    </AppShell>
  );
}
