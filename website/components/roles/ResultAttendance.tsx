"use client";
/** Shared result/attendance cards for Student + Parent shells. */
import React from "react";
import { Award, CalendarCheck2 } from "lucide-react";
import { Rec, fmtDate } from "@/lib/role-api";
import { roleT } from "@/lib/role-i18n";
import { RoleComingSoon, RoleEmpty, RoleStat, StatusChip } from "@/components/roles/RoleShell";

type T = ReturnType<typeof roleT>;

export function ResultsCard({ results, t }: { results: Rec[]; t: T }) {
  return (
    <section className="role-card">
      <h2>{t("results")}</h2>
      {results.length === 0 ? (
        <RoleEmpty icon={Award} title={t("noResults")} body={t("noResultsBody")} />
      ) : (
        results.map((term) => {
          let got = 0, total = 0;
          (term.subjects || []).forEach((s: Rec) => {
            if (!s.is_absent && s.marks_obtained != null) {
              got += Number(s.marks_obtained);
              total += Number(s.total_marks || 0);
            }
          });
          const pct = total ? Math.round((got / total) * 100) : null;
          return (
            <div key={term.term_id ?? term.term_name} style={{ marginBottom: "1.25rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem", flexWrap: "wrap" }}>
                <h3>{term.term_name}{term.academic_year ? ` (${term.academic_year})` : ""}</h3>
                {pct != null && <span className="role-chip role-chip--lavender">{got} / {total} · {pct}%</span>}
              </div>
              {pct != null && (
                <div className="role-progress" aria-hidden="true">
                  <div style={{ width: `${pct}%` }} />
                </div>
              )}
              {(term.subjects || []).map((s: Rec, i: number) => (
                <div className="role-row" key={i}>
                  <div className="role-row-main">
                    <div className="role-row-title">{s.subject}</div>
                    {s.remarks && <div className="role-row-sub">{s.remarks}</div>}
                  </div>
                  {s.is_absent ? (
                    <StatusChip status="Absent" />
                  ) : (
                    <strong>{s.marks_obtained ?? "—"} / {s.total_marks}</strong>
                  )}
                </div>
              ))}
            </div>
          );
        })
      )}
    </section>
  );
}

export function AttendanceCard({ attendance, t }: { attendance: Rec | null; t: T }) {
  if (!attendance) {
    return (
      <section className="role-card">
        <h2>{t("attendanceSummary")}</h2>
        <RoleComingSoon icon={CalendarCheck2} />
      </section>
    );
  }
  const total = attendance.total ?? attendance.marked_days ?? 0;
  const days: Rec[] = attendance.days ?? attendance.records ?? [];
  const pct = attendance.percent ?? attendance.attendance_percentage ??
    (total ? Math.round(((attendance.present || 0) / total) * 100) : 0);
  return (
    <>
      <div className="role-grid">
        <RoleStat icon={CalendarCheck2} tone="green" value={`${pct}%`} label={t("attendancePercent")} />
        <RoleStat icon={CalendarCheck2} tone="blue" value={attendance.present ?? 0} label={t("presentDays")} />
        <RoleStat icon={CalendarCheck2} tone="pink" value={attendance.absent ?? 0} label={t("absentDays")} />
        <RoleStat icon={CalendarCheck2} tone="amber" value={attendance.leave ?? 0} label={t("leaveDays")} />
      </div>
      <section className="role-card">
        <h2>{t("recentDays")}</h2>
        {!days.length ? (
          <RoleEmpty icon={CalendarCheck2} title={t("noAttendance")} body={t("noAttendanceBody")} />
        ) : (
          days.map((d: Rec, i: number) => (
            <div className="role-row" key={i}>
              <div className="role-row-main">
                <div className="role-row-title">{fmtDate(d.date)}</div>
              </div>
              <StatusChip status={d.status} />
            </div>
          ))
        )}
      </section>
    </>
  );
}

