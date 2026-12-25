"use client";

/** Teacher Portal (/teacher) — Phase 7A. Username + school-issued PIN.
 * Sees only own classes (assigned or on the timetable), own timetable
 * and homework, and marks attendance for own classes only. Own token
 * storage, never staff auth. */
import React, { useCallback, useEffect, useState } from "react";
import { portalFetch, teacherLogin } from "@/lib/phase7a-api";

const card: React.CSSProperties = {
  background: "#fff", border: "1px solid #E2E8F0", borderRadius: 12,
  padding: 16, marginBottom: 16,
};
const input: React.CSSProperties = {
  display: "block", width: "100%", minHeight: 44, margin: "6px 0 12px",
  padding: "8px 10px", border: "1px solid #CBD5E1", borderRadius: 8,
  fontSize: 16, boxSizing: "border-box",
};
const button: React.CSSProperties = {
  minHeight: 44, padding: "8px 16px", borderRadius: 8, border: "none",
  background: "#2563EB", color: "#fff", cursor: "pointer", fontWeight: 600,
};
const ghost: React.CSSProperties = {
  ...button, background: "#F1F5F9", color: "#0F172A",
};
const today = () => new Date().toISOString().slice(0, 10);

export default function TeacherPortalPage() {
  const [token, setToken] = useState("");
  const [name, setName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [form, setForm] = useState({ username: "", pin: "", school_slug: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [classes, setClasses] = useState<any[]>([]);
  const [timetable, setTimetable] = useState<any[]>([]);
  const [homework, setHomework] = useState<any[]>([]);
  const [hw, setHw] = useState({ class_name: "", section: "", subject: "",
    description: "", due_date: "" });
  const [att, setAtt] = useState({ class_name: "", section: "", date: today() });
  const [roster, setRoster] = useState<any[]>([]);
  const [marks, setMarks] = useState<Record<number, string>>({});

  const load = useCallback(async (tok: string) => {
    const [c, t, h] = await Promise.all([
      portalFetch<any[]>("/phase7a/teacher/classes", tok),
      portalFetch<any[]>("/phase7a/teacher/timetable", tok),
      portalFetch<any[]>("/phase7a/teacher/homework", tok),
    ]);
    setClasses(c); setTimetable(t); setHomework(h);
    if (c.length) {
      setHw((f) => ({ ...f, class_name: f.class_name || c[0].class_name,
        section: f.section || c[0].section || "" }));
      setAtt((f) => ({ ...f, class_name: f.class_name || c[0].class_name,
        section: f.section || c[0].section || "" }));
    }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("sfm_teacher_token") || "";
    if (saved) {
      setToken(saved);
      load(saved).catch(() => {
        localStorage.removeItem("sfm_teacher_token"); setToken("");
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await teacherLogin(form.username.trim(), form.pin,
        form.school_slug.trim() || undefined);
      localStorage.setItem("sfm_teacher_token", r.access_token);
      setToken(r.access_token); setName(r.name); setSchoolName(r.school_name);
      await load(r.access_token);
    } catch (err: any) { setError(err?.message || "Sign-in failed."); }
    setBusy(false);
  };

  const logout = () => {
    localStorage.removeItem("sfm_teacher_token");
    setToken(""); setClasses([]); setTimetable([]); setHomework([]); setRoster([]);
  };

  const addHomework = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      await portalFetch("/phase7a/teacher/homework", token, {
        method: "POST",
        body: JSON.stringify({ class_name: hw.class_name,
          section: hw.section.trim() || null, subject: hw.subject.trim(),
          description: hw.description.trim(), homework_date: today(),
          due_date: hw.due_date || null }),
      });
      setHw((f) => ({ ...f, subject: "", description: "", due_date: "" }));
      await load(token);
    } catch (err: any) { setError(err?.message || "Could not save homework."); }
    setBusy(false);
  };

  const loadRoster = async () => {
    setBusy(true); setError("");
    try {
      const q = new URLSearchParams({ class_name: att.class_name, date: att.date });
      if (att.section.trim()) q.set("section", att.section.trim());
      const r = await portalFetch<any>(`/phase7a/teacher/attendance?${q}`, token);
      setRoster(r.students);
      const m: Record<number, string> = {};
      r.students.forEach((s: any) => { m[s.student_id] = s.status || "Present"; });
      setMarks(m);
    } catch (err: any) { setError(err?.message || "Could not load the class."); }
    setBusy(false);
  };

  const saveAttendance = async () => {
    setBusy(true); setError("");
    try {
      await portalFetch("/phase7a/teacher/attendance", token, {
        method: "POST",
        body: JSON.stringify({ class_name: att.class_name,
          section: att.section.trim() || null, date: att.date,
          marks: roster.map((s) => ({ student_id: s.student_id,
            status: marks[s.student_id] || "Present" })) }),
      });
      await loadRoster();
    } catch (err: any) { setError(err?.message || "Could not save attendance."); }
    setBusy(false);
  };

  if (!token) {
    return (
      <main style={{ maxWidth: 440, margin: "40px auto", padding: 16 }}>
        <div style={card}>
          <h1 style={{ fontSize: 24, marginTop: 0 }}>Teacher Portal</h1>
          <p>Sign in with the username and PIN your school office gave you. No login yet? The school admin issues it from <strong>Roles &amp; Access → Generate login credentials → Teacher</strong> in the admin panel — ask the office to generate and give you the slip.</p>
          {error && <p role="alert" style={{ color: "#B91C1C" }}>{error}</p>}
          <form onSubmit={login}>
            <label>Username<input style={input} value={form.username} required
              autoComplete="username"
              onChange={(e) => setForm({ ...form, username: e.target.value })} /></label>
            <label>PIN<input style={input} type="password" inputMode="numeric"
              value={form.pin} required autoComplete="current-password"
              onChange={(e) => setForm({ ...form, pin: e.target.value })} /></label>
            <label>School code (only if asked)<input style={input}
              value={form.school_slug}
              onChange={(e) => setForm({ ...form, school_slug: e.target.value })} /></label>
            <button style={{ ...button, width: "100%" }} disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}</button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main style={{ maxWidth: 880, margin: "24px auto", padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between",
        alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <h1 style={{ fontSize: 24 }}>{schoolName || "Teacher Portal"}{name ? ` — ${name}` : ""}</h1>
        <button style={ghost} onClick={logout}>Sign out</button>
      </div>
      {error && <p role="alert" style={{ color: "#B91C1C" }}>{error}</p>}

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>My classes</h2>
        {classes.length === 0
          ? <p>No classes are assigned to you yet. Ask the school office.</p>
          : classes.map((c) => (
            <p key={`${c.class_name}-${c.section || ""}`}>
              <strong>{c.class_name}{c.section ? ` (${c.section})` : ""}</strong>
              {c.is_class_teacher ? " · Class teacher" : ""} · {c.student_count} students
              {c.subjects?.length ? ` · ${c.subjects.join(", ")}` : ""}
            </p>))}
      </section>

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>My timetable</h2>
        {timetable.length === 0 ? <p>No timetable periods found for you.</p>
          : timetable.map((t) => (
            <p key={t.id}>{t.day_of_week} · Period {t.period_number}
              {t.start_time ? ` (${t.start_time}–${t.end_time || ""})` : ""} ·{" "}
              {t.subject} · {t.class_name}{t.section ? ` (${t.section})` : ""}
              {t.room ? ` · Room ${t.room}` : ""}</p>))}
      </section>

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>Mark attendance</h2>
        <label>Class<input style={input} value={att.class_name}
          onChange={(e) => setAtt({ ...att, class_name: e.target.value })} /></label>
        <label>Section<input style={input} value={att.section}
          onChange={(e) => setAtt({ ...att, section: e.target.value })} /></label>
        <label>Date<input style={input} type="date" value={att.date}
          onChange={(e) => setAtt({ ...att, date: e.target.value })} /></label>
        <button style={button} disabled={busy} onClick={loadRoster}>Load class</button>
        {roster.map((s) => (
          <div key={s.student_id} style={{ display: "flex", gap: 8,
            alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
            <span style={{ flex: 1, minWidth: 160 }}>{s.name} ({s.student_code})</span>
            {["Present", "Absent", "Leave"].map((st) => (
              <button key={st} type="button" onClick={() =>
                setMarks({ ...marks, [s.student_id]: st })}
                style={marks[s.student_id] === st ? button : ghost}>{st}</button>
            ))}
          </div>
        ))}
        {roster.length > 0 && (
          <button style={{ ...button, marginTop: 16 }} disabled={busy}
            onClick={saveAttendance}>Save attendance</button>)}
      </section>

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>Homework</h2>
        {homework.map((h) => (
          <p key={h.id}><strong>{h.subject}</strong> · {h.class_name}
            {h.section ? ` (${h.section})` : ""} · {h.homework_date}
            {h.due_date ? ` · due ${h.due_date}` : ""}<br />{h.description}</p>
        ))}
        <form onSubmit={addHomework}>
          <label>Class<input style={input} value={hw.class_name} required
            onChange={(e) => setHw({ ...hw, class_name: e.target.value })} /></label>
          <label>Section<input style={input} value={hw.section}
            onChange={(e) => setHw({ ...hw, section: e.target.value })} /></label>
          <label>Subject<input style={input} value={hw.subject} required
            onChange={(e) => setHw({ ...hw, subject: e.target.value })} /></label>
          <label>Homework<textarea style={{ ...input, minHeight: 72 }}
            value={hw.description} required
            onChange={(e) => setHw({ ...hw, description: e.target.value })} /></label>
          <label>Due date<input style={input} type="date" value={hw.due_date}
            onChange={(e) => setHw({ ...hw, due_date: e.target.value })} /></label>
          <button style={button} disabled={busy}>Add homework</button>
        </form>
      </section>
    </main>
  );
}
