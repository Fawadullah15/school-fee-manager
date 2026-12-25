"use client";

/**
 * Parent Portal (/parent) — Phase 4 fees/receipts/notices, Phase 5
 * homework diary + leave applications + full English/Urdu (RTL).
 * Guardian signs in with phone + school-issued PIN (no SMS cost) and
 * sees only their own children. Uses its own token storage, never
 * staff auth.
 */
import React, { useCallback, useEffect, useState } from "react";
import { getApiBaseUrl } from "@/lib/api";
import { useLanguage, TranslationKey } from "@/lib/i18n-context";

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
type Homework = {
  id: number; class_name: string; section: string | null;
  subject: string; title: string | null; description: string;
  homework_date: string; due_date: string | null;
  for_children: string[];
};
type Leave = {
  id: number; student_id: number; student_name: string;
  class_name: string; section: string | null;
  start_date: string; end_date: string; reason: string;
  status: string; admin_note: string | null;
};

const STATUS_KEYS: Record<string, TranslationKey> = {
  Pending: "pending", Approved: "approved",
  Rejected: "rejected", Cancelled: "cancelled",
};

const card: React.CSSProperties = {
  background: "#fff", border: "1px solid var(--color-border)", borderRadius: 12,
  padding: 16, marginBottom: 16,
};
const input: React.CSSProperties = {
  display: "block", width: "100%", minHeight: 44, margin: "6px 0 12px",
  padding: "8px 10px", border: "1px solid var(--color-border-hover)", borderRadius: 8,
  fontSize: 16, boxSizing: "border-box",
};
const button: React.CSSProperties = {
  minHeight: 44, padding: "8px 16px", borderRadius: 8, border: "none",
  background: "var(--color-primary)", color: "#fff", cursor: "pointer", fontWeight: 600,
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
  const { t, language, toggleLanguage } = useLanguage();
  const [token, setToken] = useState<string>("");
  const [schoolName, setSchoolName] = useState<string>("");
  const [parentName, setParentName] = useState<string>("");
  const [form, setForm] = useState({ phone: "", pin: "", school_slug: "" });
  const [children, setChildren] = useState<Child[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [leave, setLeave] = useState<Leave[]>([]);
  const [leaveForm, setLeaveForm] = useState({
    student_id: "", start_date: "", end_date: "", reason: "",
  });
  const [leaveMessage, setLeaveMessage] = useState<string>("");
  const [detail, setDetail] = useState<{ child: Child; fees: Fee[]; payments: Payment[] } | null>(null);
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (tok: string) => {
    const [kids, news, hw, lv] = await Promise.all([
      parentFetch<Child[]>("/parent-portal/children", tok),
      parentFetch<Notice[]>("/parent-portal/my-notices", tok),
      parentFetch<Homework[]>("/parent-portal/my-homework", tok),
      parentFetch<Leave[]>("/parent-portal/leave-applications", tok),
    ]);
    setChildren(kids);
    setNotices(news);
    setHomework(hw);
    setLeave(lv);
    if (kids.length) {
      setLeaveForm((f) => ({ ...f, student_id: f.student_id || String(kids[0].student_id) }));
    }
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
        access_token: string; school_name: string; parent_name: string;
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
      setError(err instanceof Error ? err.message : t("somethingWrong"));
    } finally { setBusy(false); }
  }

  function logout() {
    window.localStorage.removeItem("sfm_parent_token");
    setToken(""); setChildren([]); setNotices([]); setDetail(null);
    setHomework([]); setLeave([]);
  }

  async function openChild(child: Child) {
    setError("");
    try {
      setDetail(await parentFetch(`/parent-portal/children/${child.student_id}`, token));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("somethingWrong"));
    }
  }

  async function submitLeave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setLeaveMessage("");
    try {
      await parentFetch("/parent-portal/leave-applications", token, {
        method: "POST",
        body: JSON.stringify({
          student_id: Number(leaveForm.student_id),
          start_date: leaveForm.start_date,
          end_date: leaveForm.end_date || leaveForm.start_date,
          reason: leaveForm.reason,
        }),
      });
      setLeaveMessage(t("leaveSubmitted"));
      setLeaveForm((f) => ({ ...f, start_date: "", end_date: "", reason: "" }));
      await load(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("somethingWrong"));
    } finally { setBusy(false); }
  }

  async function cancelLeave(application: Leave) {
    setError("");
    try {
      await parentFetch(
        `/parent-portal/leave-applications/${application.id}/cancel`,
        token, { method: "POST" });
      await load(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("somethingWrong"));
    }
  }

  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <h1 style={{ fontSize: 26, marginBottom: 4 }}>{t("parentPortal")}</h1>
        <button
          type="button"
          onClick={toggleLanguage}
          aria-label={language === "ur" ? t("switchToEnglish") : t("switchToUrdu")}
          style={{ ...button, background: "var(--color-primary)", whiteSpace: "nowrap" }}
        >
          {language === "ur" ? "English" : "اردو"}
        </button>
      </div>
      <p style={{ color: "var(--color-text-secondary)", marginTop: 0 }}>
        {token
          ? `${schoolName} — ${t("parentWelcome")}, ${parentName}. ${t("parentIntro")}`
          : t("parentSignInIntro")}
      </p>
      {error && (
        <div role="alert" style={{ ...card, borderColor: "#FCA5A5", background: "#FEF2F2" }}>
          {error}
        </div>
      )}

      {!token ? (
        <form style={card} onSubmit={login}>
          <label>{t("mobileNumber")}
            <input style={input} inputMode="tel" autoComplete="tel" required
              placeholder="03xx xxxxxxx" value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
          <label>{t("pinGivenByOffice")}
            <input style={input} inputMode="numeric" type="password" required
              autoComplete="current-password" value={form.pin}
              onChange={(e) => setForm({ ...form, pin: e.target.value })} />
          </label>
          <label>{t("schoolCodeOptional")}
            <input style={input} value={form.school_slug}
              onChange={(e) => setForm({ ...form, school_slug: e.target.value })} />
          </label>
          <button style={button} type="submit" disabled={busy}>
            {busy ? t("signingIn") : t("signInButton")}
          </button>
          <p style={{ color: "var(--color-text-secondary)", fontSize: 13, marginBottom: 0 }}>
            {t("installAppHint")}
          </p>
        </form>
      ) : (
        <>
          <div style={{ textAlign: "end", marginBottom: 12 }}>
            <button style={{ ...button, background: "var(--color-text-secondary)" }} onClick={logout}>
              {t("signOut")}
            </button>
          </div>

          <h2 style={{ fontSize: 20 }}>{t("myChildren")}</h2>
          {children.length === 0 && (
            <div style={card}>{t("noChildrenLinked")}</div>
          )}
          {children.map((child) => (
            <div key={child.student_id} style={card}>
              <strong>{child.name}</strong> ({child.student_code}) — {child.class_name}
              {child.section ? ` ${child.section}` : ""}
              <div style={{ margin: "8px 0", color: "#334155" }}>
                {t("totalFee")} {rs(child.total_due)} · {t("paid")} {rs(child.total_paid)} ·{" "}
                <strong style={{ color: child.balance > 0 ? "#B91C1C" : "#15803D" }}>
                  {t("balance")} {rs(child.balance)}
                </strong>
              </div>
              <button style={button} onClick={() => openChild(child)}>
                {t("viewFeesReceipts")}
              </button>
            </div>
          ))}

          {detail && (
            <div style={card}>
              <h3 style={{ marginTop: 0 }}>{detail.child.name} — {t("feeHistory")}</h3>
              {detail.fees.length === 0 && <p>{t("noFeeRecords")}</p>}
              {detail.fees.map((fee, i) => (
                <div key={i} style={{ borderBottom: "1px solid var(--color-border)", padding: "8px 0" }}>
                  <strong>{fee.billing_period}</strong> — {fee.status}
                  {fee.due_date ? ` · ${t("due")} ${fee.due_date}` : ""}
                  <div>{t("totalFee")} {rs(fee.total_due)} · {t("paid")} {rs(fee.paid_amount)} · {t("balance")} {rs(fee.balance)}</div>
                </div>
              ))}
              <h3>{t("paymentReceipts")}</h3>
              {detail.payments.length === 0 && <p>{t("noPaymentsYet")}</p>}
              {detail.payments.map((p, i) => (
                <div key={i} style={{ borderBottom: "1px solid var(--color-border)", padding: "8px 0" }}>
                  {p.receipt_number} · {p.payment_date} · {p.payment_method} ·{" "}
                  <strong>{rs(p.amount)}</strong>
                  {p.is_reversed ? ` (${t("reversed")})` : ""}
                </div>
              ))}
            </div>
          )}

          <h2 style={{ fontSize: 20 }}>{t("myHomework")}</h2>
          {homework.length === 0 && <div style={card}>{t("noHomeworkForChildren")}</div>}
          {homework.map((hw) => (
            <div key={hw.id} style={card}>
              <strong>{hw.subject}</strong>
              {hw.title ? ` — ${hw.title}` : ""}
              <div style={{ color: "var(--color-text-secondary)", fontSize: 13, margin: "4px 0" }}>
                {hw.class_name}{hw.section ? ` ${hw.section}` : ""} · {hw.homework_date}
                {hw.due_date ? ` · ${t("dueDate")}: ${hw.due_date}` : ""}
                {hw.for_children.length
                  ? ` · ${t("homeworkFor")}: ${hw.for_children.join(", ")}` : ""}
              </div>
              <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{hw.description}</p>
            </div>
          ))}

          <h2 style={{ fontSize: 20 }}>{t("applyForLeave")}</h2>
          <form style={card} onSubmit={submitLeave}>
            {leaveMessage && (
              <div role="status" style={{ ...card, borderColor: "#86EFAC", background: "#F0FDF4" }}>
                {leaveMessage}
              </div>
            )}
            <label>{t("selectChild")}
              <select style={input} required value={leaveForm.student_id}
                onChange={(e) => setLeaveForm({ ...leaveForm, student_id: e.target.value })}>
                {children.map((child) => (
                  <option key={child.student_id} value={child.student_id}>
                    {child.name} — {child.class_name}{child.section ? ` ${child.section}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>{t("fromDate")}
              <input style={input} type="date" required value={leaveForm.start_date}
                onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })} />
            </label>
            <label>{t("toDate")}
              <input style={input} type="date" value={leaveForm.end_date}
                onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })} />
            </label>
            <label>{t("leaveReason")}
              <textarea style={input} required rows={3} value={leaveForm.reason}
                onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} />
            </label>
            <button style={button} type="submit" disabled={busy || !children.length}>
              {t("submitLeave")}
            </button>
          </form>

          <h2 style={{ fontSize: 20 }}>{t("myLeaveApplications")}</h2>
          {leave.length === 0 && <div style={card}>{t("noLeaveYet")}</div>}
          {leave.map((application) => (
            <div key={application.id} style={card}>
              <strong>{application.student_name}</strong> —{" "}
              {t(STATUS_KEYS[application.status] || "pending")}
              <div style={{ color: "var(--color-text-secondary)", fontSize: 13, margin: "4px 0" }}>
                {application.start_date} {t("to")} {application.end_date}
              </div>
              <p style={{ whiteSpace: "pre-wrap", margin: "4px 0" }}>
                {t("reason")}: {application.reason}
              </p>
              {application.admin_note && (
                <p style={{ margin: "4px 0" }}>
                  {t("schoolNote")}: {application.admin_note}
                </p>
              )}
              {application.status === "Pending" && (
                <button
                  style={{ ...button, background: "var(--color-text-secondary)", marginTop: 8 }}
                  onClick={() => cancelLeave(application)}
                >
                  {t("cancelApplication")}
                </button>
              )}
            </div>
          ))}

          <h2 style={{ fontSize: 20 }}>{t("schoolNotices")}</h2>
          {notices.length === 0 && <div style={card}>{t("noNotices")}</div>}
          {notices.map((notice) => (
            <div key={notice.id} style={card}>
              <strong>{notice.title}</strong>
              <div style={{ color: "var(--color-text-secondary)", fontSize: 13, margin: "4px 0" }}>
                {notice.audience === "class" ? `${t("forClass")} ${notice.class_name}` : t("forAllParents")}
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
