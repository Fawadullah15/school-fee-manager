"use client";

/**
 * Phase 4: Parent Portal (/parent).
 * Guardian signs in with phone + school-issued PIN (no SMS cost) and
 * sees only their own children: fee status/dues, payment receipts and
 * school/class notices. Uses its own token storage, never staff auth.
 */
import React, { useCallback, useEffect, useState } from "react";
import { getApiBaseUrl } from "@/lib/api";

type Child = {
  student_id: number; student_code: string; name: string;
  class_name: string; section: string | null; status: string;
  total_due: number; total_paid: number; balance: number;
};
type Fee = {
  billing_period: string; due_date: string | null; total_due: number;
  paid_amount: number; balance: number; status: string;
};
type Payment = {
  receipt_number: string; payment_date: string; amount: number;
  payment_method: string; is_reversed: boolean;
};
type Notice = {
  id: number; title: string; body: string; audience: string;
  class_name: string | null; published_at: string | null;
};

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
const rs = (n: number) => `Rs ${n.toLocaleString("en-PK")}`;

async function parentFetch<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.detail === "string" ? data.detail
        : "Something went wrong. Please try again or contact the school office."
    );
  }
  return data as T;
}

export default function ParentPortalPage() {
  const [token, setToken] = useState<string>("");
  const [schoolName, setSchoolName] = useState<string>("");
  const [parentName, setParentName] = useState<string>("");
  const [form, setForm] = useState({ phone: "", pin: "", school_slug: "" });
  const [children, setChildren] = useState<Child[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [detail, setDetail] = useState<{ child: Child; fees: Fee[]; payments: Payment[] } | null>(null);
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (tok: string) => {
    const [kids, news] = await Promise.all([
      parentFetch<Child[]>("/parent-portal/children", tok),
      parentFetch<Notice[]>("/parent-portal/my-notices", tok),
    ]);
    setChildren(kids);
    setNotices(news);
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("sfm_parent_token");
    if (saved) {
      setToken(saved);
      setSchoolName(window.localStorage.getItem("sfm_parent_school") || "");
      setParentName(window.localStorage.getItem("sfm_parent_name") || "");
      load(saved).catch(() => {
        window.localStorage.removeItem("sfm_parent_token");
        setToken("");
      });
    }
  }, [load]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const data = await parentFetch<{
        access_token: string; parent_name: string; school_name: string;
      }>("/parent-portal/login", undefined, {
        method: "POST",
        body: JSON.stringify({
          phone: form.phone, pin: form.pin,
          school_slug: form.school_slug || undefined,
        }),
      });
      window.localStorage.setItem("sfm_parent_token", data.access_token);
      window.localStorage.setItem("sfm_parent_school", data.school_name);
      window.localStorage.setItem("sfm_parent_name", data.parent_name);
      setToken(data.access_token);
      setSchoolName(data.school_name);
      setParentName(data.parent_name);
      await load(data.access_token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally { setBusy(false); }
  }

  function logout() {
    window.localStorage.removeItem("sfm_parent_token");
    setToken(""); setChildren([]); setNotices([]); setDetail(null);
  }

  async function openChild(child: Child) {
    setError("");
    try {
      setDetail(await parentFetch(`/parent-portal/children/${child.student_id}`, token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load details.");
    }
  }

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 16 }}>
      <h1 style={{ fontSize: 26, marginBottom: 4 }}>Parent Portal</h1>
      <p style={{ color: "#475569", marginTop: 0 }}>
        {token
          ? `${schoolName} — welcome, ${parentName}. Your children's fees, receipts and school notices.`
          : "Sign in with your mobile number and the PIN given by the school office."}
      </p>
      {error && (
        <div role="alert" style={{ ...card, borderColor: "#FCA5A5", background: "#FEF2F2" }}>
          {error}
        </div>
      )}

      {!token ? (
        <form style={card} onSubmit={login}>
          <label>Mobile number
            <input style={input} inputMode="tel" autoComplete="tel" required
              placeholder="03xx xxxxxxx" value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
          <label>PIN (given by school office)
            <input style={input} inputMode="numeric" type="password" required
              autoComplete="current-password" value={form.pin}
              onChange={(e) => setForm({ ...form, pin: e.target.value })} />
          </label>
          <label>School code (only if the office gave you one)
            <input style={input} value={form.school_slug}
              onChange={(e) => setForm({ ...form, school_slug: e.target.value })} />
          </label>
          <button style={button} type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign In"}
          </button>
        </form>
      ) : (
        <>
          <div style={{ textAlign: "right", marginBottom: 12 }}>
            <button style={{ ...button, background: "#64748B" }} onClick={logout}>
              Sign Out
            </button>
          </div>

          <h2 style={{ fontSize: 20 }}>My Children</h2>
          {children.length === 0 && (
            <div style={card}>No children are linked to your account yet.
              Please ask the school office to link your children.</div>
          )}
          {children.map((child) => (
            <div key={child.student_id} style={card}>
              <strong>{child.name}</strong> ({child.student_code}) — {child.class_name}
              {child.section ? ` ${child.section}` : ""}
              <div style={{ margin: "8px 0", color: "#334155" }}>
                Total fee {rs(child.total_due)} · Paid {rs(child.total_paid)} ·{" "}
                <strong style={{ color: child.balance > 0 ? "#B91C1C" : "#15803D" }}>
                  Balance {rs(child.balance)}
                </strong>
              </div>
              <button style={button} onClick={() => openChild(child)}>
                View Fees &amp; Receipts
              </button>
            </div>
          ))}

          {detail && (
            <div style={card}>
              <h3 style={{ marginTop: 0 }}>{detail.child.name} — Fee History</h3>
              {detail.fees.length === 0 && <p>No fee records yet.</p>}
              {detail.fees.map((fee, i) => (
                <div key={i} style={{ borderBottom: "1px solid #E2E8F0", padding: "8px 0" }}>
                  <strong>{fee.billing_period}</strong> — {fee.status}
                  {fee.due_date ? ` · Due ${fee.due_date}` : ""}
                  <div>Total {rs(fee.total_due)} · Paid {rs(fee.paid_amount)} · Balance {rs(fee.balance)}</div>
                </div>
              ))}
              <h3>Payment Receipts</h3>
              {detail.payments.length === 0 && <p>No payments recorded yet.</p>}
              {detail.payments.map((p, i) => (
                <div key={i} style={{ borderBottom: "1px solid #E2E8F0", padding: "8px 0" }}>
                  {p.receipt_number} · {p.payment_date} · {p.payment_method} ·{" "}
                  <strong>{rs(p.amount)}</strong>
                  {p.is_reversed ? " (reversed)" : ""}
                </div>
              ))}
            </div>
          )}

          <h2 style={{ fontSize: 20 }}>School Notices</h2>
          {notices.length === 0 && <div style={card}>No notices right now.</div>}
          {notices.map((notice) => (
            <div key={notice.id} style={card}>
              <strong>{notice.title}</strong>
              <div style={{ color: "#64748B", fontSize: 13, margin: "4px 0" }}>
                {notice.audience === "class" ? `For ${notice.class_name}` : "For all parents"}
                {notice.published_at
                  ? ` · ${new Date(notice.published_at).toLocaleDateString("en-PK")}` : ""}
              </div>
              <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{notice.body}</p>
            </div>
          ))}
        </>
      )}
    </main>
  );
}
