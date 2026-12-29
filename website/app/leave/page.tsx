"use client";

/**
 * Phase 5: Leave Applications (staff/admin).
 * Parents apply from the Parent Portal; the administrator approves or
 * rejects with an optional note. Approving marks Leave in attendance
 * for every date in the range.
 */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useLanguage, TranslationKey } from "@/lib/i18n-context";
import { getLeaveApplications, decideLeaveApplication } from "@/lib/api";

const STATUS_KEYS: Record<string, TranslationKey> = {
  Pending: "pending", Approved: "approved",
  Rejected: "rejected", Cancelled: "cancelled",
};
const FILTERS = ["Pending", "Approved", "Rejected", "Cancelled", ""] as const;

export default function LeavePage() {
  const { success, error } = useToast();
  const { t , tl} = useLanguage();
  const [filter, setFilter] = useState<string>("Pending");
  const [applications, setApplications] = useState<any[]>([]);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setApplications(await getLeaveApplications(filter || undefined));
    } catch { error(tl("Could not load leave applications")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const decide = async (application: any, decision: string) => {
    setBusyId(application.id);
    try {
      const result = await decideLeaveApplication(
        application.id, decision, notes[application.id]);
      success(decision === "Approved"
        ? `${t("leaveApprovedMsg")} (${result.attendance_days_marked ?? 0})`
        : t("leaveRejectedMsg"));
      load();
    } catch { error("Could not save the decision. Administrator role is required."); }
    setBusyId(null);
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{t("leaveApplications")}</h1>

        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button key={f || "all"} type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-2 rounded border min-h-[44px] ${
                filter === f ? "bg-blue-600 text-white" : "bg-white"}`}>
              {f ? t(STATUS_KEYS[f]) : t("allLeave")}
            </button>
          ))}
          <Button variant="outline" onClick={load}>{t("refresh")}</Button>
        </div>

        <div className="space-y-3">
          {applications.map((application) => (
            <div key={application.id} className="border rounded p-4 bg-white">
              <div className="flex flex-wrap justify-between gap-2">
                <strong>{application.student_name}</strong>
                <span>{t(STATUS_KEYS[application.status] || "pending")}</span>
              </div>
              <div className="text-sm text-gray-600 mt-1">
                {application.class_name}
                {application.section ? ` ${application.section}` : ""}
                {" · "}{t("parentName")}: {application.parent_name}
                {" · "}{application.start_date} {t("to")} {application.end_date}
              </div>
              <p className="mt-2" style={{ whiteSpace: "pre-wrap" }}>
                <strong>{t("reason")}:</strong> {application.reason}
              </p>
              {application.admin_note && (
                <p className="mt-1 text-sm">
                  <strong>{t("schoolNote")}:</strong> {application.admin_note}
                </p>
              )}
              {application.status === "Pending" && (
                <div className="mt-3 space-y-2">
                  <input
                    className="block border rounded px-3 py-2 min-h-[44px] w-full"
                    placeholder={t("adminNote")}
                    value={notes[application.id] || ""}
                    onChange={(e) => setNotes({
                      ...notes, [application.id]: e.target.value })} />
                  <div className="flex gap-2">
                    <Button disabled={busyId === application.id}
                      onClick={() => decide(application, "Approved")}>
                      {t("approve")}
                    </Button>
                    <Button variant="outline" disabled={busyId === application.id}
                      onClick={() => decide(application, "Rejected")}>
                      {t("reject")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {!applications.length && (
            <div className="border rounded p-4 bg-white">
              {t("noLeaveApplications")}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
