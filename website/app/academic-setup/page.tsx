"use client";
/** Phase 8B: academic sessions/holidays/calendar, student categories,
 * groups & documents, chapters/topics, departments & job letters,
 * exam date sheet, bank challan settings/print. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getSessions, createSession, setCurrentSession, getHolidays, createHoliday,
  getCalendar, getCategories, createCategory, addCategoryMembers,
  getCategoryMembers, getGroups, createGroup, addGroupMembers,
  getGroupMembers, getDocuments, createDocument, getChapters, createChapter,
  getChapter, createTopic, updateTopic, getDepartments, createDepartment,
  getJobLetters, createJobLetter, openJobLetterPdf, getDateSheet,
  createDateSheetEntry, openDateSheetPrint, getChallanSettings,
  putChallanSettings, openChallanPrint,
} from "@/lib/phase8b-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const cardCls = "border rounded bg-white p-4 space-y-3";
const today = () => new Date().toISOString().slice(0, 10);

export default function AcademicSetupPage() {
  const { tl } = useLanguage();
  const { success, error } = useToast();
  const [sessions, setSessions] = useState<any[]>([]);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [calendar, setCalendar] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [chapters, setChapters] = useState<any[]>([]);
  const [chapterDetail, setChapterDetail] = useState<any>(null);
  const [departments, setDepartments] = useState<any[]>([]);
  const [letters, setLetters] = useState<any[]>([]);
  const [dateSheet, setDateSheet] = useState<any[]>([]);
  const [challan, setChallan] = useState<any>({});
  const [members, setMembers] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const [sessionForm, setSessionForm] = useState({
    name: "", start_date: "", end_date: "", weekend_days: "5,6", is_current: true });
  const [holidayForm, setHolidayForm] = useState({
    name: "", start_date: "", end_date: "", holiday_type: "public" });
  const [calRange, setCalRange] = useState({ date_from: today(), date_to: today() });
  const [catForm, setCatForm] = useState({ name: "", student_ids: "" });
  const [grpForm, setGrpForm] = useState({ name: "", group_type: "house", student_ids: "" });
  const [docForm, setDocForm] = useState({
    student_id: "", document_type: "b_form", title: "", expiry_date: "", status: "received" });
  const [chapterForm, setChapterForm] = useState({
    class_name: "", subject: "", chapter_number: "", title: "" });
  const [topicForm, setTopicForm] = useState({ title: "" });
  const [deptForm, setDeptForm] = useState({ name: "", code: "" });
  const [letterForm, setLetterForm] = useState({
    employee_name: "", designation: "", letter_type: "appointment",
    joining_date: "", salary: "", department_id: "" });
  const [dsForm, setDsForm] = useState({
    exam_name: "", class_name: "", section: "", subject: "", exam_date: "",
    start_time: "09:00", end_time: "12:00", room: "", max_marks: "100" });
  const [feeId, setFeeId] = useState("");

  const load = useCallback(async () => {
    try {
      const [s, h, c, g, d, ch, dep, l, ds, chs] = await Promise.all([
        getSessions(), getHolidays(), getCategories(), getGroups(),
        getDocuments({ expiring_within_days: 60 }), getChapters(),
        getDepartments(), getJobLetters(), getDateSheet(), getChallanSettings()]);
      setSessions(s); setHolidays(h); setCategories(c); setGroups(g);
      setDocuments(d); setChapters(ch); setDepartments(dep); setLetters(l);
      setDateSheet(ds); setChallan(chs);
    } catch { error(tl("Could not load academic setup")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { await fn(); success(msg); load(); }
    catch (e: any) { error(e?.message || tl("Action failed")); }
    setBusy(false);
  };
  const ids = (raw: string) =>
    raw.split(",").map((x) => parseInt(x.trim(), 10)).filter((x) => x > 0);
  const field = (label: string, node: React.ReactNode) => (
    <label className="block text-sm">{tl(String(label ?? ""))}{node}</label>);

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Academic Setup")}</h1>

        <section className={cardCls}>
          <h2 className="font-semibold">{tl("Academic Sessions & Holidays")}</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {field(tl("Session name (e.g. 2026-27)"),
              <input className={inputCls} value={sessionForm.name}
                onChange={(e) => setSessionForm({ ...sessionForm, name: e.target.value })} />)}
            {field(tl("Start"), <input type="date" className={inputCls} value={sessionForm.start_date}
              onChange={(e) => setSessionForm({ ...sessionForm, start_date: e.target.value })} />)}
            {field(tl("End"), <input type="date" className={inputCls} value={sessionForm.end_date}
              onChange={(e) => setSessionForm({ ...sessionForm, end_date: e.target.value })} />)}
            {field(tl("Weekend (5,6 = Sat+Sun)"),
              <input className={inputCls} value={sessionForm.weekend_days}
                onChange={(e) => setSessionForm({ ...sessionForm, weekend_days: e.target.value })} />)}
            <div className="flex items-end">
              <Button disabled={busy} onClick={() => run(() => createSession(sessionForm), tl("Session created"))}>
                {tl("Add Session")}</Button></div>
          </div>
          <ul className="text-sm space-y-1">
            {sessions.map((s) => (
              <li key={s.id} className="flex flex-wrap gap-2 items-center">
                <b>{s.name}</b> {s.start_date} → {s.end_date}
                {s.is_current ? <span className="text-emerald-700 font-semibold">{tl("Current")}</span> :
                  <button className="underline min-h-[44px]" onClick={() =>
                    run(() => setCurrentSession(s.id), tl("Current session updated"))}>{tl("Make current")}</button>}
              </li>))}
          </ul>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {field(tl("Holiday name"), <input className={inputCls} value={holidayForm.name}
              onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} />)}
            {field(tl("From"), <input type="date" className={inputCls} value={holidayForm.start_date}
              onChange={(e) => setHolidayForm({ ...holidayForm, start_date: e.target.value })} />)}
            {field(tl("To"), <input type="date" className={inputCls} value={holidayForm.end_date}
              onChange={(e) => setHolidayForm({ ...holidayForm, end_date: e.target.value })} />)}
            {field(tl("Type"), <select className={inputCls} value={holidayForm.holiday_type}
              onChange={(e) => setHolidayForm({ ...holidayForm, holiday_type: e.target.value })}>
              <option value="public">{tl("Public")}</option><option value="school">{tl("School")}</option>
              <option value="vacation">{tl("Vacation")}</option><option value="exam_break">{tl("Exam break")}</option>
            </select>)}
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(() => createHoliday({ ...holidayForm, end_date: holidayForm.end_date || undefined }),
                tl("Holiday added"))}>{tl("Add Holiday")}</Button></div>
          </div>
          <p className="text-sm">{holidays.map((h) =>
            `${h.name} (${h.start_date}${h.end_date !== h.start_date ? " → " + h.end_date : ""})`).join(" · ") || tl("No holidays yet.")}</p>
          <div className="grid sm:grid-cols-3 gap-3">
            {field(tl("Calendar from"), <input type="date" className={inputCls} value={calRange.date_from}
              onChange={(e) => setCalRange({ ...calRange, date_from: e.target.value })} />)}
            {field(tl("Calendar to"), <input type="date" className={inputCls} value={calRange.date_to}
              onChange={(e) => setCalRange({ ...calRange, date_to: e.target.value })} />)}
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(async () => setCalendar(await getCalendar(calRange)), tl("Calendar loaded"))}>
              {tl("Show Calendar")}</Button></div>
          </div>
          {calendar && <p className="text-sm">{tl("School days:")} <b>{calendar.summary.school_days}</b>  {tl("· Weekend:")} {calendar.summary.weekend_days}{' '}{tl("· Holidays:")}{' '}{calendar.summary.holiday_days}</p>}
          {calendar && <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
            {calendar.days.map((d: any) => (
              <div key={d.date} className={`border rounded p-2 ${d.is_holiday ? "bg-amber-50" :
                d.is_weekend ? "bg-slate-100" : "bg-emerald-50"}`}>
                <b>{d.date.slice(5)}</b> {d.weekday.slice(0, 3)}
                {d.holidays?.length ? <div>{d.holidays.join(", ")}</div> :
                  <div>{d.is_school_day ? tl("School day") : tl("Weekend")}</div>}
              </div>))}
          </div>}
        </section>

        <section className={cardCls}>
          <h2 className="font-semibold">{tl("Student Categories, Groups & Documents")}</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            {field(tl("New category (e.g. Orphan, Merit)"), <input className={inputCls} value={catForm.name}
              onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />)}
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(() => createCategory({ name: catForm.name }), tl("Category created"))}>{tl("Add Category")}</Button></div>
          </div>
          <ul className="text-sm space-y-1">{categories.map((c) => (
            <li key={c.id} className="flex flex-wrap gap-2 items-center">
              <b>{c.name}</b> ({c.member_count}{' '}{tl("students)")}<input className="border rounded px-2 py-1 min-h-[44px]" placeholder={tl("Student IDs, comma separated")}
                value={catForm.student_ids}
                onChange={(e) => setCatForm({ ...catForm, student_ids: e.target.value })} />
              <button className="underline min-h-[44px]" onClick={() =>
                run(() => addCategoryMembers(c.id, ids(catForm.student_ids)), tl("Students added"))}>{tl("Add")}</button>
              <button className="underline min-h-[44px]" onClick={() =>
                run(async () => setMembers(await getCategoryMembers(c.id)), tl("Members loaded"))}>{tl("View")}</button>
            </li>))}</ul>
          <div className="grid sm:grid-cols-3 gap-3">
            {field(tl("New group (house / club)"), <input className={inputCls} value={grpForm.name}
              onChange={(e) => setGrpForm({ ...grpForm, name: e.target.value })} />)}
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(() => createGroup({ name: grpForm.name, group_type: grpForm.group_type }),
                tl("Group created"))}>{tl("Add Group")}</Button></div>
          </div>
          <ul className="text-sm space-y-1">{groups.map((g) => (
            <li key={g.id} className="flex flex-wrap gap-2 items-center">
              <b>{g.name}</b> ({g.member_count}{' '}{tl("students)")}<input className="border rounded px-2 py-1 min-h-[44px]" placeholder={tl("Student IDs, comma separated")}
                value={grpForm.student_ids}
                onChange={(e) => setGrpForm({ ...grpForm, student_ids: e.target.value })} />
              <button className="underline min-h-[44px]" onClick={() =>
                run(() => addGroupMembers(g.id, ids(grpForm.student_ids)), tl("Students added"))}>{tl("Add")}</button>
              <button className="underline min-h-[44px]" onClick={() =>
                run(async () => setMembers(await getGroupMembers(g.id)), tl("Members loaded"))}>{tl("View")}</button>
            </li>))}</ul>
          {members.length > 0 && <p className="text-sm">{tl("Members:")} {members.map((m) =>
            `${m.student_name} (${m.class_name})`).join(", ")}</p>}
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {field(tl("Student ID"), <input className={inputCls} value={docForm.student_id}
              onChange={(e) => setDocForm({ ...docForm, student_id: e.target.value })} />)}
            {field(tl("Document type"), <select className={inputCls} value={docForm.document_type}
              onChange={(e) => setDocForm({ ...docForm, document_type: e.target.value })}>
              <option value="b_form">{tl("B-Form")}</option><option value="birth_certificate">{tl("Birth Certificate")}</option>
              <option value="father_cnic">{tl("Father CNIC")}</option><option value="mother_cnic">{tl("Mother CNIC")}</option>
              <option value="photo">{tl("Photo")}</option><option value="previous_result">{tl("Previous Result")}</option>
              <option value="school_leaving">{tl("School Leaving")}</option><option value="other">{tl("Other")}</option>
            </select>)}
            {field(tl("Title"), <input className={inputCls} value={docForm.title}
              onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} />)}
            {field(tl("Expiry date"), <input type="date" className={inputCls} value={docForm.expiry_date}
              onChange={(e) => setDocForm({ ...docForm, expiry_date: e.target.value })} />)}
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(() => createDocument({ ...docForm, student_id: Number(docForm.student_id),
                expiry_date: docForm.expiry_date || undefined }), tl("Document recorded"))}>
              {tl("Record Document")}</Button></div>
          </div>
          <p className="text-sm">{tl("Expiring within 60 days:")} {documents.length ?
            documents.map((d) => `${d.student_name} — ${d.title} (${d.expiry_date})`).join("; ") : tl("none")}</p>
        </section>

        <section className={cardCls}>
          <h2 className="font-semibold">{tl("Chapters & Topics")}</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {field(tl("Class"), <input className={inputCls} value={chapterForm.class_name}
              onChange={(e) => setChapterForm({ ...chapterForm, class_name: e.target.value })} />)}
            {field(tl("Subject"), <input className={inputCls} value={chapterForm.subject}
              onChange={(e) => setChapterForm({ ...chapterForm, subject: e.target.value })} />)}
            {field(tl("Chapter #"), <input className={inputCls} value={chapterForm.chapter_number}
              onChange={(e) => setChapterForm({ ...chapterForm, chapter_number: e.target.value })} />)}
            {field(tl("Chapter title"), <input className={inputCls} value={chapterForm.title}
              onChange={(e) => setChapterForm({ ...chapterForm, title: e.target.value })} />)}
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(() => createChapter({ ...chapterForm,
                chapter_number: chapterForm.chapter_number ? Number(chapterForm.chapter_number) : undefined }),
                tl("Chapter created"))}>{tl("Add Chapter")}</Button></div>
          </div>
          <ul className="text-sm space-y-1">{chapters.map((c) => (
            <li key={c.id}>
              <button className="underline min-h-[44px]" onClick={() =>
                run(async () => setChapterDetail(await getChapter(c.id)), tl("Chapter loaded"))}>
                {c.class_name} · {c.subject}{' '}{tl("· Ch")}{' '}{c.chapter_number ?? "-"}: {c.title}</button>
              {" "}({c.completed_topics}/{c.topic_count}{' '}{tl("topics,")}{' '}{c.progress_percent}%)
            </li>))}</ul>
          {chapterDetail && <div className="space-y-2">
            <p className="text-sm font-semibold">{chapterDetail.title}{' '}{tl("— topics")}</p>
            <ul className="text-sm space-y-1">{(chapterDetail.topics || []).map((t: any) => (
              <li key={t.id} className="flex flex-wrap gap-2 items-center">
                {t.title} <span className="text-slate-500">{tl(String(t.status ?? ""))}</span>
                {t.status !== "completed" && <button className="underline min-h-[44px]" onClick={() =>
                  run(async () => { await updateTopic(t.id, { status: "completed" });
                    setChapterDetail(await getChapter(chapterDetail.id)); }, tl("Topic completed"))}>
                  {tl("Mark completed")}</button>}
              </li>))}</ul>
            <div className="flex gap-2">
              <input className={inputCls} placeholder={tl("New topic title")} value={topicForm.title}
                onChange={(e) => setTopicForm({ title: e.target.value })} />
              <Button disabled={busy} onClick={() => run(async () => {
                await createTopic(chapterDetail.id, { title: topicForm.title });
                setChapterDetail(await getChapter(chapterDetail.id));
              }, tl("Topic added"))}>{tl("Add Topic")}</Button>
            </div>
          </div>}
        </section>

        <section className={cardCls}>
          <h2 className="font-semibold">{tl("Departments & Job Letters")}</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            {field(tl("Department name"), <input className={inputCls} value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} />)}
            {field(tl("Code"), <input className={inputCls} value={deptForm.code}
              onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} />)}
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(() => createDepartment(deptForm), tl("Department created"))}>{tl("Add Department")}</Button></div>
          </div>
          <p className="text-sm">{departments.map((d) =>
            `${d.name}${d.head_name ? tl(" (Head: ") + d.head_name + ")" : ""}`).join(" · ") || tl("No departments yet.")}</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {field(tl("Employee name"), <input className={inputCls} value={letterForm.employee_name}
              onChange={(e) => setLetterForm({ ...letterForm, employee_name: e.target.value })} />)}
            {field(tl("Designation"), <input className={inputCls} value={letterForm.designation}
              onChange={(e) => setLetterForm({ ...letterForm, designation: e.target.value })} />)}
            {field(tl("Letter type"), <select className={inputCls} value={letterForm.letter_type}
              onChange={(e) => setLetterForm({ ...letterForm, letter_type: e.target.value })}>
              <option value="appointment">{tl("Appointment")}</option><option value="offer">{tl("Offer")}</option>
              <option value="experience">{tl("Experience")}</option><option value="confirmation">{tl("Confirmation")}</option>
            </select>)}
            {field(tl("Department"), <select className={inputCls} value={letterForm.department_id}
              onChange={(e) => setLetterForm({ ...letterForm, department_id: e.target.value })}>
              <option value="">—</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>)}
            {field(tl("Joining date"), <input type="date" className={inputCls} value={letterForm.joining_date}
              onChange={(e) => setLetterForm({ ...letterForm, joining_date: e.target.value })} />)}
            {field(tl("Monthly salary (Rs)"), <input className={inputCls} value={letterForm.salary}
              onChange={(e) => setLetterForm({ ...letterForm, salary: e.target.value })} />)}
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(() => createJobLetter({ ...letterForm,
                department_id: letterForm.department_id ? Number(letterForm.department_id) : undefined,
                salary: letterForm.salary ? Number(letterForm.salary) : undefined,
                joining_date: letterForm.joining_date || undefined, status: "issued" }),
                tl("Job letter created"))}>{tl("Create Letter")}</Button></div>
          </div>
          <ul className="text-sm space-y-1">{letters.map((l) => (
            <li key={l.id}>{l.reference_number} · {l.employee_name} · {tl(String(l.designation ?? ""))} · {l.letter_type}
              <button className="underline ml-2 min-h-[44px]" onClick={() =>
                run(() => openJobLetterPdf(l.id), tl("Opening PDF"))}>{tl("PDF")}</button></li>))}</ul>
        </section>

        <section className={cardCls}>
          <h2 className="font-semibold">{tl("Exam Date Sheet")}</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {field(tl("Exam name"), <input className={inputCls} value={dsForm.exam_name}
              onChange={(e) => setDsForm({ ...dsForm, exam_name: e.target.value })} />)}
            {field(tl("Class"), <input className={inputCls} value={dsForm.class_name}
              onChange={(e) => setDsForm({ ...dsForm, class_name: e.target.value })} />)}
            {field(tl("Section"), <input className={inputCls} value={dsForm.section}
              onChange={(e) => setDsForm({ ...dsForm, section: e.target.value })} />)}
            {field(tl("Subject"), <input className={inputCls} value={dsForm.subject}
              onChange={(e) => setDsForm({ ...dsForm, subject: e.target.value })} />)}
            {field(tl("Date"), <input type="date" className={inputCls} value={dsForm.exam_date}
              onChange={(e) => setDsForm({ ...dsForm, exam_date: e.target.value })} />)}
            {field(tl("Start"), <input type="time" className={inputCls} value={dsForm.start_time}
              onChange={(e) => setDsForm({ ...dsForm, start_time: e.target.value })} />)}
            {field(tl("End"), <input type="time" className={inputCls} value={dsForm.end_time}
              onChange={(e) => setDsForm({ ...dsForm, end_time: e.target.value })} />)}
            {field(tl("Room"), <input className={inputCls} value={dsForm.room}
              onChange={(e) => setDsForm({ ...dsForm, room: e.target.value })} />)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => run(() => createDateSheetEntry({
              ...dsForm, section: dsForm.section || undefined,
              max_marks: dsForm.max_marks ? Number(dsForm.max_marks) : undefined }),
              tl("Date sheet entry added"))}>{tl("Add Entry")}</Button>
            <Button disabled={busy} onClick={() => run(() =>
              openDateSheetPrint({ exam_name: dsForm.exam_name || undefined }),
              tl("Opening print view"))}>{tl("Print Date Sheet")}</Button>
          </div>
          <ul className="text-sm space-y-1">{dateSheet.map((r) => (
            <li key={r.id}>{r.exam_date} ({r.weekday}) · {r.class_name}{r.section ? "-" + r.section : ""} ·
              {r.subject} · {r.start_time}-{r.end_time} · {r.room || ""}</li>))}</ul>
        </section>

        <section className={cardCls}>
          <h2 className="font-semibold">{tl("Bank Challan")}</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(["bank_name", "branch_name", "account_title", "account_number", "iban"] as const).map((k) =>
              <React.Fragment key={k}>{field(k.replace(/_/g, " "),
                <input className={inputCls} value={challan[k] || ""}
                  onChange={(e) => setChallan({ ...challan, [k]: e.target.value })} />)}</React.Fragment>)}
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(() => putChallanSettings(challan), tl("Bank details saved"))}>{tl("Save Bank Details")}</Button></div>
          </div>
          <div className="flex flex-wrap gap-2 items-end">
            {field(tl("Fee voucher ID"), <input className={inputCls} value={feeId}
              onChange={(e) => setFeeId(e.target.value)} />)}
            <Button disabled={busy || !feeId} onClick={() =>
              run(() => openChallanPrint(Number(feeId)), tl("Opening challan"))}>
              {tl("Print Challan (Bank / School / Student copies)")}</Button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
