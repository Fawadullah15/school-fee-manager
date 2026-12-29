"use client";
/** Phase 7D: Chart of accounts, journal, trial balance, income statement, balance sheet. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  seedChart, getChart, createAccount, getJournal, createJournal, voidJournal,
  getTrialBalance, getIncomeStatement, getBalanceSheet,
} from "@/lib/phase7d-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const rs = (v: any) => `Rs ${Number(v || 0).toLocaleString()}`;

export default function AccountsPage() {
  const { tl } = useLanguage();
  const { success, error } = useToast();
  const [chart, setChart] = useState<any[]>([]);
  const [journal, setJournal] = useState<any[]>([]);
  const [tb, setTb] = useState<any>(null);
  const [inc, setInc] = useState<any>(null);
  const [bs, setBs] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [acct, setAcct] = useState({ code: "", name: "", account_type: "asset", opening_balance: 0 });
  const [entry, setEntry] = useState({ entry_date: "", description: "", debit_account: "", credit_account: "", amount: 0 });

  const load = useCallback(async () => {
    try {
      const [c, j, t, i, b] = await Promise.all([
        getChart(), getJournal(), getTrialBalance(), getIncomeStatement(), getBalanceSheet()]);
      setChart(c); setJournal(j); setTb(t); setInc(i); setBs(b);
    } catch { error(tl("Could not load accounts")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { await fn(); success(msg); load(); }
    catch (e: any) { error(e?.message || tl("Action failed")); }
    setBusy(false);
  };

  const statement = (title: string, rows: any[], totalLabel: string, total: any) => (
    <div className="border rounded bg-white p-4">
      <h2 className="font-semibold mb-2">{title}</h2>
      {rows?.filter((r) => r.balance).map((r) => (
        <div key={r.id} className="flex justify-between py-1 text-sm">
          <span>{r.code} {r.name}</span><span>{rs(r.balance)}</span>
        </div>))}
      <div className="flex justify-between border-t mt-2 pt-2 font-semibold">
        <span>{totalLabel}</span><span>{rs(total)}</span>
      </div>
    </div>
  );

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">{tl("Accounts")}</h1>
          <Button variant="outline" disabled={busy}
            onClick={() => run(seedChart, tl("Default chart ready"))}>{tl("Seed default chart")}</Button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[["Total income", inc?.total_income], ["Total expenses", inc?.total_expenses],
            ["Net profit", inc?.net_profit], ["Total assets", bs?.total_assets]].map(([k, v]) => (
            <div key={k as string} className="border rounded p-3 bg-white">
              <div className="text-sm text-gray-500">{k}</div>
              <div className="text-xl font-semibold">{rs(v)}</div>
            </div>))}
        </div>
        {bs && <p className="text-sm">{tl("Balance sheet: assets")} {rs(bs.total_assets)}{' '}{tl("= liabilities + equity + retained")}{' '}{rs(bs.total_liabilities_and_equity)} —{" "}
          <strong>{bs.balanced ? tl("Balanced ✓") : tl("NOT balanced")}</strong>
          {tb && <>{' '}{tl("· Trial balance debits")}{' '}{rs(tb.total_debits)}{' '}{tl("/ credits")}{' '}{rs(tb.total_credits)}
            {" "}({tb.balanced ? tl("balanced ✓") : tl("not balanced")})</>}</p>}

        <div className="grid md:grid-cols-2 gap-4">
          <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
            e.preventDefault();
            run(() => createAccount(acct), tl("Account added"));
          }}>
            <h2 className="font-semibold">{tl("Add account")}</h2>
            <label className="text-sm">{tl("Code")}<input required className={inputCls} value={acct.code}
              onChange={(e) => setAcct({ ...acct, code: e.target.value })} placeholder="1000" /></label>
            <label className="text-sm">{tl("Name")}<input required className={inputCls} value={acct.name}
              onChange={(e) => setAcct({ ...acct, name: e.target.value })} /></label>
            <label className="text-sm">{tl("Type")}<select className={inputCls} value={acct.account_type}
              onChange={(e) => setAcct({ ...acct, account_type: e.target.value })}>
              {["asset", "liability", "equity", "income", "expense"].map((t) =>
                <option key={t} value={t}>{tl(String(t ?? ""))}</option>)}</select></label>
            <label className="text-sm">{tl("Opening balance")}<input type="number" className={inputCls}
              value={acct.opening_balance}
              onChange={(e) => setAcct({ ...acct, opening_balance: Number(e.target.value) })} /></label>
            <Button type="submit" disabled={busy}>{tl("Add Account")}</Button>
          </form>

          <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
            e.preventDefault();
            run(() => createJournal({
              entry_date: entry.entry_date || undefined, description: entry.description,
              lines: [{ account_id: Number(entry.debit_account), debit: entry.amount },
                      { account_id: Number(entry.credit_account), credit: entry.amount }],
            }), tl("Journal entry posted"));
          }}>
            <h2 className="font-semibold">{tl("New journal entry (double-entry)")}</h2>
            <label className="text-sm">{tl("Date")}<input type="date" className={inputCls} value={entry.entry_date}
              onChange={(e) => setEntry({ ...entry, entry_date: e.target.value })} /></label>
            <label className="text-sm">{tl("Description")}<input required className={inputCls} value={entry.description}
              onChange={(e) => setEntry({ ...entry, description: e.target.value })}
              placeholder={tl("Fee received in cash")} /></label>
            <label className="text-sm">{tl("Debit account")}<select required className={inputCls}
              value={entry.debit_account} onChange={(e) => setEntry({ ...entry, debit_account: e.target.value })}>
              <option value="">{tl("Select…")}</option>
              {chart.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></label>
            <label className="text-sm">{tl("Credit account")}<select required className={inputCls}
              value={entry.credit_account} onChange={(e) => setEntry({ ...entry, credit_account: e.target.value })}>
              <option value="">{tl("Select…")}</option>
              {chart.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select></label>
            <label className="text-sm">{tl("Amount (Rs)")}<input required type="number" min="1" className={inputCls}
              value={entry.amount} onChange={(e) => setEntry({ ...entry, amount: Number(e.target.value) })} /></label>
            <Button type="submit" disabled={busy}>{tl("Post Entry")}</Button>
          </form>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {inc && statement(tl("Income"), inc.income, tl("Total income"), inc.total_income)}
          {inc && statement(tl("Expenses"), inc.expenses, tl("Total expenses"), inc.total_expenses)}
          {bs && statement(tl("Balance Sheet — Assets"), bs.assets, tl("Total assets"), bs.total_assets)}
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <h2 className="font-semibold p-4 pb-0">{tl("Chart of accounts")}</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">{tl("Code")}</th><th className="p-3">{tl("Name")}</th><th className="p-3">{tl("Type")}</th>
              <th className="p-3">{tl("Debit")}</th><th className="p-3">{tl("Credit")}</th><th className="p-3">{tl("Balance")}</th>
            </tr></thead>
            <tbody>{chart.map((a) => (
              <tr key={a.id} className="border-b">
                <td className="p-3">{a.code}</td><td className="p-3">{a.name}</td>
                <td className="p-3">{a.account_type}</td><td className="p-3">{rs(a.debit_total)}</td>
                <td className="p-3">{rs(a.credit_total)}</td><td className="p-3">{rs(a.balance)}</td>
              </tr>))}</tbody>
          </table>
        </div>

        <div className="border rounded bg-white p-4 space-y-2">
          <h2 className="font-semibold">{tl("Journal entries")}</h2>
          {journal.map((j) => (
            <div key={j.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
              <span>{j.entry_date} — {j.description} ({tl(String(j.status ?? ""))})<br />
                <span className="text-gray-500">{j.lines.map((l: any) =>
                  `${l.account_code} ${l.debit ? tl("Dr") : tl("Cr")} ${rs(l.debit || l.credit)}`).join(" · ")}</span></span>
              <span className="flex items-center gap-2">{rs(j.total_amount)}
                {j.status === "posted" && <Button variant="outline" disabled={busy}
                  onClick={() => run(() => voidJournal(j.id), tl("Entry voided"))}>{tl("Void")}</Button>}</span>
            </div>))}
          {!journal.length && <p className="text-sm text-gray-500">{tl("No entries yet. Seed the chart, then post an entry.")}</p>}
        </div>
      </div>
    </AppShell>
  );
}
