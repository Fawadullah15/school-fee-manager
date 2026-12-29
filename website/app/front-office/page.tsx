"use client";
/** Phase 7D: Front-office logs — visitors, calls, postal, complaints. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getFrontOfficeLogs, createFrontOfficeLog, updateFrontOfficeLog, getFrontOfficeSummary,
} from "@/lib/phase7d-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const TYPES = ["visitor", "call", "postal", "complaint"];

export default function FrontOfficePage() {
  const { tl } = useLanguage();
  const { success, error } = useToast();
  const [logs, setLogs] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ log_type: "visitor", name: "", phone: "",
    subject: "", details: "", direction: "in", assigned_to: "" });

  const load = useCallback(async () => {
    try {
      const [l, s] = await Promise.all([
        getFrontOfficeLogs(filter ? { log_type: filter } : undefined),
        getFrontOfficeSummary()]);
      setLogs(l); setSummary(s);
    } catch { error(tl("Could not load front-office logs")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { await fn(); success(msg); load(); }
    catch (e: any) { error(e?.message || tl("Action failed")); }
    setBusy(false);
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Front Office")}</h1>
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[["Today", summary.today], ["Open complaints", summary.open_complaints],
              ["Visitors (open)", summary.by_type?.visitor?.open || 0],
              ["Calls (open)", summary.by_type?.call?.open || 0]].map(([k, v]) => (
              <div key={k as string} className="border rounded p-3 bg-white">
                <div className="text-sm text-gray-500">{k}</div>
                <div className="text-xl font-semibold">{v as any}</div>
              </div>))}
          </div>)}

        <form className="border rounded bg-white p-4 grid sm:grid-cols-2 gap-3"
          onSubmit={(e) => { e.preventDefault();
            run(() => createFrontOfficeLog({ ...form,
              direction: ["call", "postal"].includes(form.log_type) ? form.direction : undefined }),
              tl("Log added")); }}>
          <h2 className="font-semibold sm:col-span-2">{tl("New log entry")}</h2>
          <label className="text-sm">{tl("Type")}<select className={inputCls} value={form.log_type}
            onChange={(e) => setForm({ ...form, log_type: e.target.value })}>
            {TYPES.map((t) => <option key={t} value={t}>{tl(String(t ?? ""))}</option>)}</select></label>
          <label className="text-sm">{tl("Name")}<input required className={inputCls} value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="text-sm">{tl("Phone")}<input className={inputCls} value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <label className="text-sm">{tl("Subject / purpose")}<input className={inputCls} value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value })} /></label>
          <label className="text-sm">{tl("Direction (call/postal)")}<select className={inputCls}
            value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })}>
            <option value="in">{tl("In")}</option><option value="out">{tl("Out")}</option></select></label>
          <label className="text-sm">{tl("Assigned to")}<input className={inputCls} value={form.assigned_to}
            onChange={(e) => setForm({ ...form, assigned_to: e.target.value })} /></label>
          <label className="text-sm sm:col-span-2">{tl("Details")}<textarea className={inputCls} rows={2}
            value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} /></label>
          <div><Button type="submit" disabled={busy}>{tl("Add Log")}</Button></div>
        </form>

        <div className="flex flex-wrap gap-2">
          {["", ...TYPES].map((t) => (
            <Button key={t || "all"} variant={filter === t ? "primary" : "outline"}
              onClick={() => setFilter(t)}>{t || tl("All")}</Button>))}
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">{tl("Date")}</th><th className="p-3">{tl("Type")}</th><th className="p-3">{tl("Name")}</th>
              <th className="p-3">{tl("Subject")}</th><th className="p-3">{tl("Phone")}</th>
              <th className="p-3">{tl("Status")}</th><th className="p-3">{tl("Action")}</th>
            </tr></thead>
            <tbody>{logs.map((l) => (
              <tr key={l.id} className="border-b">
                <td className="p-3">{l.log_date}</td><td className="p-3">{l.log_type}</td>
                <td className="p-3">{l.name}</td><td className="p-3">{l.subject}</td>
                <td className="p-3">{l.phone}</td><td className="p-3">{l.status}</td>
                <td className="p-3">{l.status !== "resolved" && l.status !== "closed" && (
                  <Button variant="outline" disabled={busy}
                    onClick={() => run(() => updateFrontOfficeLog(l.id, { status: "resolved" }),
                      tl("Marked resolved"))}>{tl("Resolve")}</Button>)}</td>
              </tr>))}</tbody>
          </table>
          {!logs.length && <p className="p-4 text-sm text-gray-500">{tl("No logs yet.")}</p>}
        </div>
      </div>
    </AppShell>
  );
}
