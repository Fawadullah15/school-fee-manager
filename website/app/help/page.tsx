"use client";
/** Phase 7D: Help centre + email templates/queue + backup schedule + API keys. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import {
  seedHelp, getHelpArticles, createHelpArticle, deleteHelpArticle,
  getEmailTemplates, createEmailTemplate, getEmailQueue, queueEmail, markEmailSent,
  getBackupSchedule, updateBackupSchedule, checkBackupDue, markBackupDone,
  getApiKeys, createApiKey, revokeApiKey, getApiDocs,
} from "@/lib/phase7d-api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const TABS = ["Help", "Email", "Backup schedule", "API keys"] as const;

export default function HelpPage() {
  const { success, error } = useToast();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Help");
  const [busy, setBusy] = useState(false);
  const [articles, setArticles] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [article, setArticle] = useState({ title: "", category: "General", body: "" });
  const [templates, setTemplates] = useState<any[]>([]);
  const [queue, setQueue] = useState<any[]>([]);
  const [tpl, setTpl] = useState({ name: "", category: "general", subject: "", body: "" });
  const [mail, setMail] = useState({ template_id: "", to_email: "", to_name: "", amount: "" });
  const [schedule, setSchedule] = useState<any>(null);
  const [due, setDue] = useState<any>(null);
  const [keys, setKeys] = useState<any[]>([]);
  const [keyName, setKeyName] = useState("");
  const [keyScopes, setKeyScopes] = useState<string[]>(["students:read"]);
  const [newKey, setNewKey] = useState("");
  const [docs, setDocs] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      if (tab === "Help") setArticles(await getHelpArticles(debouncedSearch ? { search: debouncedSearch } : undefined));
      if (tab === "Email") {
        const [t, q] = await Promise.all([getEmailTemplates(), getEmailQueue()]);
        setTemplates(t); setQueue(q);
      }
      if (tab === "Backup schedule") {
        const [s, d] = await Promise.all([getBackupSchedule(), checkBackupDue()]);
        setSchedule(s); setDue(d);
      }
      if (tab === "API keys") {
        try { setKeys(await getApiKeys()); } catch { setKeys([]); }
        setDocs(await getApiDocs());
      }
    } catch { error("Could not load"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, debouncedSearch]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { const r = await fn(); success(msg); load(); return r; }
    catch (e: any) { error(e?.message || "Action failed"); }
    finally { setBusy(false); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">Help Centre</h1>
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Button key={t} variant={tab === t ? "primary" : "outline"}
              onClick={() => setTab(t)}>{t}</Button>))}
        </div>

        {tab === "Help" && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 items-end">
              <label className="text-sm flex-1 min-w-[220px]">Search help
                <input className={inputCls} value={search} placeholder="fee, backup, Easypaisa…"
                  onChange={(e) => setSearch(e.target.value)} /></label>
              <Button variant="outline" disabled={busy}
                onClick={() => run(seedHelp, "FAQs ready")}>Seed FAQs</Button>
            </div>
            {articles.map((a) => (
              <details key={a.id} className="border rounded bg-white p-4">
                <summary className="font-semibold cursor-pointer min-h-[44px]">
                  {a.title} <span className="text-sm text-gray-500">({a.category})</span></summary>
                <p className="mt-2 text-sm whitespace-pre-wrap">{a.body}</p>
                <Button variant="outline" disabled={busy} className="mt-2"
                  onClick={() => run(() => deleteHelpArticle(a.id), "Article deleted")}>Delete</Button>
              </details>))}
            {!articles.length && <p className="text-sm text-gray-500">
              No articles yet — tap “Seed FAQs”.</p>}
            <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
              e.preventDefault(); run(() => createHelpArticle(article), "Article added (admin)"); }}>
              <h2 className="font-semibold">Add article (admin)</h2>
              <label className="text-sm">Title<input required className={inputCls} value={article.title}
                onChange={(e) => setArticle({ ...article, title: e.target.value })} /></label>
              <label className="text-sm">Category<input className={inputCls} value={article.category}
                onChange={(e) => setArticle({ ...article, category: e.target.value })} /></label>
              <label className="text-sm">Answer<textarea required className={inputCls} rows={3}
                value={article.body} onChange={(e) => setArticle({ ...article, body: e.target.value })} /></label>
              <Button type="submit" disabled={busy}>Add Article</Button>
            </form>
          </div>)}

        {tab === "Email" && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">No paid email service: queue an email, tap its
              mailto link to send from your own mail app, then mark it sent.
              Templates can use {"{{name}}"} and {"{{amount}}"}.</p>
            <div className="grid md:grid-cols-2 gap-4">
              <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
                e.preventDefault(); run(() => createEmailTemplate(tpl), "Template saved"); }}>
                <h2 className="font-semibold">New template</h2>
                <label className="text-sm">Name<input required className={inputCls} value={tpl.name}
                  onChange={(e) => setTpl({ ...tpl, name: e.target.value })} /></label>
                <label className="text-sm">Subject<input required className={inputCls} value={tpl.subject}
                  onChange={(e) => setTpl({ ...tpl, subject: e.target.value })}
                  placeholder="Fee reminder for {{name}}" /></label>
                <label className="text-sm">Body<textarea required className={inputCls} rows={3} value={tpl.body}
                  onChange={(e) => setTpl({ ...tpl, body: e.target.value })}
                  placeholder="Dear {{name}}, fee Rs {{amount}} is due." /></label>
                <Button type="submit" disabled={busy}>Save Template</Button>
              </form>
              <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
                e.preventDefault();
                run(() => queueEmail({ template_id: mail.template_id ? Number(mail.template_id) : undefined,
                  to_email: mail.to_email, to_name: mail.to_name || undefined,
                  variables: { amount: mail.amount } }), "Email queued"); }}>
                <h2 className="font-semibold">Queue email</h2>
                <label className="text-sm">Template<select required className={inputCls} value={mail.template_id}
                  onChange={(e) => setMail({ ...mail, template_id: e.target.value })}>
                  <option value="">Select…</option>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                <label className="text-sm">To email<input required type="email" className={inputCls}
                  value={mail.to_email} onChange={(e) => setMail({ ...mail, to_email: e.target.value })} /></label>
                <label className="text-sm">To name<input className={inputCls} value={mail.to_name}
                  onChange={(e) => setMail({ ...mail, to_name: e.target.value })} /></label>
                <label className="text-sm">Amount ({"{{amount}}"})<input className={inputCls} value={mail.amount}
                  onChange={(e) => setMail({ ...mail, amount: e.target.value })} /></label>
                <Button type="submit" disabled={busy}>Queue Email</Button>
              </form>
            </div>
            <div className="border rounded bg-white p-4 space-y-2">
              <h2 className="font-semibold">Queue</h2>
              {queue.map((q) => (
                <div key={q.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
                  <span>{q.to_email} — {q.subject} ({q.status})</span>
                  <span className="flex gap-2 items-center">
                    <a className="text-blue-600 underline" href={q.mailto_url}>Open in mail app</a>
                    {q.status !== "sent" && <Button variant="outline" disabled={busy}
                      onClick={() => run(() => markEmailSent(q.id), "Marked sent")}>Mark sent</Button>}
                  </span>
                </div>))}
              {!queue.length && <p className="text-sm text-gray-500">Queue is empty.</p>}
            </div>
          </div>)}

        {tab === "Backup schedule" && schedule && (
          <div className="space-y-4">
            {due && <p className="text-sm">Status: <strong>
              {due.due ? "Backup DUE — run a backup now" : "Not due"}</strong>
              {" "}· Last: {due.last_backup_at || "never"} · Next: {due.next_due_at || "—"}</p>}
            <form className="border rounded bg-white p-4 space-y-2 max-w-lg" onSubmit={(e) => {
              e.preventDefault();
              run(() => updateBackupSchedule({ frequency: schedule.frequency,
                time_of_day: schedule.time_of_day, weekday: schedule.weekday ?? undefined,
                day_of_month: schedule.day_of_month ?? undefined,
                retention_count: schedule.retention_count, is_enabled: schedule.is_enabled }),
                "Schedule saved (admin)"); }}>
              <label className="text-sm">Frequency<select className={inputCls} value={schedule.frequency}
                onChange={(e) => setSchedule({ ...schedule, frequency: e.target.value })}>
                <option value="daily">Daily</option><option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option></select></label>
              <label className="text-sm">Time<input type="time" className={inputCls} value={schedule.time_of_day}
                onChange={(e) => setSchedule({ ...schedule, time_of_day: e.target.value })} /></label>
              <label className="text-sm">Keep last N backups<input type="number" min="1" className={inputCls}
                value={schedule.retention_count}
                onChange={(e) => setSchedule({ ...schedule, retention_count: Number(e.target.value) })} /></label>
              <label className="flex items-center gap-2 text-sm min-h-[44px]">
                <input type="checkbox" checked={schedule.is_enabled}
                  onChange={(e) => setSchedule({ ...schedule, is_enabled: e.target.checked })} />
                Enabled</label>
              <div className="flex gap-2">
                <Button type="submit" disabled={busy}>Save Schedule</Button>
                <Button type="button" variant="outline" disabled={busy}
                  onClick={() => run(markBackupDone, "Backup marked done")}>Mark backup done</Button>
              </div>
            </form>
          </div>)}

        {tab === "API keys" && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">Read-only public API for integrations.
              Keys are shown once; only a hash is stored. Send header
              {" "}<code>X-API-Key: sfm_live_…</code></p>
            {newKey && <div className="border border-amber-400 bg-amber-50 rounded p-3 text-sm break-all">
              Copy this key now (shown once): <strong>{newKey}</strong></div>}
            <form className="border rounded bg-white p-4 space-y-2 max-w-lg" onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const r = await createApiKey({ name: keyName, scopes: keyScopes });
                setNewKey(r.api_key);
              }, "API key created (admin)"); }}>
              <label className="text-sm">Key name<input required className={inputCls} value={keyName}
                onChange={(e) => setKeyName(e.target.value)} placeholder="Website integration" /></label>
              <div className="flex flex-wrap gap-2">
                {["students:read", "fees:read", "payments:read", "attendance:read"].map((s) => (
                  <label key={s} className="flex items-center gap-1 border rounded px-2 py-1 text-sm min-h-[44px]">
                    <input type="checkbox" checked={keyScopes.includes(s)}
                      onChange={(e) => setKeyScopes(e.target.checked
                        ? [...keyScopes, s] : keyScopes.filter((x) => x !== s))} /> {s}
                  </label>))}
              </div>
              <Button type="submit" disabled={busy || !keyScopes.length}>Create Key</Button>
            </form>
            <div className="border rounded bg-white p-4 space-y-2">
              <h2 className="font-semibold">Keys</h2>
              {keys.map((k) => (
                <div key={k.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
                  <span>{k.name} — {k.key_prefix}… ({k.scopes}) {k.is_active ? "" : "· revoked"}</span>
                  {k.is_active && <Button variant="outline" disabled={busy}
                    onClick={() => run(() => revokeApiKey(k.id), "Key revoked")}>Revoke</Button>}
                </div>))}
              {!keys.length && <p className="text-sm text-gray-500">
                No keys (admin only).</p>}
            </div>
            {docs && (
              <div className="border rounded bg-white p-4 text-sm space-y-1">
                <h2 className="font-semibold">{docs.title}</h2>
                <p>{docs.auth}</p>
                {docs.endpoints.map((ep: any) => (
                  <div key={ep.path}><code>{ep.method} {ep.path}</code>
                    {ep.scope ? ` — scope ${ep.scope}` : ""} · {ep.description}</div>))}
              </div>)}
          </div>)}
      </div>
    </AppShell>
  );
}
