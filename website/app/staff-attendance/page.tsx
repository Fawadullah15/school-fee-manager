"use client";

/**
 * Phase 6B: Staff Attendance.
 * Daily mark for every active staff member (from Staff/Payroll), plus a
 * monthly summary. Late counts as attended, Half Day as half a day.
 */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getStaffAttendanceDay, getStaffAttendanceMonthly, markStaffAttendance,
} from "@/lib/phase6b-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px]";
const STATUSES = ["Present", "Absent", "Leave", "Late", "Half Day"];

export default function StaffAttendancePage() {
  const { tl } = useLanguage();
  const { success, error } = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [roster, setRoster] = useState<any[]>([]);
  const [counts, setCounts] = useState<any>({});
  const [statusById, setStatusById] = useState<Record<number, string>>({});
  const [summary, setSummary] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const loadDay = useCallback(async () => {
    try {
      const data = await getStaffAttendanceDay(date);
      setRoster(data.staff || []);
      setCounts(data.counts || {});
      const next: Record<number, string> = {};
      (data.staff || []).forEach((s: any) => {
        next[s.staff_id] = s.status || tl("Present");
      });
      setStatusById(next);
    } catch { error(tl("Could not load staff attendance")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const loadMonth = useCallback(async () => {
    try {
      const data = await getStaffAttendanceMonthly(month);
      setSummary(data.staff || []);
    } catch { error(tl("Could not load monthly summary")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  useEffect(() => { loadDay(); }, [loadDay]);
  useEffect(() => { loadMonth(); }, [loadMonth]);

  const save = async () => {
    setBusy(true);
    try {
      await markStaffAttendance({
        attendance_date: date,
        entries: roster.map((s) => ({
          staff_id: s.staff_id,
          status: statusById[s.staff_id] || tl("Present"),
        })),
      });
      success(tl("Staff attendance saved"));
      loadDay();
      setMonth(date.slice(0, 7));
      loadMonth();
    } catch (err: any) {
      error(err?.message || tl("Could not save staff attendance"));
    }
    setBusy(false);
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold">{tl("Staff Attendance")}</h1>
          <p className="text-sm text-gray-500">{tl("Mark daily attendance for teachers and staff, and see the monthly summary below.")}</p>
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-sm">{tl("Date")} <input type="date" className={inputCls} value={date}
              onChange={(e) => setDate(e.target.value)} />
          </label>
          <Button onClick={save} disabled={busy || !roster.length}>
            {tl("Save attendance")} </Button>
          <span className="text-sm text-gray-600">
            {tl("Present")} {counts.Present || 0}  {tl("· Absent")} {counts.Absent || 0}  {tl("· Leave")} {counts.Leave || 0}  {tl("· Late")} {counts.Late || 0}  {tl("· Half Day")} {counts["Half Day"] || 0}{' '}{tl("· Unmarked")}{' '}{counts.Unmarked || 0}
          </span>
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">{tl("Staff")}</th>
              <th className="p-3">{tl("Designation")}</th>
              <th className="p-3">{tl("Status")}</th>
            </tr></thead>
            <tbody>
              {roster.map((member) => (
                <tr key={member.staff_id} className="border-b">
                  <td className="p-3 font-medium">{member.name}</td>
                  <td className="p-3">{member.designation}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1">
                      {STATUSES.map((status) => (
                        <button key={status} type="button"
                          className={
                            "px-3 py-2 border rounded min-h-[44px] " +
                            (statusById[member.staff_id] === status
                              ? "bg-blue-700 text-white border-blue-700"
                              : "bg-white")
                          }
                          onClick={() => setStatusById({
                            ...statusById, [member.staff_id]: status,
                          })}>
                          {tl(String(status ?? ""))}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {!roster.length && (
                <tr><td className="p-4" colSpan={3}>{tl("No active staff found. Add staff in Payroll first.")}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          <h2 className="text-lg font-semibold">{tl("Monthly summary")}</h2>
          <label className="text-sm">{tl("Month")} <input type="month" className={inputCls} value={month}
              onChange={(e) => setMonth(e.target.value)} />
          </label>
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">{tl("Staff")}</th>
              <th className="p-3">{tl("Present")}</th>
              <th className="p-3">{tl("Absent")}</th>
              <th className="p-3">{tl("Leave")}</th>
              <th className="p-3">{tl("Late")}</th>
              <th className="p-3">{tl("Half Day")}</th>
              <th className="p-3">{tl("Marked days")}</th>
              <th className="p-3">{tl("Attendance %")}</th>
            </tr></thead>
            <tbody>
              {summary.map((row) => (
                <tr key={row.staff_id} className="border-b">
                  <td className="p-3 font-medium">{row.name}
                    <div className="text-gray-500 font-normal">
                      {tl(String(row.designation ?? ""))}
                    </div>
                  </td>
                  <td className="p-3">{row.present}</td>
                  <td className="p-3">{row.absent}</td>
                  <td className="p-3">{row.leave}</td>
                  <td className="p-3">{row.late}</td>
                  <td className="p-3">{row.half_day}</td>
                  <td className="p-3">{row.marked_days}</td>
                  <td className="p-3">
                    {row.attendance_percentage == null
                      ? "—" : `${row.attendance_percentage}%`}
                  </td>
                </tr>
              ))}
              {!summary.length && (
                <tr><td className="p-4" colSpan={8}>
                  {tl("No staff attendance for this month.")} </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
