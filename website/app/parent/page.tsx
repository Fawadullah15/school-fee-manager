"use client";

/**
 * Parent shell (/parent) — R3+R5 role separation.
 * Urdu-first (decision: Urdu default, toggle to English), child
 * switcher, office collection only (voucher + pay at office, no
 * online payment), chat with the office only.
 * Tabs: Home · Fees · Attendance · Results · Homework · Leave ·
 * Notices · Chat. Role API (/parent/*) first, graceful fallback to
 * /parent-portal/* (see lib/role-api.ts). Own token storage, never
 * staff auth. ?demo=1 = labelled sample data.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Award, Bell, CalendarCheck2, CalendarOff, Home, Inbox, MessageCircle,
  NotebookPen, Printer, Send, Wallet,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";
import { roleT } from "@/lib/role-i18n";
import {
  Rec, asList, fmtDate, initialTab, isDemoMode, langParam,
  normalizeAttendance, portalFetch, postBody, roleCall, rs,
} from "@/lib/role-api";
import { demoParent } from "@/lib/role-demo";
import {
  RoleComingSoon, RoleEmpty, RoleHero, RoleLogin, RoleShell,
  RoleSkeleton, RoleStat, StatusChip,
} from "@/components/roles/RoleShell";
import { ChangePinScreen } from "@/components/auth/ChangePinScreen";
import { mustChangePin } from "@/lib/pin-change";
import { AttendanceCard, ResultsCard } from "@/components/roles/ResultAttendance";
import { PortalNoticesCard, PortalNotificationsCard } from "@/components/roles/PortalInbox";
import ParentExamResults from "@/components/exams/ParentExamResults";

const TABS = ["home", "fees", "attendance", "results", "homework", "leave", "notices", "notifications", "chat"];
type T = ReturnType<typeof roleT>;

export default function ParentPortalPage() {
  const { language, setLanguage , tl, tlf } = useLanguage();
  const t = roleT(language);
  const [demo] = useState(isDemoMode);
  const [tab, setTab] = useState(() => initialTab(TABS, "home"));
  const [token, setToken] = useState("");
  const [mustPin, setMustPin] = useState(false);
  const [schoolName, setSchoolName] = useState("");
  const [parentName, setParentName] = useState("");
  const [form, setForm] = useState({ phone: "", pin: "", school_slug: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [children, setChildren] = useState<Rec[]>([]);
  const [childId, setChildId] = useState<number | null>(null);
  const [notices, setNotices] = useState<Rec[]>([]);
  const [homework, setHomework] = useState<Rec[]>([]);
  const [leave, setLeave] = useState<Rec[]>([]);
  const [detail, setDetail] = useState<Rec | null>(null);
  const [attendance, setAttendance] = useState<Rec | null>(null);
  const [results, setResults] = useState<Rec[] | null>(null);

  // Urdu-first: parent visits default to Urdu unless the user already
  // chose a language inside a portal shell, or ?lang= says. Transient:
  // the forced default must not overwrite the saved admin language.
  useEffect(() => {
    const param = langParam();
    if (param) {
      setLanguage(param);
      return;
    }
    try {
      if (!window.localStorage.getItem("sfm_parent_lang_set")
          && !window.localStorage.getItem("sfm_language")) {
        setLanguage("ur", false);
      }
    } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const child = children.find((c) => c.student_id === childId) || children[0] || null;

  const loadChildDetail = useCallback(
    async (tok: string, id: number) => {
      if (demo) {
        setDetail(demoParent.detail);
        setAttendance(demoParent.attendance);
        setResults(demoParent.results);
        return;
      }
      try {
        setDetail(
          await roleCall(
            () => portalFetch<Rec>(`/parent/children/${id}`, tok),
            () => portalFetch<Rec>(`/parent-portal/children/${id}`, tok),
          ),
        );
      } catch {
        setDetail(null);
      }
      roleCall(
        () => portalFetch<Rec>(`/parent/children/${id}/attendance`, tok),
        null,
      ).then((d) => setAttendance(normalizeAttendance(d)))
        .catch(() => setAttendance(null));
      roleCall(
        async () => asList(await portalFetch(`/parent/children/${id}/results`, tok)),
        null,
      ).then(setResults).catch(() => setResults(null));
    },
    [demo],
  );

  const load = useCallback(
    async (tok: string) => {
      if (demo) {
        setParentName(demoParent.parentName);
        setSchoolName(demoParent.schoolName);
        setChildren(demoParent.children);
        setChildId(demoParent.children[0].student_id);
        setNotices(demoParent.notices);
        setHomework(demoParent.homework);
        setLeave(demoParent.leave);
        await loadChildDetail(tok, demoParent.children[0].student_id);
        setLoading(false);
        return;
      }
      const [kids, news, hw, lv] = await Promise.all([
        roleCall(
          async () => asList(await portalFetch("/parent/children", tok)),
          async () => asList(await portalFetch("/parent-portal/children", tok)),
        ),
        roleCall(
          async () => asList(await portalFetch("/parent/notices", tok)),
          async () => asList(await portalFetch("/parent-portal/my-notices", tok)),
        ),
        roleCall(
          async () => asList(await portalFetch("/parent/homework", tok)),
          async () => asList(await portalFetch("/parent-portal/my-homework", tok)),
        ),
        roleCall(
          async () => asList(await portalFetch("/parent/leave", tok)),
          async () => asList(await portalFetch("/parent-portal/leave-applications", tok)),
        ),
      ]);
      setChildren(kids);
      setNotices(news);
      setHomework(hw);
      setLeave(lv);
      if (kids.length) {
        setChildId((prev) => prev ?? kids[0].student_id);
        await loadChildDetail(tok, kids[0].student_id);
      }
      setLoading(false);
    },
    [demo, loadChildDetail],
  );

  useEffect(() => {
    if (demo) {
      setToken("demo");
      load("demo").catch(() => setLoading(false));
      return;
    }
    const saved = localStorage.getItem("sfm_parent_token") || "";
    if (saved) {
      setToken(saved);
      portalFetch("/parent/me", saved)
        .then((me: any) => setMustPin(mustChangePin(me)))
        .catch(() => {});
      setSchoolName(localStorage.getItem("sfm_parent_school") || "");
      setParentName(localStorage.getItem("sfm_parent_name") || "");
      load(saved).catch(() => {
        localStorage.removeItem("sfm_parent_token");
    // Logout returns to the clear chooser link.
    window.location.href = "/login";
        setToken("");
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickChild = (id: number) => {
    setChildId(id);
    loadChildDetail(token, id);
  };

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const loginBody = {
        phone: form.phone, pin: form.pin,
        school_slug: form.school_slug || undefined,
      };
      const data = await roleCall(
        () => portalFetch<Rec>("/parent/login", undefined, postBody(loginBody)),
        () => portalFetch<Rec>("/parent-portal/login", undefined, postBody(loginBody)),
      );
      localStorage.setItem("sfm_parent_token", data.access_token);
      setMustPin(mustChangePin(data));
      localStorage.setItem("sfm_parent_school", data.school_name || "");
      localStorage.setItem("sfm_parent_name", data.parent_name || "");
      setToken(data.access_token);
      setSchoolName(data.school_name || "");
      setParentName(data.parent_name || "");
      if (!mustChangePin(data)) {
        setLoading(true);
        await load(data.access_token);
      }
    } catch (err: any) {
      setError(err?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  const logout = () => {
    // Revoke the token on the server first so a copied token stops
    // working at sign-out, then clear the local copy.
    if (token && !demo) {
      portalFetch("/parent/logout", token, { method: "POST" }).catch(() => {});
    }
    localStorage.removeItem("sfm_parent_token");
    setMustPin(false);
    setToken(""); setChildren([]); setNotices([]); setDetail(null);
    setHomework([]); setLeave([]);
  };

  const totalBalance = children.reduce((sum, c) => sum + Number(c.balance || 0), 0);
  const childHomework = child
    ? homework.filter(
        (h) =>
          !h.for_children?.length ||
          h.for_children.includes(child.name) ||
          h.class_name === child.class_name,
      )
    : homework;

  if (token && mustPin && !demo) {
    return (
      <ChangePinScreen
        endpoint="/parent/change-pin"
        token={token}
        onDone={(data) => {
          if (data?.access_token) {
            localStorage.setItem("sfm_parent_token", data.access_token);
            setToken(data.access_token);
          }
          setMustPin(false);
          setLoading(true);
          load(data?.access_token || token).catch(() => setLoading(false));
        }}
        onLogout={logout}
      />
    );
  }

  if (!token) {
    return (
      <RoleLogin
        tone="lavender"
        roleLabel={t("parentPortal")}
        heroTitle={t("teacherHeroTitle")}
        heroSub={t("parentHeroSub")}
        features={[t("parentFeature1"), t("parentFeature2"), t("parentFeature3")]}
        error={error}
        busy={busy}
        onSubmit={login}
      >
        <label className="role-field">
          {t("mobileNumber")}
          <input className="role-input" inputMode="tel" autoComplete="tel" required
            placeholder={tl("03xx xxxxxxx")} value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </label>
        <label className="role-field">
          {t("pin")}
          <input className="role-input" inputMode="numeric" type="password" required
            autoComplete="current-password" value={form.pin}
            onChange={(e) => setForm({ ...form, pin: e.target.value })} />
        </label>
        <label className="role-field">
          {t("schoolCodeOptional")}
          <input className="role-input" value={form.school_slug}
            onChange={(e) => setForm({ ...form, school_slug: e.target.value })} />
        </label>
      </RoleLogin>
    );
  }

  return (
    <RoleShell
      schoolName={schoolName}
      roleLabel={t("parentPortal")}
      userName={parentName}
      demo={demo}
      tabs={[
        { id: "home", label: t("home"), icon: Home },
        { id: "fees", label: t("fees"), icon: Wallet, badge: totalBalance > 0 ? 1 : 0 },
        { id: "attendance", label: t("attendance"), icon: CalendarCheck2 },
        { id: "results", label: t("results"), icon: Award },
        { id: "homework", label: t("homework"), icon: NotebookPen, badge: childHomework.length },
        { id: "leave", label: t("leave"), icon: CalendarOff },
        { id: "notices", label: t("notices"), icon: Bell, badge: notices.filter((n) => !n.is_read).length },
        { id: "notifications", label: t("notifications"), icon: Inbox },
        { id: "chat", label: t("chatOffice"), icon: MessageCircle },
      ]}
      activeTab={tab}
      onTabChange={setTab}
      onSignOut={logout}
    >
      {error && <div className="role-alert role-alert--error" role="alert">{tl(String(error ?? ""))}</div>}
      {loading ? (
        <>
          <RoleSkeleton lines={3} />
          <RoleSkeleton lines={5} />
        </>
      ) : children.length === 0 ? (
        <section className="role-card">
          <RoleEmpty icon={Home} title={t("noChildren")} body={t("noChildrenBody")} />
        </section>
      ) : (
        <>
          {/* Child switcher — always visible, one thumb */}
          <div>
            <p style={{ fontWeight: 700, marginBottom: ".5rem", color: "var(--color-text)" }}>
              {t("myChildren")}
            </p>
            <div className="role-child-switch" role="tablist" aria-label={t("myChildren")}>
              {children.map((c) => (
                <button
                  key={c.student_id} type="button" role="tab"
                  aria-selected={child?.student_id === c.student_id}
                  className={`role-child-btn${child?.student_id === c.student_id ? " active" : ""}`}
                  onClick={() => pickChild(c.student_id)}
                >
                  {c.name}
                  <small>
                    {c.class_name}{c.section ? ` (${c.section})` : ""}
                    {Number(c.balance) > 0 ? ` · ${t("balance")} ${rs(c.balance)}` : ""}
                  </small>
                </button>
              ))}
            </div>
          </div>

          {tab === "home" && child && (
            <>
              <RoleHero
                tone="lavender"
                title={`${t("welcome")}${parentName ? `, ${parentName}` : ""}`}
                subtitle={t("parentHeroSub")}
              />
              <div className="role-grid">
                <RoleStat icon={Wallet} tone={totalBalance > 0 ? "pink" : "green"}
                  value={rs(totalBalance)} label={t("feesDue")} onClick={() => setTab("fees")} />
                <RoleStat icon={CalendarCheck2} tone="green"
                  value={attendance?.percent != null ? `${attendance.percent}%` : "—"}
                  label={`${child.name} · ${t("attendance")}`} onClick={() => setTab("attendance")} />
                <RoleStat icon={NotebookPen} tone="amber" value={childHomework.length}
                  label={t("homework")} onClick={() => setTab("homework")} />
                <RoleStat icon={Bell} tone="blue" value={notices.length}
                  label={t("notices")} onClick={() => setTab("notices")} />
              </div>
              {totalBalance > 0 ? (
                <div className="role-alert role-alert--info">{t("payAtOffice")}</div>
              ) : (
                <div className="role-alert role-alert--ok">{t("allPaid")}</div>
              )}
              <PortalNoticesCard notices={notices.slice(0, 3)} t={t} kind="parent" token={token} demo={demo} markRead={false} />
            </>
          )}

          {tab === "fees" && child && (
            <FeesTab child={child} detail={detail} schoolName={schoolName} t={t} />
          )}
          {tab === "attendance" && <AttendanceCard attendance={attendance} t={t} />}
          {tab === "results" && (
            <>
              {results === null ? (
                <section className="role-card">
                  <h2>{t("childResults")}</h2>
                  <RoleComingSoon icon={Award} />
                </section>
              ) : (
                <ResultsCard results={results} t={t} />
              )}
              <ParentExamResults token={token} demo={demo}
                childId={child?.student_id ?? childId} childName={child?.name} />
            </>
          )}
          {tab === "homework" && (
            <section className="role-card">
              <h2>{t("childHomework")}{child ? ` — ${child.name}` : ""}</h2>
              {childHomework.length === 0 ? (
                <RoleEmpty icon={NotebookPen} title={t("noHomeworkChild")} />
              ) : (
                childHomework.map((h) => (
                  <div className="role-row" key={h.id} style={{ alignItems: "flex-start" }}>
                    <div className="role-row-main">
                      <div className="role-row-title">{h.subject}{h.title ? ` — ${h.title}` : ""}</div>
                      <div className="role-row-sub">
                        {h.class_name}{h.section ? ` (${h.section})` : ""} · {fmtDate(h.homework_date)}
                        {h.due_date ? ` · ${t("dueDate")}: ${fmtDate(h.due_date)}` : ""}
                        {h.for_children?.length ? ` · ${t("homeworkFor")}: ${h.for_children.join(", ")}` : ""}
                      </div>
                      <p style={{ whiteSpace: "pre-wrap" }}>{h.description}</p>
                    </div>
                  </div>
                ))
              )}
            </section>
          )}
          {tab === "leave" && (
            <LeaveTab
              token={token} demo={demo} childrenList={children} child={child}
              leave={leave} reload={() => load(token)} t={t}
            />
          )}
          {tab === "notices" && (
            <PortalNoticesCard notices={notices} t={t} kind="parent" token={token} demo={demo} markRead />
          )}
          {tab === "notifications" && (
            <PortalNotificationsCard t={t} kind="parent" token={token} demo={demo} />
          )}
          {tab === "chat" && <ChatTab token={token} demo={demo} t={t} childId={childId} />}
        </>
      )}
    </RoleShell>
  );
}

