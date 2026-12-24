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

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px]";
const STATUSES = ["Present", "Absent", "Leave", "Late", "Half Day"];

export default function StaffAttendancePage() {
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
        next[s.staff_id] = s.status || "Present";
      });
      setStatusById(next);
    } catch { error("Could not load staff attendance"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const loadMonth = useCallback(async () => {
    try {
      const data = await getStaffAttendanceMonthly(month);
      setSummary(data.staff || []);
    } catch { error("Could not load monthly summary"); }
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
          status: statusById[s.staff_id] || "Present",
        })),
      });
      success("Staff attendance saved");
      loadDay();
      setMonth(date.slice(0, 7));
      loadMonth();
    } catch (err: any) {
      error(err?.message || "Could not save staff attendance");
    }
    setBusy(false);
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold">Staff Attendance</h1>
          <p className="text-sm text-gray-500">
            Mark daily attendance for teachers and staff, and see the
            monthly summary below.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-sm">Date
            <input type="date" className={inputCls} value={date}
              onChange={(e) => setDate(e.target.value)} />
          </label>
          <Button onClick={save} disabled={busy || !roster.length}>
            Save attendance
          </Button>
          <span className="text-sm text-gray-600">
            Present {counts.Present || 0} · Absent {counts.Absent || 0} ·
            Leave {counts.Leave || 0} · Late {counts.Late || 0} ·
            Half Day {counts["Half Day"] || 0} ·
            Unmarked {counts.Unmarked || 0}
          </span>
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">Staff</th>
              <th className="p-3">Designation</th>
              <th className="p-3">Status</th>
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
                          {status}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {!roster.length && (
                <tr><td className="p-4" colSpan={3}>
                  No active staff found. Add staff in Payroll first.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap gap-3 items-end">
          <h2 className="text-lg font-semibold">Monthly summary</h2>
          <label className="text-sm">Month
            <input type="month" className={inputCls} value={month}
              onChange={(e) => setMonth(e.target.value)} />
          </label>
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">Staff</th>
              <th className="p-3">Present</th>
              <th className="p-3">Absent</th>
              <th className="p-3">Leave</th>
              <th className="p-3">Late</th>
              <th className="p-3">Half Day</th>
              <th className="p-3">Marked days</th>
              <th className="p-3">Attendance %</th>
            </tr></thead>
            <tbody>
              {summary.map((row) => (
                <tr key={row.staff_id} className="border-b">
                  <td className="p-3 font-medium">{row.name}
                    <div className="text-gray-500 font-normal">
                      {row.designation}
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
                  No staff attendance for this month.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
