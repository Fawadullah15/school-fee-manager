"use client";

/**
 * Student shell (/student) — R3+R5 role separation.
 * Tabs: Today · Homework · Results · Attendance · Material · Exams ·
 * Library · Notices. Role API (/student/*) first, graceful fallback to
 * /phase7a/student/*, /homework-submissions/student and the existing
 * online-exam-by-code flow (see lib/role-api.ts). Own token storage,
 * never staff auth. ?demo=1 = labelled sample data.
 */
import React, { useCallback, useEffect, useState } from "react";
import {
  Award, Bell, BookMarked, CalendarCheck2, FileText, Home,
  Library, NotebookPen, Wallet,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";
import { roleT } from "@/lib/role-i18n";
import {
  Rec, asList, fmtDate, initialTab, isDemoMode, langParam,
  normalizeAttendance, normalizeSubmission, portalFetch, postBody,
  roleCall, rs,
} from "@/lib/role-api";
import { studentLogin } from "@/lib/phase7a-api";
import { demoStudent } from "@/lib/role-demo";
import { AttendanceCard, ResultsCard } from "@/components/roles/ResultAttendance";
import {
  RoleComingSoon, RoleEmpty, RoleHero, RoleLogin, RoleShell,
  RoleSkeleton, RoleStat, StatusChip,
} from "@/components/roles/RoleShell";

const TABS = ["today", "homework", "results", "attendance", "material", "exams", "library", "notices"];
type T = ReturnType<typeof roleT>;

export default function StudentPortalPage() {
  const { language, setLanguage } = useLanguage();
  const t = roleT(language);
  const [demo] = useState(isDemoMode);
  const [tab, setTab] = useState(() => initialTab(TABS, "today"));
  const [token, setToken] = useState("");
  const [form, setForm] = useState({ username: "", pin: "", school_slug: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<Rec | null>(null);
  const [schoolName, setSchoolName] = useState("");
  const [fees, setFees] = useState<Rec | null>(null);
  const [results, setResults] = useState<Rec[]>([]);
  const [homework, setHomework] = useState<Rec[]>([]);
  const [notices, setNotices] = useState<Rec[]>([]);
  const [material, setMaterial] = useState<Rec[]>([]);
  const [attendance, setAttendance] = useState<Rec | null>(null);
  const [exams, setExams] = useState<Rec[] | null>(null);
  const [library, setLibrary] = useState<Rec[] | null>(null);

  useEffect(() => {
    const lang = langParam();
    if (lang) setLanguage(lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(
    async (tok: string) => {
      if (demo) {
        setMe(demoStudent.me);
        setSchoolName(demoStudent.schoolName);
        setFees(demoStudent.fees);
        setResults(demoStudent.results);
        setHomework(demoStudent.homework);
        setNotices(demoStudent.notices);
        setMaterial(demoStudent.material);
        setAttendance(demoStudent.attendance);
        setExams(demoStudent.exams);
        setLibrary(demoStudent.library);
        setLoading(false);
        return;
      }
      const [m, f, r, h, n, s] = await Promise.all([
        roleCall(
          () => portalFetch<Rec>("/student/me", tok),
          () => portalFetch<Rec>("/phase7a/student/me", tok),
        ),
        roleCall(
          () => portalFetch<Rec>("/student/fees", tok),
          () => portalFetch<Rec>("/phase7a/student/fees", tok),
        ),
        roleCall(
          async () => asList(await portalFetch("/student/results", tok)),
          async () => asList(await portalFetch("/phase7a/student/results", tok)),
        ),
        roleCall(
          async () => asList(await portalFetch("/student/homework", tok)),
          async () => asList(await portalFetch("/phase7a/student/homework", tok)),
        ),
        roleCall(
          async () => asList(await portalFetch("/student/notices", tok)),
          async () => asList(await portalFetch("/phase7a/student/notices", tok)),
        ),
        roleCall(
          async () => asList(await portalFetch("/student/study-material", tok)),
          async () => asList(await portalFetch("/phase7a/student/study-material", tok)),
        ),
      ]);
      setMe(m); setFees(f); setResults(r); setNotices(n); setMaterial(s);
      setHomework(h.map((hw) => ({
        ...hw,
        submission: hw.submission ?? (hw.submission_status && hw.submission_status !== "not_submitted"
          ? normalizeSubmission({
              status: hw.submission_status, marks_obtained: hw.marks_obtained,
              total_marks: hw.total_marks, remarks: hw.remarks,
            })
          : null),
      })));
      // Merge my submission states into homework where the API gives them.
      try {
        const mine = await roleCall(
          async () => asList(await portalFetch("/student/homework/submissions", tok)),
          async () => asList(await portalFetch("/homework-submissions/student/mine", tok)),
        );
        if (mine.length) {
          const byHw = new Map(
            mine.map((x) => [x.homework_entry_id ?? x.homework_id, normalizeSubmission(x)]),
          );
          setHomework((prev) =>
            prev.map((hw) => ({ ...hw, submission: hw.submission || byHw.get(hw.id) || null })),
          );
        }
      } catch { /* homework still shows without submission state */ }
      // New-only sections: absence shows a calm empty state, never blocks.
      roleCall(() => portalFetch<Rec>("/student/attendance", tok), null)
        .then((d) => setAttendance(normalizeAttendance(d)))
        .catch(() => setAttendance(null));
      // No student exam-list endpoint in the backend yet: this 404s to
      // the calm empty state; online exams run by code (ExamsTab).
      roleCall(async () => asList(await portalFetch("/student/exams", tok)), null)
        .then(setExams).catch(() => setExams(null));
      roleCall(async () => {
        const svc = await portalFetch<Rec>("/student/services", tok);
        return asList(svc?.library).map((b, i) => ({
          ...b, id: b.id ?? `${b.book}-${b.due_date}-${i}`, title: b.title ?? b.book,
        }));
      }, null).then(setLibrary).catch(() => setLibrary(null));
      setLoading(false);
    },
    [demo],
  );

  useEffect(() => {
    if (demo) {
      setToken("demo");
      load("demo").catch(() => setLoading(false));
      return;
    }
    const saved = localStorage.getItem("sfm_student_token") || "";
    if (saved) {
      setToken(saved);
      setSchoolName(localStorage.getItem("sfm_student_school") || "");
      load(saved).catch(() => {
        localStorage.removeItem("sfm_student_token");
        setToken("");
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const loginBody = {
        username: form.username.trim(), pin: form.pin,
        school_slug: form.school_slug.trim() || undefined,
      };
      const r = await roleCall(
        () => portalFetch<Rec>("/student/login", undefined, postBody(loginBody)),
        () => studentLogin(loginBody.username, loginBody.pin, loginBody.school_slug),
      );
      localStorage.setItem("sfm_student_token", r.access_token);
      localStorage.setItem("sfm_student_school", r.school_name || "");
      setToken(r.access_token);
      setSchoolName(r.school_name || "");
      setLoading(true);
      await load(r.access_token);
    } catch (err: any) {
      setError(err?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  const logout = () => {
    localStorage.removeItem("sfm_student_token");
    setToken(""); setMe(null); setFees(null);
  };

  const homeworkToDo = homework.filter((h) => !h.submission).length;
  const latest = results[0];
  const latestPct = (() => {
    if (!latest?.subjects?.length) return "—";
    let got = 0, total = 0;
    latest.subjects.forEach((s: Rec) => {
      if (!s.is_absent && s.marks_obtained != null) {
        got += Number(s.marks_obtained);
        total += Number(s.total_marks || 0);
      }
    });
    return total ? `${Math.round((got / total) * 100)}%` : "—";
  })();

  if (!token) {
    return (
      <RoleLogin
        tone="blue"
        roleLabel={t("studentPortal")}
        heroTitle={t("teacherHeroTitle")}
        heroSub={t("studentHeroSub")}
        features={[t("studentFeature1"), t("studentFeature2"), t("studentFeature3")]}
        error={error}
        busy={busy}
        onSubmit={login}
      >
        <label className="role-field">
          {t("username")}
          <input className="role-input" value={form.username} required autoComplete="username"
            onChange={(e) => setForm({ ...form, username: e.target.value })} />
        </label>
        <label className="role-field">
          {t("pin")}
          <input className="role-input" type="password" inputMode="numeric" value={form.pin}
            required autoComplete="current-password"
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
      roleLabel={t("studentPortal")}
      userName={me?.name}
      demo={demo}
      tabs={[
        { id: "today", label: t("today"), icon: Home },
        { id: "homework", label: t("homework"), icon: NotebookPen, badge: homeworkToDo },
        { id: "results", label: t("results"), icon: Award },
        { id: "attendance", label: t("attendance"), icon: CalendarCheck2 },
        { id: "material", label: t("material"), icon: BookMarked },
        { id: "exams", label: t("exams"), icon: FileText },
        { id: "library", label: t("library"), icon: Library },
        { id: "notices", label: t("notices"), icon: Bell, badge: notices.length },
      ]}
      activeTab={tab}
      onTabChange={setTab}
      onSignOut={logout}
    >
      {loading ? (
        <>
          <RoleSkeleton lines={3} />
          <RoleSkeleton lines={5} />
        </>
      ) : tab === "today" ? (
        <>
          <RoleHero
            tone="blue"
            title={`${t("teacherHeroTitle")}${me?.name ? `, ${me.name}` : ""}`}
            subtitle={
              me
                ? `${me.class_name}${me.section ? ` (${me.section})` : ""} · ${t("studentHeroSub")}`
                : t("studentHeroSub")
            }
          />
          <div className="role-grid">
            <RoleStat icon={NotebookPen} tone="amber" value={homeworkToDo} label={t("homeworkDue")}
              onClick={() => setTab("homework")} />
            <RoleStat icon={CalendarCheck2} tone="green"
              value={attendance?.percent != null ? `${attendance.percent}%` : "—"}
              label={t("attendancePercent")} onClick={() => setTab("attendance")} />
            <RoleStat icon={Award} tone="lavender" value={latestPct} label={t("latestResult")}
              onClick={() => setTab("results")} />
            <RoleStat icon={Wallet} tone="pink" value={rs(fees?.balance)} label={t("feeBalance")} />
          </div>
          <p style={{ fontSize: "0.85rem" }}>{t("feeBalanceNote")}</p>
          <section className="role-card">
            <h2>{t("homeworkDue")}</h2>
            {homework.length === 0 ? (
              <RoleEmpty icon={NotebookPen} title={t("noHomeworkStudent")} body={t("noHomeworkStudentBody")} />
            ) : (
              homework.slice(0, 4).map((h) => (
                <HomeworkRow key={h.id} hw={h} t={t}
                  action={
                    !h.submission ? (
                      <button type="button" className="btn btn-secondary" onClick={() => setTab("homework")}>
                        {t("submit")}
                      </button>
                    ) : undefined
                  } />
              ))
            )}
          </section>
          <NoticesCard notices={notices.slice(0, 3)} t={t} />
        </>
      ) : tab === "homework" ? (
        <HomeworkTab token={token} demo={demo} homework={homework} setHomework={setHomework} t={t} />
      ) : tab === "results" ? (
        <ResultsCard results={results} t={t} />
      ) : tab === "attendance" ? (
        <AttendanceCard attendance={attendance} t={t} />
      ) : tab === "material" ? (
        <section className="role-card">
          <h2>{t("material")}</h2>
          {material.length === 0 ? (
            <RoleEmpty icon={BookMarked} title={t("noMaterial")} body={t("noMaterialBody")} />
          ) : (
            material.map((m) => (
              <div className="role-row" key={m.id}>
                <span className="icon-badge icon-badge--blue"><BookMarked size={19} aria-hidden="true" /></span>
                <div className="role-row-main">
                  <div className="role-row-title">{m.title}</div>
                  <div className="role-row-sub">
                    {m.subject}{m.chapter ? ` · ${t("chapter")}: ${m.chapter}` : ""}
                  </div>
                  {m.description && <p>{m.description}</p>}
                </div>
                {m.file_url && (
                  <a className="btn btn-secondary" href={m.file_url} target="_blank" rel="noreferrer">
                    {t("openMaterial")}
                  </a>
                )}
              </div>
            ))
          )}
        </section>
      ) : tab === "exams" ? (
        <ExamsTab token={token} demo={demo} exams={exams} me={me} t={t} />
      ) : tab === "library" ? (
        <section className="role-card">
          <h2>{t("myBooks")}</h2>
          {library === null ? (
            <RoleComingSoon icon={Library} />
          ) : library.length === 0 ? (
            <RoleEmpty icon={Library} title={t("noBooks")} body={t("noBooksBody")} />
          ) : (
            library.map((b) => (
              <div className="role-row" key={b.id}>
                <span className="icon-badge icon-badge--lavender"><Library size={19} aria-hidden="true" /></span>
                <div className="role-row-main">
                  <div className="role-row-title">{b.title}</div>
                  <div className="role-row-sub">
                    {b.author || ""} {b.due_date ? `· ${t("returnBy")}: ${fmtDate(b.due_date)}` : ""}
                  </div>
                </div>
                {b.is_overdue && <StatusChip status="Overdue" />}
              </div>
            ))
          )}
        </section>
      ) : (
        <NoticesCard notices={notices} t={t} />
      )}
    </RoleShell>
  );
}

function HomeworkRow({ hw, t, action }: { hw: Rec; t: T; action?: React.ReactNode }) {
  return (
    <div className="role-row" style={{ alignItems: "flex-start" }}>
      <div className="role-row-main">
        <div className="role-row-title">{hw.subject}{hw.title ? ` — ${hw.title}` : ""}</div>
        <div className="role-row-sub">
          {fmtDate(hw.homework_date)}
          {hw.due_date ? ` · ${t("dueDate")}: ${fmtDate(hw.due_date)}` : ""}
        </div>
        <p style={{ whiteSpace: "pre-wrap" }}>{hw.description}</p>
        {hw.submission && (
          <p style={{ marginTop: ".4rem" }}>
            <StatusChip status={hw.submission.status || "Submitted"} />{" "}
            {hw.submission.grade ? <strong>{hw.submission.grade}</strong> : null}
            {hw.submission.feedback
              ? ` · ${t("teacherFeedback")}: ${hw.submission.feedback}`
              : ""}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

function HomeworkTab({
  token, demo, homework, setHomework, t,
}: {
  token: string; demo: boolean; homework: Rec[];
  setHomework: (h: Rec[]) => void; t: T;
}) {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const submit = async (hw: Rec) => {
    setBusyId(hw.id); setErr(""); setMsg("");
    try {
      if (!demo) {
        const text = (answers[hw.id] || "").trim();
        const body = { homework_entry_id: hw.id, submission_text: text };
        await roleCall(
          () => portalFetch("/student/homework/submit", token, postBody(body)),
          () => portalFetch("/homework-submissions/student", token, postBody(body)),
        );
      }
      setHomework(homework.map((h) =>
        h.id === hw.id ? { ...h, submission: { status: "Submitted" } } : h,
      ));
      setMsg(t("homeworkSubmitted"));
    } catch (e: any) {
      setErr(e?.message || t("somethingWrong"));
    }
    setBusyId(null);
  };

  return (
    <section className="role-card">
      <h2>{t("homework")}</h2>
      {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
      {msg && <div className="role-alert role-alert--ok" role="status" style={{ marginBottom: "1rem" }}>{msg}</div>}
      {homework.length === 0 ? (
        <RoleEmpty icon={NotebookPen} title={t("noHomeworkStudent")} body={t("noHomeworkStudentBody")} />
      ) : (
        homework.map((h) => (
          <div key={h.id}>
            <HomeworkRow hw={h} t={t} />
            {!h.submission && (
              <div style={{ padding: "0 0 1rem" }}>
                <label className="role-field">
                  {t("yourAnswer")}
                  <textarea
                    className="role-input"
                    placeholder={t("yourAnswerPlaceholder")}
                    value={answers[h.id] || ""}
                    onChange={(e) => setAnswers({ ...answers, [h.id]: e.target.value })}
                  />
                </label>
                <button type="button" className="btn btn-primary btn-lg"
                  disabled={busyId === h.id} onClick={() => submit(h)}>
                  {busyId === h.id ? t("saving") : t("submitHomework")}
                </button>
              </div>
            )}
          </div>
        ))
      )}
    </section>
  );
}

function NoticesCard({ notices, t }: { notices: Rec[]; t: T }) {
  return (
    <section className="role-card">
      <h2>{t("notices")}</h2>
      {notices.length === 0 ? (
        <RoleEmpty icon={Bell} title={t("noNotices")} body={t("noNoticesBody")} />
      ) : (
        notices.map((n) => (
          <div className="role-row" key={n.id} style={{ alignItems: "flex-start" }}>
            <span className="icon-badge icon-badge--amber"><Bell size={19} aria-hidden="true" /></span>
            <div className="role-row-main">
              <div className="role-row-title">{n.title}</div>
              {n.published_at && <div className="role-row-sub">{fmtDate(n.published_at)}</div>}
              <p style={{ whiteSpace: "pre-wrap" }}>{n.body}</p>
            </div>
          </div>
        ))
      )}
    </section>
  );
}

function ExamsTab({
  token, demo, exams, me, t,
}: {
  token: string; demo: boolean; exams: Rec[] | null; me: Rec | null; t: T;
}) {
  const [code, setCode] = useState("");
  const [exam, setExam] = useState<Rec | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(""); setMsg("");
    try {
      if (demo) {
        setExam({
          title: "Mathematics monthly test (demo)",
          questions: [
            { id: 1, question: "What is 15 + 27?", options: ["32", "42", "52"] },
            { id: 2, question: "Which is a fraction?", options: ["3/4", "7", "100"] },
          ],
        });
      } else {
        // Existing public-by-code flow; no answers are returned by the API.
        setExam(await portalFetch(`/online-exams/by-code/${encodeURIComponent(code.trim())}`));
      }
    } catch (e2: any) {
      setErr(e2?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  const submitAttempt = async () => {
    setBusy(true); setErr("");
    try {
      if (!demo) {
        await portalFetch(
          `/online-exams/by-code/${encodeURIComponent(code.trim())}/attempt`,
          token,
          postBody({
            student_name: me?.name || "",
            class_name: me?.class_name || "",
            section: me?.section || null,
            answers: Object.entries(answers).map(([question_id, answer]) => ({
              question_id: Number(question_id), answer,
            })),
          }),
        );
      }
      setExam(null);
      setCode("");
      setMsg(t("homeworkSubmitted"));
    } catch (e2: any) {
      setErr(e2?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  const questions: Rec[] = exam?.questions || exam?.items || [];

  return (
    <>
      <section className="role-card">
        <h2>{t("onlineExamByCode")}</h2>
        {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        {msg && <div className="role-alert role-alert--ok" role="status" style={{ marginBottom: "1rem" }}>{msg}</div>}
        {!exam ? (
          <form onSubmit={start} style={{ display: "flex", gap: ".6rem", flexWrap: "wrap", alignItems: "flex-end" }}>
            <label className="role-field" style={{ flex: 1, minWidth: 200, marginBottom: 0 }}>
              {t("examCode")}
              <input className="role-input" value={code} required
                onChange={(e) => setCode(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
              {t("startExam")}
            </button>
          </form>
        ) : (
          <div>
            <h3 style={{ marginBottom: "1rem" }}>{exam.title || exam.name}</h3>
            {questions.map((q, qi) => (
              <div key={q.id ?? qi} style={{ marginBottom: "1.1rem" }}>
                <p style={{ fontWeight: 700, color: "var(--color-text)" }}>
                  {qi + 1}. {q.question || q.text}
                </p>
                {(q.options || []).length ? (
                  <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap", marginTop: ".5rem" }}>
                    {(q.options as string[]).map((opt) => (
                      <button
                        key={opt} type="button" aria-pressed={answers[q.id] === opt}
                        className={`role-att-btn${answers[q.id] === opt ? " sel-present" : ""}`}
                        onClick={() => setAnswers({ ...answers, [q.id]: opt })}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input className="role-input" aria-label={`${qi + 1}`}
                    value={answers[q.id] || ""}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
                )}
              </div>
            ))}
            <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={submitAttempt}>
              {busy ? t("saving") : t("submit")}
            </button>
          </div>
        )}
      </section>
      <section className="role-card">
        <h2>{t("upcomingExams")}</h2>
        {exams === null ? (
          <RoleComingSoon icon={FileText} />
        ) : exams.length === 0 ? (
          <RoleEmpty icon={FileText} title={t("noExams")} body={t("noExamsBody")} />
        ) : (
          exams.map((x) => (
            <div className="role-row" key={x.id}>
              <span className="icon-badge icon-badge--pink"><FileText size={19} aria-hidden="true" /></span>
              <div className="role-row-main">
                <div className="role-row-title">{x.title || x.subject}</div>
                <div className="role-row-sub">
                  {x.subject || ""} {x.exam_date ? `· ${fmtDate(x.exam_date)}` : ""}
                  {x.start_time ? ` · ${x.start_time}` : ""}
                </div>
              </div>
            </div>
          ))
        )}
      </section>
    </>
  );
}
