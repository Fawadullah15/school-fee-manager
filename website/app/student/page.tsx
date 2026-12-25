"use client";

/** Student Portal (/student) — Phase 7A. Username + school-issued PIN.
 * Sees only own fees, results, class homework, notices and study
 * material. Own token storage, never staff auth. */
import React, { useCallback, useEffect, useState } from "react";
import { portalFetch, studentLogin } from "@/lib/phase7a-api";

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
const rs = (n: number) => `Rs ${(n || 0).toLocaleString("en-PK")}`;

export default function StudentPortalPage() {
  const [token, setToken] = useState("");
  const [form, setForm] = useState({ username: "", pin: "", school_slug: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState<any>(null);
  const [fees, setFees] = useState<any>(null);
  const [results, setResults] = useState<any[]>([]);
  const [homework, setHomework] = useState<any[]>([]);
  const [notices, setNotices] = useState<any[]>([]);
  const [material, setMaterial] = useState<any[]>([]);

  const load = useCallback(async (tok: string) => {
    const [m, f, r, h, n, s] = await Promise.all([
      portalFetch<any>("/phase7a/student/me", tok),
      portalFetch<any>("/phase7a/student/fees", tok),
      portalFetch<any[]>("/phase7a/student/results", tok),
      portalFetch<any[]>("/phase7a/student/homework", tok),
      portalFetch<any[]>("/phase7a/student/notices", tok),
      portalFetch<any[]>("/phase7a/student/study-material", tok),
    ]);
    setMe(m); setFees(f); setResults(r); setHomework(h); setNotices(n); setMaterial(s);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("sfm_student_token") || "";
    if (saved) {
      setToken(saved);
      load(saved).catch(() => {
        localStorage.removeItem("sfm_student_token"); setToken("");
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const r = await studentLogin(form.username.trim(), form.pin,
        form.school_slug.trim() || undefined);
      localStorage.setItem("sfm_student_token", r.access_token);
      setToken(r.access_token);
      await load(r.access_token);
    } catch (err: any) { setError(err?.message || "Sign-in failed."); }
    setBusy(false);
  };

  const logout = () => {
    localStorage.removeItem("sfm_student_token");
    setToken(""); setMe(null); setFees(null);
  };

  if (!token) {
    return (
      <main style={{ maxWidth: 440, margin: "40px auto", padding: 16 }}>
        <div style={card}>
          <h1 style={{ fontSize: 24, marginTop: 0 }}>Student Portal</h1>
          <p>Sign in with the username and PIN your school office gave you. No login yet? The school admin issues it from <strong>Roles &amp; Access → Generate login credentials → Student</strong> in the admin panel — ask the office to generate and give you the slip.</p>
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
        <h1 style={{ fontSize: 24 }}>
          {me ? `${me.name} — ${me.class_name}${me.section ? ` (${me.section})` : ""}` : "Student Portal"}
        </h1>
        <button style={{ ...button, background: "#F1F5F9", color: "#0F172A" }}
          onClick={logout}>Sign out</button>
      </div>
      {error && <p role="alert" style={{ color: "#B91C1C" }}>{error}</p>}

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>Fees</h2>
        {fees && <p><strong>Balance: {rs(fees.balance)}</strong></p>}
        {(fees?.fees || []).map((f: any, i: number) => (
          <p key={i}>{f.billing_period} · {f.status} · due {rs(f.total_due)} ·
            paid {rs(f.paid_amount)} · balance {rs(f.balance)}
            {f.due_date ? ` · by ${f.due_date}` : ""}</p>
        ))}
        {(fees?.payments || []).map((p: any, i: number) => (
          <p key={`p${i}`}>Receipt {p.receipt_number} · {p.payment_date} ·{" "}
            {rs(p.amount)} · {p.payment_method}{p.is_reversed ? " (reversed)" : ""}</p>
        ))}
      </section>

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>Results</h2>
        {results.length === 0 ? <p>No results yet.</p> : results.map((t) => (
          <div key={t.term_id}>
            <h3>{t.term_name}{t.academic_year ? ` (${t.academic_year})` : ""}</h3>
            {t.subjects.map((s: any, i: number) => (
              <p key={i}>{s.subject}: {s.is_absent ? "Absent"
                : `${s.marks_obtained ?? "—"} / ${s.total_marks}`}
                {s.remarks ? ` · ${s.remarks}` : ""}</p>
            ))}
          </div>
        ))}
      </section>

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>Homework</h2>
        {homework.length === 0 ? <p>No homework posted.</p> : homework.map((h) => (
          <p key={h.id}><strong>{h.subject}</strong> · {h.homework_date}
            {h.due_date ? ` · due ${h.due_date}` : ""}<br />{h.description}</p>
        ))}
      </section>

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>Notices</h2>
        {notices.length === 0 ? <p>No notices.</p> : notices.map((n) => (
          <p key={n.id}><strong>{n.title}</strong><br />{n.body}</p>
        ))}
      </section>

      <section style={card}>
        <h2 style={{ marginTop: 0 }}>Study material</h2>
        {material.length === 0 ? <p>No study material yet.</p> : material.map((m) => (
          <p key={m.id}><strong>{m.subject}</strong>
            {m.chapter ? ` · ${m.chapter}` : ""} · {m.title}
            {m.description ? <><br />{m.description}</> : null}
            {m.file_url ? <><br /><a href={m.file_url} target="_blank"
              rel="noreferrer">Open material</a></> : null}</p>
        ))}
      </section>
    </main>
  );
}