function FeesTab({
  child, detail, schoolName, t,
}: {
  child: Rec; detail: Rec | null; schoolName: string; t: T;
}) {
  const { tl, tlf } = useLanguage();
  const fees: Rec[] = detail?.fees || [];
  const payments: Rec[] = detail?.payments || [];
  const balance = Number(detail?.child?.balance ?? child.balance ?? 0);
  const nextFee = fees.find((f) => Number(f.balance) > 0);

  return (
    <>
      <section className="role-card">
        <h2>{t("voucher")} — {child.name}</h2>
        <div className="role-voucher">
          <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
            <div>
              <strong>{schoolName || tl("School Fee Manager")}</strong>
              <div className="role-row-sub">
                {child.name} · {child.class_name}{child.section ? ` (${child.section})` : ""}
                {child.student_code ? ` · ${child.student_code}` : ""}
              </div>
            </div>
            <StatusChip status={balance > 0 ? tl("Unpaid") : tl("Paid")} />
          </div>
          <div className="role-voucher-amount" style={{ margin: ".8rem 0" }}>{rs(balance)}</div>
          <div className="role-kv">
            <span>{t("totalFee")}</span>
            <span>{rs(detail?.child?.total_due ?? child.total_due)}</span>
          </div>
          <div className="role-kv">
            <span>{t("paid")}</span>
            <span>{rs(detail?.child?.total_paid ?? child.total_paid)}</span>
          </div>
          {nextFee && (
            <div className="role-kv">
              <span>{nextFee.billing_period}</span>
              <span>
                {rs(nextFee.balance)}
                {nextFee.due_date ? ` · ${t("dueDate")}: ${fmtDate(nextFee.due_date)}` : ""}
              </span>
            </div>
          )}
          <p style={{ marginTop: ".8rem" }}>{t("voucherNote")}</p>
          <p style={{ fontWeight: 700, color: "var(--color-text)" }}>{t("payAtOffice")}</p>
        </div>
        <button type="button" className="btn btn-primary btn-lg no-print"
          style={{ marginTop: "1rem" }} onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" /> {t("printVoucher")}
        </button>
      </section>

      <section className="role-card">
        <h2>{t("feeHistory")}</h2>
        {fees.length === 0 ? (
          <p>{t("noFeeRecords")}</p>
        ) : (
          fees.map((fee, i) => (
            <div className="role-row" key={i}>
              <div className="role-row-main">
                <div className="role-row-title">{fee.billing_period}</div>
                <div className="role-row-sub">
                  {t("totalFee")} {rs(fee.total_due)} · {t("paid")} {rs(fee.paid_amount)} ·{" "}
                  {t("balance")} {rs(fee.balance)}
                  {fee.due_date ? ` · ${t("dueDate")}: ${fmtDate(fee.due_date)}` : ""}
                </div>
              </div>
              <StatusChip status={fee.status} />
            </div>
          ))
        )}
      </section>

      <section className="role-card">
        <h2>{t("paymentHistory")}</h2>
        {payments.length === 0 ? (
          <p>{t("noPayments")}</p>
        ) : (
          payments.map((p, i) => (
            <div className="role-row" key={i}>
              <div className="role-row-main">
                <div className="role-row-title">{t("receipt")} {p.receipt_number}</div>
                <div className="role-row-sub">
                  {fmtDate(p.payment_date)} · {tl(String(p.payment_method ?? ""))}
                  {p.is_reversed ? ` · (${t("reversed")})` : ""}
                </div>
              </div>
              <strong>{rs(p.amount)}</strong>
            </div>
          ))
        )}
      </section>
    </>
  );
}

