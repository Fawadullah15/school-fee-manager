"use client";

/**
 * Teacher shell (/teacher) — R3+R5 role separation.
 * Own classes only (decision: teacher = own classes/subjects).
 * Tabs: Today · Attendance · My classes · Homework · Marks · Notices.
 * Role API (/teacher/*) first, graceful fallback to /phase7a/teacher/* and
 * /homework-submissions/teacher (see lib/role-api.ts). Own token
 * storage, never staff auth. ?demo=1 = labelled sample data.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell, BookOpenCheck, CalendarCheck2, ClipboardCheck, Home, Inbox,
  NotebookPen, School, Users,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";
import { roleT } from "@/lib/role-i18n";
import {
  Rec, UnavailableError, asList, fmtDate, initialTab, isDemoMode,
  langParam, normalizeSubmission, portalFetch, postBody, qs, roleCall,
  fetchPortalModules, todayISO, todayName,
} from "@/lib/role-api";
import { teacherLogin } from "@/lib/phase7a-api";
import { demoTeacher } from "@/lib/role-demo";
import {
  RoleComingSoon, RoleEmpty, RoleHero, RoleLogin, RoleShell,
  RoleSkeleton, RoleStat, StatusChip,
} from "@/components/roles/RoleShell";
import { PortalNotificationsCard } from "@/components/roles/PortalInbox";
import TeacherExams from "@/components/exams/TeacherExams";
import { ChangePinScreen } from "@/components/auth/ChangePinScreen";
import { mustChangePin } from "@/lib/pin-change";

const TABS = ["today", "attendance", "classes", "homework", "marks", "online-exams", "notices"];
const classKey = (c: Rec) => `${c.class_name}||${c.section || ""}`;
const classLabel = (c: Rec) => `${c.class_name}${c.section ? ` (${c.section})` : ""}`;

export default function TeacherPortalPage() {
  const { language, setLanguage , tl, tlf } = useLanguage();
  const t = roleT(language);
  const [demo] = useState(isDemoMode);
  const [tab, setTab] = useState(() => initialTab(TABS, "today"));
  const [token, setToken] = useState("");
  const [mustPin, setMustPin] = useState(false);
  const [name, setName] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [form, setForm] = useState({ username: "", pin: "", school_slug: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<Rec[]>([]);
  const [timetable, setTimetable] = useState<Rec[]>([]);
  const [homework, setHomework] = useState<Rec[]>([]);
  const [submissions, setSubmissions] = useState<Rec[] | null>(null);
  const [modules, setModules] = useState<Record<string, boolean>>({});
  useEffect(() => { if (token) fetchPortalModules(token, demo).then(setModules); }, [token, demo]);

  useEffect(() => {
    const lang = langParam();
    if (lang) setLanguage(lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(
    async (tok: string) => {
      if (demo) {
        setName(demoTeacher.name);
        setSchoolName(demoTeacher.schoolName);
        setClasses(demoTeacher.classes);
        setTimetable(demoTeacher.timetable);
        setHomework(demoTeacher.homework);
        setSubmissions(demoTeacher.submissions);
        setLoading(false);
        return;
      }
      const [c, tt, hw] = await Promise.all([
        roleCall(
          async () => asList(await portalFetch("/teacher/classes", tok)),
          async () => asList(await portalFetch("/phase7a/teacher/classes", tok)),
        ),
        roleCall(
          async () => asList(await portalFetch("/teacher/timetable", tok)),
          async () => asList(await portalFetch("/phase7a/teacher/timetable", tok)),
        ),
        roleCall(
          async () => asList(await portalFetch("/teacher/homework", tok)),
          async () => asList(await portalFetch("/phase7a/teacher/homework", tok)),
        ),
      ]);
      setClasses(c);
      setTimetable(tt);
      setHomework(hw);
      try {
        const subs = await roleCall(
          async () => asList(await portalFetch("/teacher/homework-submissions", tok)),
          async () => asList(await portalFetch("/homework-submissions/teacher", tok)),
        );
        setSubmissions(subs.map((x) => normalizeSubmission(x) as Rec));
      } catch {
        setSubmissions(null);
      }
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
    const saved = localStorage.getItem("sfm_teacher_token") || "";
    if (saved) {
      setToken(saved);
      portalFetch("/teacher/me", saved)
        .then((me: any) => setMustPin(mustChangePin(me)))
        .catch(() => {});
      setName(localStorage.getItem("sfm_teacher_name") || "");
      setSchoolName(localStorage.getItem("sfm_teacher_school") || "");
      load(saved).catch(() => {
        localStorage.removeItem("sfm_teacher_token");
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

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const loginBody = {
        username: form.username.trim(), pin: form.pin,
        school_slug: form.school_slug.trim() || undefined,
      };
      const r = await roleCall(
        () => portalFetch<Rec>("/teacher/login", undefined, postBody(loginBody)),
        () => teacherLogin(loginBody.username, loginBody.pin, loginBody.school_slug),
      );
      localStorage.setItem("sfm_teacher_token", r.access_token);
      setMustPin(mustChangePin(r));
      localStorage.setItem("sfm_teacher_name", r.name || "");
      localStorage.setItem("sfm_teacher_school", r.school_name || "");
      setToken(r.access_token);
      setName(r.name || "");
      setSchoolName(
        r.school_name && r.school_name !== "Default School"
          ? r.school_name
          : localStorage.getItem("sfm_school_name") || "");
      if (!mustChangePin(r)) {
        setLoading(true);
        await load(r.access_token);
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
      portalFetch("/teacher/logout", token, { method: "POST" }).catch(() => {});
    }
    localStorage.removeItem("sfm_teacher_token");
    setMustPin(false);
    setToken("");
    setClasses([]);
    setTimetable([]);
    setHomework([]);
    setSubmissions(null);
  };

  const todaysPeriods = useMemo(
    () =>
      timetable
        .filter((p) => p.day_of_week === todayName())
        .sort((a, b) => (a.period_number || 0) - (b.period_number || 0)),
    [timetable],
  );
  const toCheck = (submissions || []).filter(
    (s) => (s.status || "").toLowerCase() === "submitted",
  ).length;
  const totalStudents = classes.reduce((sum, c) => sum + (c.student_count || 0), 0);

  if (token && mustPin && !demo) {
    return (
      <ChangePinScreen
        endpoint="/teacher/change-pin"
        token={token}
        onDone={(data) => {
          if (data?.access_token) {
            localStorage.setItem("sfm_teacher_token", data.access_token);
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
        tone="mint"
        roleLabel={t("teacherPortal")}
        heroTitle={t("teacherHeroTitle")}
        heroSub={t("teacherHeroSub")}
        features={[t("teacherFeature1"), t("teacherFeature2"), t("teacherFeature3")]}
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
      roleLabel={t("teacherPortal")}
      userName={name}
      demo={demo}
      tabs={[
        { id: "today", label: t("today"), icon: Home },
        { id: "attendance", label: t("attendance"), icon: CalendarCheck2 },
        { id: "classes", label: t("classes"), icon: School },
        { id: "homework", label: t("homework"), icon: NotebookPen, badge: toCheck },
        { id: "marks", label: t("marks"), icon: ClipboardCheck },
        ...(modules.online_exams ? [{ id: "online-exams", label: tl("Online Exams"), icon: BookOpenCheck }] : []),
        { id: "notices", label: t("notices"), icon: Bell },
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
      ) : tab === "today" ? (
        <>
          <RoleHero
            tone="mint"
            title={`${t("teacherHeroTitle")}${name ? `, ${name}` : ""}`}
            subtitle={t("teacherHeroSub")}
          >
            <button type="button" className="btn btn-primary btn-lg" onClick={() => setTab("attendance")}>
              <CalendarCheck2 size={19} aria-hidden="true" /> {t("markAttendanceNow")}
            </button>
          </RoleHero>
          <div className="role-grid role-grid--3">
            <RoleStat icon={School} tone="mint" value={classes.length} label={t("myClassesCount")}
              onClick={() => setTab("classes")} />
            <RoleStat icon={Users} tone="blue" value={totalStudents} label={t("studentsToday")} />
            <RoleStat icon={BookOpenCheck} tone="amber" value={toCheck} label={t("homeworkToCheck")}
              onClick={() => setTab("homework")} />
          </div>
          <section className="role-card">
            <h2>{t("todaysPeriods")}</h2>
            {todaysPeriods.length === 0 ? (
              <RoleEmpty icon={CalendarCheck2} title={t("noPeriodsToday")} body={t("noPeriodsTodayBody")} />
            ) : (
              todaysPeriods.map((p) => (
                <div className="role-row" key={p.id ?? `${p.period_number}-${p.class_name}`}>
                  <span className="icon-badge icon-badge--mint">{p.period_number}</span>
                  <div className="role-row-main">
                    <div className="role-row-title">{p.subject} · {classLabel(p)}</div>
                    <div className="role-row-sub">
                      {t("period")} {p.period_number}
                      {p.start_time ? ` · ${p.start_time}–${p.end_time || ""}` : ""}
                      {p.room ? ` · ${t("room")} ${p.room}` : ""}
                    </div>
                  </div>
                  <button type="button" className="btn btn-secondary"
                    onClick={() => setTab("attendance")}>
                    {t("attendance")}
                  </button>
                </div>
              ))
            )}
          </section>
        </>
      ) : tab === "attendance" ? (
        <AttendanceTab token={token} demo={demo} classes={classes} t={t} />
      ) : tab === "classes" ? (
        <>
          <section className="role-card">
            <h2>{t("classes")}</h2>
            {classes.length === 0 ? (
              <RoleEmpty icon={School} title={t("noClasses")} body={t("noClassesBody")} />
            ) : (
              classes.map((c) => (
                <div className="role-row" key={classKey(c)}>
                  <span className="icon-badge icon-badge--blue"><School size={19} aria-hidden="true" /></span>
                  <div className="role-row-main">
                    <div className="role-row-title">{classLabel(c)}</div>
                    <div className="role-row-sub">
                      {c.student_count} {t("studentsWord")}
                      {c.subjects?.length ? ` · ${c.subjects.join(", ")}` : ""}
                    </div>
                  </div>
                  {c.is_class_teacher && <span className="role-chip role-chip--green">{t("classTeacher")}</span>}
                </div>
              ))
            )}
          </section>
          <section className="role-card">
            <h2>{t("fullTimetable")}</h2>
            {timetable.length === 0 ? (
              <RoleEmpty icon={CalendarCheck2} title={t("noPeriodsToday")} body={t("noPeriodsTodayBody")} />
            ) : (
              timetable.map((p) => (
                <div className="role-row" key={p.id ?? `${p.day_of_week}-${p.period_number}`}>
                  <div className="role-row-main">
                    <div className="role-row-title">{p.subject} · {classLabel(p)}</div>
                    <div className="role-row-sub">
                      {tl(String(p.day_of_week ?? ""))} · {t("period")} {p.period_number}
                      {p.start_time ? ` · ${p.start_time}–${p.end_time || ""}` : ""}
                      {p.room ? ` · ${t("room")} ${p.room}` : ""}
                    </div>
                  </div>
                </div>
              ))
            )}
          </section>
        </>
      ) : tab === "homework" ? (
        <HomeworkTab
          token={token} demo={demo} classes={classes} homework={homework}
          submissions={submissions} setSubmissions={setSubmissions}
          reload={() => load(token)} t={t}
        />
      ) : tab === "marks" ? (
        <MarksTab token={token} demo={demo} classes={classes} t={t} />
      ) : tab === "online-exams" ? (
        <TeacherExams token={token} demo={demo} classes={classes} />
      ) : (
        <NoticesTab token={token} demo={demo} classes={classes} t={t} />
      )}
    </RoleShell>
  );
}

type T = ReturnType<typeof roleT>;

function ClassPicker({
  classes, value, onChange, t,
}: {
  classes: Rec[]; value: string; onChange: (v: string) => void; t: T;
}) {
  return (
    <label className="role-field">
      {t("pickClass")}
      <select className="role-input" value={value} required
        onChange={(e) => onChange(e.target.value)}>
        {classes.map((c) => (
          <option key={classKey(c)} value={classKey(c)}>{classLabel(c)}</option>
        ))}
      </select>
    </label>
  );
}

const splitKey = (key: string) => {
  const [class_name, section] = key.split("||");
  return { class_name, section: section || null };
};

function AttendanceTab({ token, demo, classes, t }: { token: string; demo: boolean; classes: Rec[]; t: T }) {
  const { tl, tlf } = useLanguage();
  const [picked, setPicked] = useState(classes.length ? classKey(classes[0]) : "");
  const [date, setDate] = useState(todayISO());
  const [roster, setRoster] = useState<Rec[]>([]);
  const [marks, setMarks] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadRoster = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const { class_name, section } = splitKey(picked);
      const students = demo
        ? demoTeacher.roster
        : asList(
            (await roleCall(
              () => portalFetch<Rec>(`/teacher/attendance${qs({ class_name, section, date })}`, token),
              () => portalFetch<Rec>(`/phase7a/teacher/attendance${qs({ class_name, section, date })}`, token),
            ))?.students,
          );
      setRoster(students);
      const m: Record<number, string> = {};
      students.forEach((s) => { m[s.student_id] = s.status || tl("Present"); });
      setMarks(m);
    } catch (e: any) {
      setErr(e?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  const save = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      if (!demo) {
        const { class_name, section } = splitKey(picked);
        const body = {
          class_name, section, date,
          marks: roster.map((s) => ({ student_id: s.student_id, status: marks[s.student_id] || tl("Present") })),
        };
        await roleCall(
          () => portalFetch("/teacher/attendance", token, postBody(body)),
          () => portalFetch("/phase7a/teacher/attendance", token, postBody(body)),
        );
      }
      setMsg(t("attendanceSaved"));
    } catch (e: any) {
      setErr(e?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  const counts = useMemo(() => {
    const c = { Present: 0, Absent: 0, Leave: 0 };
    roster.forEach((s) => {
      const st = marks[s.student_id] || tl("Present");
      if (st in c) c[st as keyof typeof c] += 1;
    });
    return c;
  }, [roster, marks]);

  if (classes.length === 0) {
    return (
      <section className="role-card">
        <RoleEmpty icon={School} title={t("noClasses")} body={t("noClassesBody")} />
      </section>
    );
  }

  return (
    <section className="role-card">
      <h2>{t("markAttendanceNow")}</h2>
      {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
      {msg && <div className="role-alert role-alert--ok" role="status" style={{ marginBottom: "1rem" }}>{msg}</div>}
      <div className="role-form-grid">
        <ClassPicker classes={classes} value={picked} onChange={setPicked} t={t} />
        <label className="role-field">
          {t("date")}
          <input className="role-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap" }}>
        <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={loadRoster}>
          {t("loadClass")}
        </button>
        {roster.length > 0 && (
          <button type="button" className="btn btn-secondary btn-lg"
            onClick={() => {
              const m: Record<number, string> = {};
              roster.forEach((s) => { m[s.student_id] = tl("Present"); });
              setMarks(m);
            }}>
            {t("allPresent")}
          </button>
        )}
      </div>
      {roster.length > 0 && (
        <>
          <p style={{ margin: "1rem 0 .25rem", fontWeight: 700 }}>
            {counts.Present} {t("presentCount")} · {counts.Absent} {t("absentCount")} · {counts.Leave} {t("leaveCount")}
          </p>
          {roster.map((s) => (
            <div className="role-row" key={s.student_id}>
              <div className="role-row-main">
                <div className="role-row-title">{s.name}</div>
                {s.student_code && <div className="role-row-sub">{s.student_code}</div>}
              </div>
              <div className="role-att-group" role="group" aria-label={s.name}>
                {(["Present", "Absent", "Leave"] as const).map((st) => (
                  <button
                    key={st} type="button" aria-pressed={marks[s.student_id] === st}
                    className={`role-att-btn${marks[s.student_id] === st ? ` sel-${st.toLowerCase()}` : ""}`}
                    onClick={() => setMarks({ ...marks, [s.student_id]: st })}
                  >
                    {st === "Present" ? t("present") : st === "Absent" ? t("absent") : t("onLeave")}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="btn btn-primary btn-lg" style={{ marginTop: "1rem", width: "100%" }}
            disabled={busy} onClick={save}>
            {busy ? t("saving") : t("saveAttendance")}
          </button>
        </>
      )}
    </section>
  );
}

function HomeworkTab({
  token, demo, classes, homework, submissions, setSubmissions, reload, t,
}: {
  token: string; demo: boolean; classes: Rec[]; homework: Rec[];
  submissions: Rec[] | null; setSubmissions: (s: Rec[]) => void;
  reload: () => Promise<void>; t: T;
}) {
  const { tl, tlf } = useLanguage();
  const [picked, setPicked] = useState(classes.length ? classKey(classes[0]) : "");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [grades, setGrades] = useState<Record<number, { grade: string; feedback: string }>>({});

  useEffect(() => {
    if (!picked && classes.length) setPicked(classKey(classes[0]));
  }, [classes, picked]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(""); setMsg("");
    try {
      if (!demo) {
        const { class_name, section } = splitKey(picked);
        const body = {
          class_name, section, subject: subject.trim(),
          description: description.trim(), homework_date: todayISO(),
          due_date: dueDate || null,
        };
        await roleCall(
          () => portalFetch("/teacher/homework", token, postBody(body)),
          () => portalFetch("/phase7a/teacher/homework", token, postBody(body)),
        );
        await reload();
      }
      setSubject(""); setDescription(""); setDueDate("");
      setMsg(t("homeworkAdded"));
    } catch (e2: any) {
      setErr(e2?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  const markChecked = async (sub: Rec) => {
    setBusy(true); setErr(""); setMsg("");
    try {
      if (!demo) {
        const g = grades[sub.id] || { grade: "", feedback: "" };
        await roleCall(
          () => portalFetch(`/teacher/homework-submissions/${sub.id}/evaluate`, token,
            postBody({ status: "checked", remarks: g.feedback.trim() || null })),
          () => portalFetch(`/homework-submissions/teacher/${sub.id}/evaluate`, token,
            postBody({ status: "checked", remarks: g.feedback.trim() || null })),
        );
      }
      setSubmissions((submissions || []).map((x) =>
        x.id === sub.id ? { ...x, status: "checked" } : x));
      setMsg(t("saved"));
    } catch (e2: any) {
      setErr(e2?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  const evaluate = async (sub: Rec) => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const g = grades[sub.id] || { grade: "", feedback: "" };
      if (!demo) {
        // Backend EvaluateIn requires marks_obtained AND total_marks
        // to evaluate, so the grade box takes "obtained/total" (9/10).
        const m = g.grade.trim().match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
        if (!m) throw new Error(t("gradeRequired"));
        const body = {
          status: "evaluated",
          marks_obtained: Number(m[1]),
          total_marks: Number(m[2]),
          remarks: g.feedback.trim() || null,
        };
        await roleCall(
          () => portalFetch(`/teacher/homework-submissions/${sub.id}/evaluate`, token, postBody(body)),
          () => portalFetch(`/homework-submissions/teacher/${sub.id}/evaluate`, token, postBody(body)),
        );
      }
      setSubmissions(
        (submissions || []).map((s) =>
          s.id === sub.id ? { ...s, status: "evaluated", grade: g.grade || s.grade, feedback: g.feedback || s.feedback } : s,
        ),
      );
      setMsg(t("saved"));
    } catch (e2: any) {
      setErr(e2?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  return (
    <>
      <section className="role-card">
        <h2>{t("giveHomework")}</h2>
        {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        {msg && <div className="role-alert role-alert--ok" role="status" style={{ marginBottom: "1rem" }}>{msg}</div>}
        {classes.length === 0 ? (
          <RoleEmpty icon={School} title={t("noClasses")} body={t("noClassesBody")} />
        ) : (
          <form onSubmit={add}>
            <div className="role-form-grid">
              <ClassPicker classes={classes} value={picked} onChange={setPicked} t={t} />
              <label className="role-field">
                {t("subject")}
                <input className="role-input" value={subject} required
                  onChange={(e) => setSubject(e.target.value)} />
              </label>
              <label className="role-field span-2">
                {t("homeworkText")}
                <textarea className="role-input" value={description} required
                  placeholder={t("homeworkPlaceholder")}
                  onChange={(e) => setDescription(e.target.value)} />
              </label>
              <label className="role-field">
                {t("dueDate")}
                <input className="role-input" type="date" value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)} />
              </label>
            </div>
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
              {busy ? t("saving") : t("addHomework")}
            </button>
          </form>
        )}
      </section>

      <section className="role-card">
        <h2>{t("checkHomework")}</h2>
        {submissions === null ? (
          <RoleComingSoon icon={BookOpenCheck} />
        ) : submissions.length === 0 ? (
          <RoleEmpty icon={BookOpenCheck} title={t("noSubmissions")} body={t("noSubmissionsBody")} />
        ) : (
          submissions.map((s) => (
            <div className="role-row" key={s.id} style={{ alignItems: "flex-start" }}>
              <div className="role-row-main">
                <div className="role-row-title">
                  {s.student_name || s.student?.name || tl("Student")}
                  {s.subject ? ` · ${s.subject}` : ""}
                </div>
                <div className="role-row-sub">
                  {s.class_name ? classLabel(s) : ""} {s.submitted_at ? `· ${fmtDate(s.submitted_at)}` : ""}
                </div>
                {s.submission_text && <p style={{ whiteSpace: "pre-wrap", marginTop: ".35rem" }}>{s.submission_text}</p>}
                {["evaluated", "checked"].includes((s.status || "").toLowerCase()) ? (
                  <p style={{ marginTop: ".35rem" }}>
                    <StatusChip status="Checked" />{" "}
                    {s.grade ? <strong>{tl(String(s.grade ?? ""))}</strong> : null}
                    {s.feedback ? ` · ${s.feedback}` : ""}
                  </p>
                ) : (
                  <div className="role-form-grid" style={{ marginTop: ".6rem" }}>
                    <input className="role-input" placeholder={t("gradePlaceholder")}
                      aria-label={t("gradePlaceholder")}
                      value={grades[s.id]?.grade || ""}
                      onChange={(e) => setGrades({ ...grades, [s.id]: { grade: e.target.value, feedback: grades[s.id]?.feedback || "" } })} />
                    <input className="role-input" placeholder={t("feedbackPlaceholder")}
                      aria-label={t("feedbackPlaceholder")}
                      value={grades[s.id]?.feedback || ""}
                      onChange={(e) => setGrades({ ...grades, [s.id]: { grade: grades[s.id]?.grade || "", feedback: e.target.value } })} />
                  </div>
                )}
              </div>
              {!["evaluated", "checked"].includes((s.status || "").toLowerCase()) && (
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => markChecked(s)}>
                    {t("markChecked")}
                  </button>
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => evaluate(s)}>
                    {t("saveWithMarks")}
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </section>

      <section className="role-card">
        <h2>{t("recentHomework")}</h2>
        {homework.length === 0 ? (
          <RoleEmpty icon={NotebookPen} title={t("noHomeworkYet")} body={t("noHomeworkYetBody")} />
        ) : (
          homework.map((h) => (
            <div className="role-row" key={h.id}>
              <div className="role-row-main">
                <div className="role-row-title">{h.subject} · {classLabel(h)}</div>
                <div className="role-row-sub">
                  {fmtDate(h.homework_date)}
                  {h.due_date ? ` · ${t("dueDate")}: ${fmtDate(h.due_date)}` : ""}
                </div>
                <p style={{ whiteSpace: "pre-wrap" }}>{h.description}</p>
              </div>
            </div>
          ))
        )}
      </section>
    </>
  );
}

function MarksTab({ token, demo, classes, t }: { token: string; demo: boolean; classes: Rec[]; t: T }) {
  const { tl, tlf } = useLanguage();
  const [picked, setPicked] = useState(classes.length ? classKey(classes[0]) : "");
  const [subject, setSubject] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");
  const [terms, setTerms] = useState<Rec[]>([]);
  const [termId, setTermId] = useState("");
  const [totalMarks, setTotalMarks] = useState(100);
  const [students, setStudents] = useState<Rec[]>([]);
  const [values, setValues] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [newTerm, setNewTerm] = useState("Term 1");
  const [newTotal, setNewTotal] = useState("100");
  const [newPass, setNewPass] = useState("40");
  const [subjectOptions, setSubjectOptions] = useState<string[]>([]);
  useEffect(() => {
    if (demo) return;
    portalFetch("/teacher/exams/subjects", token)
      .then((d: any) => setSubjectOptions(
        [...new Set(asList(d).map((x) => String(x.subject || "")).filter(Boolean))]))
      .catch(() => {});
  }, [demo, token]);

  useEffect(() => {
    if (!picked && classes.length) setPicked(classKey(classes[0]));
  }, [classes, picked]);

  const createSubject = async () => {
    setBusy(true); setErr(""); setMsg("");
    try {
      const { class_name, section } = splitKey(picked);
      await portalFetch("/teacher/exams/subjects", token, postBody({
        term_name: newTerm.trim(), class_name, section: section || null,
        subject: subject.trim(), total_marks: Number(newTotal) || 100,
        pass_marks: Number(newPass) || 0,
      }));
      await loadMarks();
    } catch (e: any) {
      setErr(e?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  useEffect(() => {
    if (!picked && classes.length) setPicked(classKey(classes[0]));
  }, [classes, picked]);

  // Backend marks are exam-subject based: GET /teacher/exams/subjects
  // (my subjects only) -> pick the row for this class+subject (one per
  // term) -> GET /teacher/exams/marks?exam_subject_id=.. sheet.
  const applySheet = (data: Rec) => {
    setTotalMarks(data.total_marks || 100);
    const list = asList(data.students);
    setStudents(list);
    const v: Record<number, string> = {};
    list.forEach((st) => { v[st.student_id] = st.is_absent ? tl("A") : String(st.marks_obtained ?? ""); });
    setValues(v);
    setState("ready");
  };

  const loadSheet = async (examSubjectId: string) => {
    const data = await roleCall(
      () => portalFetch<Rec>(`/teacher/exams/marks${qs({ exam_subject_id: examSubjectId })}`, token),
      null,
    );
    applySheet(data);
  };

  const loadMarks = async () => {
    setState("loading"); setErr(""); setMsg("");
    try {
      if (demo) {
        setTerms(asList(demoTeacher.marks.terms));
        setTermId(String(demoTeacher.marks.terms[0].id));
        applySheet(demoTeacher.marks);
        return;
      }
      const { class_name, section } = splitKey(picked);
      const subjects = await roleCall(
        async () => asList(await portalFetch("/teacher/exams/subjects", token)),
        null,
      );
      const wanted = subject.trim().toLowerCase();
      const candidates = subjects.filter(
        (x) =>
          x.class_name === class_name &&
          (!section || !x.section || x.section === section) &&
          String(x.subject || "").trim().toLowerCase() === wanted,
      );
      if (!candidates.length) {
        // No exam subject set up for this class+subject yet (office
        // creates exam terms/subjects); calm empty state, not an error.
        setState("unavailable");
        return;
      }
      // One candidate per term; termId holds the exam_subject_id.
      setTerms(candidates.map((x) => ({ id: x.id, name: x.term_name || x.subject })));
      setTermId(String(candidates[0].id));
      await loadSheet(String(candidates[0].id));
    } catch (e: any) {
      if (e instanceof UnavailableError) setState("unavailable");
      else { setErr(e?.message || t("somethingWrong")); setState("idle"); }
    }
  };

  const pickTerm = async (examSubjectId: string) => {
    setTermId(examSubjectId);
    if (demo) return;
    setState("loading"); setErr("");
    try {
      await loadSheet(examSubjectId);
    } catch (e: any) {
      if (e instanceof UnavailableError) setState("unavailable");
      else { setErr(e?.message || t("somethingWrong")); setState("idle"); }
    }
  };

  const entryState = (raw: string) => {
    const v = (raw || "").trim();
    if (!v) return "empty";
    if (v.toUpperCase() === "A") return "absent";
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= totalMarks ? "ok" : "invalid";
  };
  const filledCount = students.filter(
    (s) => ["ok", "absent"].includes(entryState(values[s.student_id] || ""))).length;
  const invalidCount = students.filter(
    (s) => entryState(values[s.student_id] || "") === "invalid").length;
  const canSave = state === "ready" && students.length > 0
    && filledCount > 0 && invalidCount === 0 && !busy;

  const save = async () => {
    if (!canSave) {
      setErr(invalidCount > 0 ? t("marksRange") : t("enterAtLeastOne"));
      return;
    }
    setBusy(true); setErr(""); setMsg("");
    try {
      if (!demo) {
        await roleCall(
          () => portalFetch("/teacher/exams/marks", token, postBody({
            exam_subject_id: Number(termId),
            marks: students.map((s) => ({
              student_id: s.student_id,
              is_absent: (values[s.student_id] || "").toUpperCase() === "A",
              marks_obtained:
                (values[s.student_id] || "").toUpperCase() === "A" || values[s.student_id] === ""
                  ? null
                  : Number(values[s.student_id]),
            })),
          })),
          null,
        );
      }
      // Reload the sheet so saved marks are proven on screen,
      // never a success toast over an empty list.
      if (!demo && termId) await loadSheet(termId);
      setMsg(t("marksSaved"));
    } catch (e: any) {
      if (e instanceof UnavailableError) setState("unavailable");
      else setErr(e?.message || t("somethingWrong"));
    }
    setBusy(false);
  };

  if (classes.length === 0) {
    return (
      <section className="role-card">
        <RoleEmpty icon={School} title={t("noClasses")} body={t("noClassesBody")} />
      </section>
    );
  }

  return (
    <section className="role-card">
      <h2>{t("enterMarks")}</h2>
      <p style={{ marginBottom: "1rem" }}>{t("marksHelp")}</p>
      {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
      {msg && <div className="role-alert role-alert--ok" role="status" style={{ marginBottom: "1rem" }}>{msg}</div>}
      <div className="role-form-grid">
        <ClassPicker classes={classes} value={picked} onChange={setPicked} t={t} />
        <label className="role-field">
          {t("subject")}
          <input className="role-input" value={subject} list="teacher-subjects"
            onChange={(e) => setSubject(e.target.value)} />
          <datalist id="teacher-subjects">
            {subjectOptions.map((o) => <option key={o} value={o} />)}
          </datalist>
        </label>
      </div>
      <button type="button" className="btn btn-primary btn-lg" disabled={!subject.trim() || state === "loading"}
        onClick={loadMarks}>
        {t("loadClass")}
      </button>
      {state === "loading" && <div style={{ marginTop: "1rem" }}><RoleSkeleton lines={4} /></div>}
      {state === "unavailable" && (
        <div style={{ marginTop: "1rem" }}>
          <p style={{ marginBottom: "1rem" }}>{t("createExamSubjectHelp")}</p>
          <div className="role-form-grid">
            <label className="role-field">
              {t("termName")}
              <input className="role-input" value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)} placeholder={tl("Term 1")} />
            </label>
            <label className="role-field">
              {t("totalMarks")}
              <input className="role-input" type="number" min={1} value={newTotal}
                onChange={(e) => setNewTotal(e.target.value)} />
            </label>
            <label className="role-field">
              {t("passMarks")}
              <input className="role-input" type="number" min={0} value={newPass}
                onChange={(e) => setNewPass(e.target.value)} />
            </label>
          </div>
          <button type="button" className="btn btn-primary btn-lg" disabled={busy || !newTerm.trim()}
            onClick={createSubject}>
            {t("createExamSubject")}
          </button>
        </div>
      )}
      {state === "ready" && (
        <>
          <div className="role-form-grid" style={{ marginTop: "1rem" }}>
            {terms.length > 0 && (
              <label className="role-field">
                {t("term")}
                <select className="role-input" value={termId} onChange={(e) => pickTerm(e.target.value)}>
                  {terms.map((term) => (
                    <option key={term.id} value={term.id}>{term.name}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="role-field">
              {t("totalMarks")}
              <input className="role-input" type="number" min={1} value={totalMarks}
                readOnly aria-readonly="true" />
            </label>
          </div>
          {students.length === 0 ? (
            <p role="status" style={{ marginTop: "1rem" }}>{t("noStudentsInClass")}</p>
          ) : (
            <p role="status" style={{ marginTop: "0.75rem", fontWeight: 700 }}>
              {students.length} {t("studentsLoaded")}</p>
          )}
          {students.map((s) => (
            <div className="role-row" key={s.student_id}>
              <div className="role-row-main">
                <div className="role-row-title">{s.name}</div>
                {s.student_code && <div className="role-row-sub">{s.student_code}</div>}
              </div>
              <input
                className="role-input" style={{ width: 110, marginTop: 0, textAlign: "center" }}
                inputMode="numeric" aria-label={`${s.name} — ${t("marks")}`}
                placeholder={tl("— / A")}
                aria-invalid={entryState(values[s.student_id] || "") === "invalid"}
                value={values[s.student_id] ?? ""}
                onChange={(e) => setValues({ ...values, [s.student_id]: e.target.value })}
              />
            </div>
          ))}
          <button type="button" className="btn btn-primary btn-lg" style={{ marginTop: "1rem", width: "100%" }}
            disabled={!canSave} onClick={save}>
            {busy ? t("saving") : t("saveMarks")}
          </button>
        </>
      )}
    </section>
  );
}

function NoticesTab({ token, demo, classes, t }: { token: string; demo: boolean; classes: Rec[]; t: T }) {
  const [picked, setPicked] = useState(classes.length ? classKey(classes[0]) : "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [notices, setNotices] = useState<Rec[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!picked && classes.length) setPicked(classKey(classes[0]));
  }, [classes, picked]);

  useEffect(() => {
    if (demo) {
      setNotices(demoTeacher.notices);
      return;
    }
    roleCall(
      async () => asList(await portalFetch("/teacher/notices", token)),
      null,
    )
      .then((rows) => {
        setNotices(rows);
        rows.filter((n: Rec) => n.id && !n.is_read).forEach((n: Rec) => {
          portalFetch(`/teacher/notices/${n.id}/read`, token, postBody({}))
            .catch(() => undefined);
        });
      })
      .catch(() => setNotices(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(""); setMsg("");
    try {
      if (!demo) {
        const { class_name, section } = splitKey(picked);
        await roleCall(
          () => portalFetch("/teacher/notices", token, postBody({
            class_name, section: section || undefined,
            title: title.trim(), body: body.trim(),
          })),
          null,
        );
        setNotices(asList(await portalFetch("/teacher/notices", token)));
      }
      setTitle(""); setBody("");
      setMsg(t("noticeSent"));
    } catch (e2: any) {
      if (e2 instanceof UnavailableError) {
        setNotices(null);
        setErr("");
      } else {
        setErr(e2?.message || t("somethingWrong"));
      }
    }
    setBusy(false);
  };

  return (
    <>
      <section className="role-card">
        <h2>{t("sendNotice")}</h2>
        {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{err}</div>}
        {msg && <div className="role-alert role-alert--ok" role="status" style={{ marginBottom: "1rem" }}>{msg}</div>}
        {classes.length === 0 ? (
          <RoleEmpty icon={School} title={t("noClasses")} body={t("noClassesBody")} />
        ) : (
          <form onSubmit={send}>
            <ClassPicker classes={classes} value={picked} onChange={setPicked} t={t} />
            <label className="role-field">
              {t("noticeTitle")}
              <input className="role-input" value={title} required onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="role-field">
              {t("noticeBody")}
              <textarea className="role-input" value={body} required onChange={(e) => setBody(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
              {busy ? t("saving") : t("sendNoticeBtn")}
            </button>
          </form>
        )}
      </section>
      <section className="role-card">
        <h2>{t("classNotices")}</h2>
        {notices === null ? (
          <RoleComingSoon icon={Bell} />
        ) : notices.length === 0 ? (
          <RoleEmpty icon={Bell} title={t("noNotices")} body={t("noNoticesBody")} />
        ) : (
          notices.map((n) => (
            <div className="role-row" key={n.id}>
              <div className="role-row-main">
                <div className="role-row-title">{n.title}</div>
                <div className="role-row-sub">
                  {n.class_name || ""} {n.published_at ? `· ${fmtDate(n.published_at)}` : ""}
                </div>
                <p style={{ whiteSpace: "pre-wrap" }}>{n.body}</p>
              </div>
            </div>
          ))
        )}
      </section>
    </>
  );
}
