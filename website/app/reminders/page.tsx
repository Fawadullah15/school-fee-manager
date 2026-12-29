"use client";
/** Phase 8B: fee reminder schedule rules + today's due list with WhatsApp
 * deep-links (staff send from their own WhatsApp, then mark sent). */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getReminderRules, createReminderRule, updateReminderRule,
  deleteReminderRule, seedReminderRules, getRemindersDue, markReminderSent,
  getReminderLog,
} from "@/lib/phase8b-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const rs = (v: any) => `Rs ${Number(v || 0).toLocaleString()}`;

export default function RemindersPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [rules, setRules] = useState<any[]>([]);
  const [due, setDue] = useState<any>(null);
  const [log, setLog] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "", trigger_type: "before_due", offset_days: "3", min_balance: "1" });

  const load = useCallback(async () => {
    try {
      const [r, d, l] = await Promise.all([
        getReminderRules(), getRemindersDue(), getReminderLog()]);
      setRules(Array.isArray(r) ? r : []); setDue(d); setLog(Array.isArray(l) ? l : []);
    } catch { error(tl("Could not load reminders")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">{tl("Fee Reminders")}</h1>
          <Button disabled={busy} onClick={() =>
            run(() => seedReminderRules(), tl("Default schedule ready"))}>
            {tl("Use Default Schedule")}</Button>
        </div>
        <p className="text-sm text-slate-600">{tl("Reminders are sent free from your own WhatsApp: tap “Send on WhatsApp”, press send there, then tap “Mark sent” here.")}</p>

        <section className="border rounded bg-white p-4 space-y-3">
          <h2 className="font-semibold">{tl("Schedule Rules")}</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <label className="block text-sm">{tl("Rule name")} <input className={inputCls} value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="block text-sm">{tl("When")} <select className={inputCls} value={form.trigger_type}
                onChange={(e) => setForm({ ...form, trigger_type: e.target.value })}>
                <option value="before_due">{tl("Before due date")}</option>
                <option value="on_due">{tl("On due date")}</option>
                <option value="after_due">{tl("After due date")}</option>
              </select></label>
            <label className="block text-sm">{tl("Days")} <input type="number" min="0" className={inputCls} value={form.offset_days}
                onChange={(e) => setForm({ ...form, offset_days: e.target.value })} /></label>
            <label className="block text-sm">{tl("Minimum balance (Rs)")} <input type="number" min="0" className={inputCls} value={form.min_balance}
                onChange={(e) => setForm({ ...form, min_balance: e.target.value })} /></label>
            <div className="flex items-end"><Button disabled={busy} onClick={() =>
              run(() => createReminderRule({
                name: form.name, trigger_type: form.trigger_type,
                offset_days: form.trigger_type === "on_due" ? 0 : Number(form.offset_days),
                min_balance: Number(form.min_balance) }), tl("Rule created"))}>
              {tl("Add Rule")}</Button></div>
          </div>
          <ul className="text-sm space-y-1">
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-2 items-center">
                <b>{r.name}</b>
                <span>{r.trigger_type.replace(/_/g, " ")}
                  {r.trigger_type !== "on_due" ? tlf(" ({0} days)", r.offset_days) : ""}</span>
                <span className={r.is_active ? "text-emerald-700" : "text-slate-400"}>
                  {r.is_active ? tl("Active") : tl("Off")}</span>
                <button className="underline min-h-[44px]" onClick={() =>
                  run(() => updateReminderRule(r.id, { is_active: !r.is_active }),
                    tl("Rule updated"))}>{r.is_active ? tl("Turn off") : tl("Turn on")}</button>
                <button className="underline min-h-[44px]" onClick={() =>
                  run(() => deleteReminderRule(r.id), tl("Rule deleted"))}>{tl("Delete")}</button>
              </li>))}
            {!rules.length && <li>{tl("No rules yet — tap “Use Default Schedule”.")}</li>}
          </ul>
        </section>

        <section className="border rounded bg-white p-4 space-y-3">
          <h2 className="font-semibold">
            {tl("Due Today")}{due ? tlf(" — {0} reminder(s), {1}", due.count, rs(due.total_balance)) : ""}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b">
                <th className="py-2">{tl("Student")}</th><th>{tl("Class")}</th><th>{tl("Period")}</th>
                <th>{tl("Due")}</th><th>{tl("Balance")}</th><th>{tl("Rule")}</th><th>{tl("Action")}</th>
              </tr></thead>
              <tbody>
                {(due?.reminders || []).map((r: any) => (
                  <tr key={`${r.rule_id}-${r.monthly_fee_id}`} className="border-b">
                    <td className="py-2">{r.student_name}<br />
                      <small>{r.guardian_phone}{r.phone_valid ? "" : tl(" (invalid number)")}</small></td>
                    <td>{r.class_name}{r.section ? `-${r.section}` : ""}</td>
                    <td>{r.billing_period}</td><td>{r.due_date}</td>
                    <td>{rs(r.balance)}</td><td>{r.rule_name}</td>
                    <td className="space-x-2">
                      {r.whatsapp_url &&
                        <a className="underline inline-flex items-center min-h-[44px]"
                          href={r.whatsapp_url} target="_blank" rel="noreferrer">
                          {tl("Send on WhatsApp")}</a>}
                      <button className="underline min-h-[44px]" disabled={busy}
                        onClick={() => run(() => markReminderSent({
                          rule_id: r.rule_id, monthly_fee_id: r.monthly_fee_id }),
                          tl("Marked sent"))}>{tl("Mark sent")}</button>
                    </td>
                  </tr>))}
                {due && !(due.reminders || []).length &&
                  <tr><td colSpan={7} className="py-3">{tl("No reminders due today.")}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="border rounded bg-white p-4 space-y-2">
          <h2 className="font-semibold">{tl("Recently Sent")}</h2>
          <ul className="text-sm space-y-1">
            {log.slice(0, 20).map((l) => (
              <li key={l.id}>{l.sent_date} · {l.student_name} · {tl(String(l.channel ?? ""))}</li>))}
            {!log.length && <li>{tl("Nothing sent yet.")}</li>}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
