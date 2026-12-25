"use client";
/** Phase 8B: owner dashboard report (income / expense / collection by
 * period) + Excel exports. Administrator only on the server. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getOwnerSummary, getOwnerTrend, getClassCollection,
  exportStudentsXlsx, exportFeesXlsx, exportPaymentsXlsx,
} from "@/lib/phase8b-api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const rs = (v: any) => `Rs ${Number(v || 0).toLocaleString()}`;

export default function OwnerReportsPage() {
  const { success, error } = useToast();
  const [period, setPeriod] = useState("month");
  const [range, setRange] = useState({ date_from: "", date_to: "" });
  const [report, setReport] = useState<any>(null);
  const [trend, setTrend] = useState<any>(null);
  const [classes, setClasses] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (p = period, r = range) => {
    try {
      const [s, t, c] = await Promise.all([
        getOwnerSummary(p === "custom" ? { period: p, ...r } : { period: p }),
        getOwnerTrend(12), getClassCollection()]);
      setReport(s); setTrend(t); setClasses(c);
    } catch (e: any) {
      error(e?.status === 403
        ? "Owner reports are for the Administrator only."
        : "Could not load owner reports");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load("month", range); }, [load]); // eslint-disable-line

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { await fn(); success(msg); }
    catch (e: any) { error(e?.message || "Action failed"); }
    setBusy(false);
  };

  const card = (label: string, value: any, sub?: string) => (
    <div className="border rounded bg-white p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="text-xl font-bold">{value}</p>
      {sub && <p className="text-xs text-slate-500">{sub}</p>}
    </div>);
  const breakdowns: [string, any[], string][] = report ? [
    ["Income by method", report.income_by_method, "method"],
    ["Income by class", report.income_by_class, "class_name"],
    ["Expenses by category", report.expense_by_category, "category"]] : [];
  const maxSeries = Math.max(1, ...(trend?.series || []).map(
    (s: any) => Math.max(s.income, s.expense)));

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">Owner Reports</h1>

        <section className="border rounded bg-white p-4 space-y-3">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block text-sm">Period
              <select className={inputCls} value={period}
                onChange={(e) => { setPeriod(e.target.value);
                  if (e.target.value !== "custom") load(e.target.value, range); }}>
                <option value="today">Today</option>
                <option value="week">This week</option>
                <option value="month">This month</option>
                <option value="last_month">Last month</option>
                <option value="year">This year</option>
                <option value="custom">Custom dates</option>
              </select></label>
            {period === "custom" && <>
              <label className="block text-sm">From
                <input type="date" className={inputCls} value={range.date_from}
                  onChange={(e) => setRange({ ...range, date_from: e.target.value })} /></label>
              <label className="block text-sm">To
                <input type="date" className={inputCls} value={range.date_to}
                  onChange={(e) => setRange({ ...range, date_to: e.target.value })} /></label>
              <div className="flex items-end">
                <Button disabled={busy} onClick={() => load("custom", range)}>Show</Button></div>
            </>}
          </div>
          {report && <p className="text-sm text-slate-500">
            {report.date_from} → {report.date_to}</p>}
        </section>

        {report && <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {card("Income (collected)", rs(report.income),
              `${report.payments_count} payment(s)`)}
            {card("Expenses", rs(report.expense),
              `${report.expenses_count} expense(s)`)}
            {card("Net", rs(report.net))}
            {card("Collection rate",
              report.collection_rate_percent === null ? "—"
                : `${report.collection_rate_percent}%`,
              `Billed ${rs(report.billed)} in period`)}
            {card("Outstanding (all time)", rs(report.outstanding_total))}
            {card("Overdue", rs(report.overdue_total),
              `${report.defaulter_students} student(s)`)}
            {card("Active students", report.active_students)}
          </div>

          <div className="grid lg:grid-cols-3 gap-3">
            {breakdowns.map(([title, rows, key]) => (
              <section key={title} className="border rounded bg-white p-4">
                <h2 className="font-semibold mb-2">{title}</h2>
                {(rows || []).map((r: any) => (
                  <div key={r[key]} className="flex justify-between py-1 text-sm">
                    <span>{r[key]}</span><span>{rs(r.amount)}</span></div>))}
                {!(rows || []).length && <p className="text-sm">No data in period.</p>}
              </section>))}
          </div>
          <p className="text-xs text-slate-500">{report.notes}</p>
        </>}

        {trend && <section className="border rounded bg-white p-4 space-y-2">
          <h2 className="font-semibold">Last 12 Months — Income vs Expense</h2>
          {trend.series.map((s: any) => (
            <div key={s.period} className="text-sm">
              <div className="flex justify-between">
                <span>{s.period}</span>
                <span>{rs(s.income)} in · {rs(s.expense)} out · net {rs(s.net)}</span>
              </div>
              <div className="h-2 bg-slate-100 rounded">
                <div className="h-2 bg-emerald-600 rounded"
                  style={{ width: `${Math.round(100 * s.income / maxSeries)}%` }} /></div>
              <div className="h-2 bg-slate-100 rounded mt-1">
                <div className="h-2 bg-rose-500 rounded"
                  style={{ width: `${Math.round(100 * s.expense / maxSeries)}%` }} /></div>
            </div>))}
        </section>}

        {classes && <section className="border rounded bg-white p-4 space-y-2">
          <h2 className="font-semibold">Collection by Class (all vouchers)</h2>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="py-2">Class</th><th>Vouchers</th><th>Billed</th>
              <th>Paid</th><th>Balance</th><th>Rate</th></tr></thead>
            <tbody>{classes.classes.map((c: any) => (
              <tr key={c.class_name} className="border-b">
                <td className="py-2">{c.class_name}</td><td>{c.vouchers}</td>
                <td>{rs(c.billed)}</td><td>{rs(c.paid)}</td><td>{rs(c.balance)}</td>
                <td>{c.collection_rate_percent === null ? "—"
                  : `${c.collection_rate_percent}%`}</td></tr>))}
            </tbody></table></div>
        </section>}

        <section className="border rounded bg-white p-4 space-y-3">
          <h2 className="font-semibold">Excel Exports (.xlsx)</h2>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() =>
              run(() => exportStudentsXlsx(), "Students export downloaded")}>
              Students.xlsx</Button>
            <Button disabled={busy} onClick={() =>
              run(() => exportFeesXlsx(), "Fees export downloaded")}>
              Fees.xlsx</Button>
            <Button disabled={busy} onClick={() =>
              run(() => exportPaymentsXlsx(), "Payments export downloaded")}>
              Payments.xlsx</Button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