function LeaveTab({
  token, demo, childrenList, child, leave, reload, t,
}: {
  token: string; demo: boolean; childrenList: Rec[]; child: Rec | null;
  leave: Rec[]; reload: () => Promise<void>; t: T;
}) {
  const [studentId, setStudentId] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!studentId && child) setStudentId(String(child.student_id));
  }, [child, studentId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(""); setMsg("");
    try {
      if (!demo) {
        const body = {
          student_id: Number(studentId),
          start_date: start,
          end_date: end || start,
          reason,
        };
        await roleCall(
          () => portalFetch("/parent/leave", token, postBody(body)),
          () => portalFetch("/parent-portal/leave-applications", token, postBody(body)),
        );
        await reload();
      }
      setMsg(t("leaveSubmitted"));
      setStart(""); setEnd(""); setReason("");
    } catch (e2: any) {
      setErr(e2?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  const cancel = async (application: Rec) => {
    setErr("");
    try {
      if (!demo) {
        await roleCall(
          () => portalFetch(`/parent/leave/${application.id}/cancel`, token, { method: "POST" }),
          () => portalFetch(`/parent-portal/leave-applications/${application.id}/cancel`, token, { method: "POST" }),
        );
        await reload();
      }
    } catch (e2: any) {
      setErr(e2?.message || t("somethingWrong"));
    }
  };

  return (
    <>
      <section className="role-card">
        <h2>{t("applyLeave")}</h2>
        {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        {msg && <div className="role-alert role-alert--ok" role="status" style={{ marginBottom: "1rem" }}>{msg}</div>}
        <form onSubmit={submit}>
          <div className="role-form-grid">
            <label className="role-field">
              {t("myChildren")}
              <select className="role-input" required value={studentId}
                onChange={(e) => setStudentId(e.target.value)}>
                {childrenList.map((c) => (
                  <option key={c.student_id} value={c.student_id}>
                    {c.name} — {c.class_name}{c.section ? ` (${c.section})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="role-field">
              {t("fromDate")}
              <input className="role-input" type="date" required value={start}
                onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="role-field">
              {t("toDate")}
              <input className="role-input" type="date" value={end}
                onChange={(e) => setEnd(e.target.value)} />
            </label>
            <label className="role-field span-2">
              {t("leaveReason")}
              <textarea className="role-input" required value={reason}
                placeholder={t("leaveReasonPlaceholder")}
                onChange={(e) => setReason(e.target.value)} />
            </label>
          </div>
          <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
            {busy ? t("saving") : t("submitLeave")}
          </button>
        </form>
      </section>
      <section className="role-card">
        <h2>{t("myLeave")}</h2>
        {leave.length === 0 ? (
          <RoleEmpty icon={CalendarOff} title={t("noLeave")} />
        ) : (
          leave.map((a) => (
            <div className="role-row" key={a.id} style={{ alignItems: "flex-start" }}>
              <div className="role-row-main">
                <div className="role-row-title">{a.student_name}</div>
                <div className="role-row-sub">{fmtDate(a.start_date)} → {fmtDate(a.end_date)}</div>
                <p style={{ whiteSpace: "pre-wrap" }}>{t("reason")}: {a.reason}</p>
                {a.admin_note && <p>{t("schoolNote")}: {a.admin_note}</p>}
                {a.status === "Pending" && (
                  <button type="button" className="btn btn-secondary" style={{ marginTop: ".5rem" }}
                    onClick={() => cancel(a)}>
                    {t("cancelApplication")}
                  </button>
                )}
              </div>
              <StatusChip status={a.status} />
            </div>
          ))
        )}
      </section>
    </>
  );
}

function ChatTab({ token, demo, t, childId }: { token: string; demo: boolean; t: T; childId: number | null }) {
  const [messages, setMessages] = useState<Rec[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const loadChat = useCallback(async () => {
    if (demo) {
      setMessages(demoParent.chat);
      return;
    }
    try {
      setMessages(
        await roleCall(async () => {
          const threads = asList(await portalFetch("/parent/chat/threads", token));
          // One conversation per child: show only the selected
          // child's thread (or the general thread when no child is
          // selected), never every child's messages merged together.
          const mine = threads.filter((th) =>
            childId ? Number(th.student_id) === Number(childId)
                    : !th.student_id);
          const perThread = await Promise.all(
            mine.map(async (th) =>
              asList(await portalFetch(`/parent/chat/threads/${th.id}/messages`, token))),
          );
          return perThread.flat()
            .map((m): Rec => ({ ...m, sender: m.sender_type === "parent" ? "parent" : "office" }))
            .sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")) || a.id - b.id);
        }, null),
      );
    } catch {
      setMessages(null);
    }
  }, [demo, token, childId]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true); setErr("");
    const body = text.trim();
    try {
      if (!demo) {
        await roleCall(
          () => portalFetch("/parent/chat/messages", token,
            postBody(childId ? { body, student_id: childId } : { body })),
          null,
        );
        await loadChat();
      } else {
        setMessages([...(messages || []), { id: Date.now(), sender: "parent", body, created_at: new Date().toISOString() }]);
      }
      setText("");
    } catch (e2: any) {
      setErr(e2?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  return (
    <section className="role-card">
      <h2>{t("chatOffice")}</h2>
      <p style={{ marginBottom: "1rem" }}>{t("chatHelp")}</p>
      {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
      {messages === null ? (
        <RoleComingSoon icon={MessageCircle} />
      ) : (
        <>
          <div className="role-chat" aria-live="polite">
            {messages.length === 0 ? (
              <RoleEmpty icon={MessageCircle} title={t("noChat")} body={t("noChatBody")} />
            ) : (
              messages.map((m) => {
                const mine = m.sender === "parent" || m.sender === "me";
                return (
                  <div key={m.id} className={`role-bubble ${mine ? "role-bubble--me" : "role-bubble--them"}`}>
                    <div style={{ fontSize: ".72rem", fontWeight: 800, opacity: .75 }}>
                      {mine ? t("you") : t("office")}
                    </div>
                    <div style={{ whiteSpace: "pre-wrap" }}>{m.body}</div>
                    {m.created_at && <div className="role-bubble-time">{fmtDate(m.created_at)}</div>}
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>
          <form className="role-chat-compose" onSubmit={send}>
            <textarea
              className="role-input" rows={2} value={text}
              placeholder={t("chatPlaceholder")} aria-label={t("chatPlaceholder")}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(e);
                }
              }}
            />
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy || !text.trim()}>
              <Send size={18} aria-hidden="true" /> {t("send")}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
