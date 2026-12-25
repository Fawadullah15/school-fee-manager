"use client";
/** Phase 8A: Notifications centre + homework submissions/evaluation +
 * birthday alerts + PWA push (subscription storage, payload preview;
 * no paid sending -- see lib/phase8a-api.ts for free push limits). */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import { ListSkeleton, PageSkeleton } from "@/components/ui/LoadingState";
import {
  getInbox, getUnreadCount, markNotificationRead,
  markAllNotificationsRead, createNotification, generateFeeAlerts,
  generateAbsenceAlerts, generateExamAlerts, listSubmissions,
  evaluateSubmission, homeworkReport, getBirthdays,
  generateBirthdayNotices, setStaffBirthday, getVapidPublicKey,
  myPushSubscriptions, deletePushSubscription, previewPushPayload,
  enablePushNotifications,
} from "@/lib/phase8a-api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const TABS = ["Notifications", "Homework", "Birthdays", "Push"] as const;

export default function NotificationsPage() {
  const { success, error } = useToast();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Notifications");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [inbox, setInbox] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [note, setNote] = useState({
    audience: "all", title: "", body: "", class_name: "", category: "notice",
  });
  const [subs, setSubs] = useState<any[]>([]);
  const [marks, setMarks] = useState<Record<number, any>>({});
  const [reportId, setReportId] = useState("");
  const [report, setReport] = useState<any>(null);
  const [birthdays, setBirthdays] = useState<any>(null);
  const [staffBday, setStaffBday] = useState({ staff_id: "", date_of_birth: "" });
  const [vapid, setVapid] = useState<any>(null);
  const [pushSubs, setPushSubs] = useState<any[]>([]);
  const [previewId, setPreviewId] = useState("");
  const [preview, setPreview] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "Notifications") {
        const [items, count] = await Promise.all([
          getInbox("staff"), getUnreadCount("staff")]);
        setInbox(items); setUnread(count.unread || 0);
      }
      if (tab === "Homework") setSubs(await listSubmissions());
      if (tab === "Birthdays") setBirthdays(await getBirthdays({ days: 30 }));
      if (tab === "Push") {
        setVapid(await getVapidPublicKey());
        setPushSubs(await myPushSubscriptions().catch(() => []));
      }
    } catch { error("Could not load"); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  // Optimistic mark-read: update instantly, roll back on error.
  const markReadOptimistic = async (id: number) => {
    const prevInbox = inbox; const prevUnread = unread;
    setInbox((items) => items.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    setUnread((c) => Math.max(0, c - 1));
    try { await markNotificationRead("staff", id); success("Marked read"); }
    catch (e: any) { setInbox(prevInbox); setUnread(prevUnread); error(e?.message || "Could not mark read"); }
  };
  const markAllReadOptimistic = async () => {
    const prevInbox = inbox; const prevUnread = unread;
    setInbox((items) => items.map((n) => ({ ...n, is_read: true })));
    setUnread(0);
    try { await markAllNotificationsRead("staff"); success("All marked read"); }
    catch (e: any) { setInbox(prevInbox); setUnread(prevUnread); error(e?.message || "Could not mark all read"); }
  };

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { const r = await fn(); success(msg); load(); return r; }
    catch (e: any) { error(e?.message || "Action failed"); }
    finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">
          Notifications Centre{unread ? ` (${unread} unread)` : ""}
        </h1>
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Button key={t} variant={tab === t ? "primary" : "outline"}
              onClick={() => setTab(t)}>{t}</Button>))}
        </div>

        {tab === "Notifications" && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy || !unread}
                onClick={markAllReadOptimistic}>Mark all read</Button>
              <Button variant="outline" disabled={busy}
                onClick={() => run(() => generateFeeAlerts(),
                  "Fee alerts generated")}>Generate fee alerts</Button>
              <Button variant="outline" disabled={busy}
                onClick={() => run(() => generateAbsenceAlerts(),
                  "Absence alerts generated")}>Generate absence alerts</Button>
              <Button variant="outline" disabled={busy}
                onClick={() => run(() => generateExamAlerts(),
                  "Exam alerts generated")}>Generate exam alerts</Button>
            </div>
            <form className="border rounded bg-white p-4 grid gap-3 sm:grid-cols-2"
              onSubmit={(e) => { e.preventDefault();
                run(() => createNotification({
                  ...note, class_name: note.class_name || undefined,
                }), "Notification sent in-app"); }}>
              <label className="text-sm">Audience
                <select className={inputCls} value={note.audience}
                  onChange={(e) => setNote({ ...note, audience: e.target.value })}>
                  {["all", "staff", "parent", "student", "teacher"].map((a) =>
                    <option key={a} value={a}>{a}</option>)}
                </select></label>
              <label className="text-sm">Class (optional)
                <input className={inputCls} value={note.class_name}
                  placeholder="e.g. Class 5"
                  onChange={(e) => setNote({ ...note, class_name: e.target.value })} /></label>
              <label className="text-sm sm:col-span-2">Title
                <input className={inputCls} required value={note.title}
                  onChange={(e) => setNote({ ...note, title: e.target.value })} /></label>
              <label className="text-sm sm:col-span-2">Message
                <textarea className={inputCls} value={note.body}
                  onChange={(e) => setNote({ ...note, body: e.target.value })} /></label>
              <Button type="submit" disabled={busy}>Send in-app notification</Button>
            </form>
            {inbox.map((n) => (
              <div key={n.id}
                className={`border rounded p-4 ${n.is_read ? "bg-white" : "bg-blue-50"}`}>
                <p className="font-semibold">{n.title}
                  <span className="ml-2 text-xs text-gray-500">
                    {n.category} · {n.audience}
                    {n.class_name ? ` · ${n.class_name}` : ""}</span></p>
                {n.body && <p className="text-sm mt-1 whitespace-pre-wrap">{n.body}</p>}
                {!n.is_read && (
                  <Button variant="outline" className="mt-2"
                    onClick={() => markReadOptimistic(n.id)}>Mark read</Button>)}
              </div>))}
            {loading && !inbox.length ? <ListSkeleton rows={4} label="Loading notifications" /> : !inbox.length && <EmptyState title="No notifications yet" description="Send an in-app notification using the form above, or generate fee, absence or exam alerts." />}
          </div>
        )}

        {tab === "Homework" && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 items-end">
              <label className="text-sm">Homework entry ID for class report
                <input className={inputCls} inputMode="numeric" value={reportId}
                  onChange={(e) => setReportId(e.target.value)} /></label>
              <Button variant="outline" disabled={busy || !reportId}
                onClick={() => run(async () => setReport(
                  await homeworkReport({ homework_entry_id: reportId })),
                  "Report loaded")}>Class report</Button>
            </div>
            {report && (
              <div className="border rounded bg-white p-4 text-sm">
                <p className="font-semibold">
                  {report.subject} · {report.class_name}
                  {report.section ? ` ${report.section}` : ""}</p>
                <p>Submitted {report.submitted}/{report.total_students} ·
                  Missing {report.missing} · Evaluated {report.evaluated} ·
                  Late {report.late}
                  {report.average_marks != null
                    ? ` · Average ${report.average_marks}` : ""}</p>
                <ul className="mt-2 space-y-1">
                  {(report.students || []).map((s: any) => (
                    <li key={s.student_id}>{s.student_name}: {s.submission_status}
                      {s.marks_obtained != null
                        ? ` (${s.marks_obtained}/${s.total_marks})` : ""}</li>))}
                </ul>
              </div>)}
            {subs.map((s) => {
              const m = marks[s.id] || {};
              return (
                <div key={s.id} className="border rounded bg-white p-4 space-y-2">
                  <p className="font-semibold">{s.student_name} — {s.subject}
                    <span className="ml-2 text-xs text-gray-500">
                      {s.class_name} · {s.status}
                      {s.is_late ? " · late" : ""} · attempt {s.attempt_count}
                    </span></p>
                  {s.submission_text && (
                    <p className="text-sm whitespace-pre-wrap">{s.submission_text}</p>)}
                  {s.file_url && (
                    <a className="text-sm text-blue-700 underline" href={s.file_url}
                      target="_blank" rel="noreferrer">
                      {s.file_name || "Submitted file"}</a>)}
                  {s.status === "evaluated" && (
                    <p className="text-sm">Marks: {s.marks_obtained}/{s.total_marks}
                      {s.remarks ? ` — ${s.remarks}` : ""}</p>)}
                  <div className="flex flex-wrap gap-2 items-end">
                    <label className="text-sm">Marks
                      <input className={inputCls} inputMode="decimal"
                        value={m.marks_obtained || ""}
                        onChange={(e) => setMarks({ ...marks,
                          [s.id]: { ...m, marks_obtained: e.target.value } })} /></label>
                    <label className="text-sm">Out of
                      <input className={inputCls} inputMode="decimal"
                        value={m.total_marks || ""}
                        onChange={(e) => setMarks({ ...marks,
                          [s.id]: { ...m, total_marks: e.target.value } })} /></label>
                    <label className="text-sm flex-1 min-w-[180px]">Remarks
                      <input className={inputCls} value={m.remarks || ""}
                        onChange={(e) => setMarks({ ...marks,
                          [s.id]: { ...m, remarks: e.target.value } })} /></label>
                    <Button disabled={busy}
                      onClick={() => run(() => evaluateSubmission(s.id, {
                        status: "evaluated",
                        marks_obtained: Number(m.marks_obtained),
                        total_marks: Number(m.total_marks),
                        remarks: m.remarks || undefined,
                      }), "Evaluated")}>Evaluate</Button>
                    <Button variant="outline" disabled={busy}
                      onClick={() => run(() => evaluateSubmission(s.id, {
                        status: "returned", remarks: m.remarks || undefined,
                      }), "Returned for resubmission")}>Return</Button>
                  </div>
                </div>);
            })}
            {!subs.length && (
              <p className="text-sm text-gray-500">
                No homework submissions yet. Parents and students submit from
                their portals.</p>)}
          </div>
        )}

        {tab === "Birthdays" && birthdays && (
          <div className="space-y-4">
            <Button disabled={busy}
              onClick={() => run(() => generateBirthdayNotices(),
                "Birthday notices generated")}>
              Generate today&apos;s birthday notices</Button>
            <div className="border rounded bg-white p-4">
              <h2 className="font-semibold">Today</h2>
              {(birthdays.today || []).map((b: any, i: number) => (
                <p key={i} className="text-sm mt-1">🎂 {b.name} ({b.person_type}
                  {b.class_name ? `, ${b.class_name}` : ""}
                  {b.turning_age ? `, turning ${b.turning_age}` : ""})</p>))}
              {!birthdays.today?.length && (
                <p className="text-sm text-gray-500 mt-1">No birthdays today.</p>)}
              <h2 className="font-semibold mt-4">Next 30 days</h2>
              {(birthdays.upcoming || []).map((b: any, i: number) => (
                <p key={i} className="text-sm mt-1">{b.name} — in {b.days_until}
                  {" "}day(s), {b.occurrence_date}</p>))}
            </div>
            <form className="border rounded bg-white p-4 flex flex-wrap gap-3 items-end"
              onSubmit={(e) => { e.preventDefault();
                run(() => setStaffBirthday(Number(staffBday.staff_id), {
                  date_of_birth: staffBday.date_of_birth,
                }), "Staff birthday saved"); }}>
              <label className="text-sm">Staff member ID
                <input className={inputCls} required inputMode="numeric"
                  value={staffBday.staff_id}
                  onChange={(e) => setStaffBday(
                    { ...staffBday, staff_id: e.target.value })} /></label>
              <label className="text-sm">Date of birth
                <input className={inputCls} required type="date"
                  value={staffBday.date_of_birth}
                  onChange={(e) => setStaffBday(
                    { ...staffBday, date_of_birth: e.target.value })} /></label>
              <Button type="submit" disabled={busy}>Save staff birthday</Button>
            </form>
          </div>
        )}

        {tab === "Push" && (
          <div className="space-y-4">
            <div className="border rounded bg-white p-4 text-sm space-y-2">
              <p className="font-semibold">Free PWA push — status</p>
              <p>{vapid?.configured
                ? "VAPID public key is configured."
                : "VAPID keys are not configured yet. Push sending is not "
                  + "wired; subscriptions are stored and payloads previewed. "
                  + "In-app notifications above always work."}</p>
              <p>{vapid?.free_push_limits?.cost}</p>
              <ul className="list-disc pl-5">
                {(vapid?.free_push_limits?.limits || []).map((l: string) => (
                  <li key={l}>{l}</li>))}
              </ul>
              <Button disabled={busy} onClick={() => run(async () => {
                const r = await enablePushNotifications("staff");
                if (!r.ok) throw new Error(r.message);
                return r;
              }, "This device subscribed")}>Enable push on this device</Button>
            </div>
            {pushSubs.map((s) => (
              <div key={s.id} className="border rounded bg-white p-4 text-sm">
                <p>{s.endpoint_host} · {s.is_active ? "active" : "inactive"}</p>
                <p className="text-gray-500">{s.user_agent || ""}</p>
                <Button variant="outline" disabled={busy} className="mt-2"
                  onClick={() => run(() => deletePushSubscription(s.id),
                    "Subscription removed")}>Remove</Button>
              </div>))}
            <div className="flex flex-wrap gap-2 items-end">
              <label className="text-sm">Notification ID for payload preview
                <input className={inputCls} inputMode="numeric" value={previewId}
                  onChange={(e) => setPreviewId(e.target.value)} /></label>
              <Button variant="outline" disabled={busy || !previewId}
                onClick={() => run(async () => setPreview(
                  await previewPushPayload(Number(previewId))),
                  "Preview ready (nothing sent)")}>Preview payload</Button>
            </div>
            {preview && (
              <pre className="border rounded bg-white p-4 text-xs overflow-x-auto">
                {JSON.stringify(preview, null, 2)}</pre>)}
          </div>
        )}
      </div>
    </AppShell>
  );
}
