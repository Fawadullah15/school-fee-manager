"use client";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { fetchFromApi, getApiBaseUrl, getAuthToken } from "@/lib/api";
import { formatCurrency } from "@/lib/formatters";

type Staff = { id: number; name: string; designation: string; basic_salary: number; allowances: number; deductions: number; net_salary: number; is_active: boolean };
type Payslip = { id: number; staff_name: string; designation: string; net_pay: number; is_paid: boolean };
type Run = { id: number; payroll_year: number; payroll_month: number; status: string; total_amount: number; payslips: Payslip[] };

const input = { padding: "10px 12px", border: "1px solid var(--color-border, #ccc)", borderRadius: 8, minHeight: 44 } as React.CSSProperties;
const btn = { padding: "10px 16px", borderRadius: 8, minHeight: 44, cursor: "pointer" } as React.CSSProperties;

export default function PayrollPage() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [msg, setMsg] = useState("");
  const now = new Date();
  const [form, setForm] = useState({ name: "", designation: "Teacher", basic_salary: 0, allowances: 0, deductions: 0 });
  const [period, setPeriod] = useState({ payroll_year: now.getFullYear(), payroll_month: now.getMonth() + 1 });

  const load = useCallback(async () => {
    try {
      setStaff(await fetchFromApi<Staff[]>("/payroll/staff"));
      setRuns(await fetchFromApi<Run[]>("/payroll/runs"));
    } catch { setMsg("Could not load payroll data."); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const post = async (url: string, body: unknown, ok: string) => {
    try { await fetchFromApi(url, { method: "POST", body: body ? JSON.stringify(body) : undefined }); setMsg(ok); load(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong."); }
  };

  const printPayslip = async (id: number) => {
    const res = await fetch(`${getApiBaseUrl()}/payroll/payslips/${id}/print`, {
      headers: { Authorization: `Bearer ${getAuthToken() || ""}` },
    });
    const html = await res.text();
    const w = window.open("", "_blank");
    if (w) { w.document.write(html); w.document.close(); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold">Staff Payroll</h1>
      <p>Staff records, salary structure and monthly payroll. Finalizing a payroll adds it to Expenses automatically.</p>
      {msg && <p role="status">{msg}</p>}
      <section className="border rounded bg-white p-4 space-y-3"><h2>Add Staff</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input style={input} placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input style={input} placeholder="Designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
        <input style={input} type="number" aria-label="Basic salary" placeholder="Basic salary" onChange={(e) => setForm({ ...form, basic_salary: Number(e.target.value) })} />
        <input style={input} type="number" aria-label="Allowances" placeholder="Allowances" onChange={(e) => setForm({ ...form, allowances: Number(e.target.value) })} />
        <input style={input} type="number" aria-label="Deductions" placeholder="Deductions" onChange={(e) => setForm({ ...form, deductions: Number(e.target.value) })} />
        <button style={btn} onClick={() => post("/payroll/staff", form, "Staff added.")}>Add Staff</button>
      </div>
      <ul>{staff.filter((s) => s.is_active).map((s) => (
        <li key={s.id}><b>{s.name}</b> ({s.designation}) · Basic {formatCurrency(s.basic_salary)} + Allowances {formatCurrency(s.allowances)} − Deductions {formatCurrency(s.deductions)} = <b>{formatCurrency(s.net_salary)}</b></li>
      ))}</ul>
      </section>
      <section className="border rounded bg-white p-4 space-y-3"><h2>Monthly Payroll</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input style={input} type="number" aria-label="Year" value={period.payroll_year} onChange={(e) => setPeriod({ ...period, payroll_year: Number(e.target.value) })} />
        <input style={input} type="number" aria-label="Month" min={1} max={12} value={period.payroll_month} onChange={(e) => setPeriod({ ...period, payroll_month: Number(e.target.value) })} />
        <button style={btn} onClick={() => post("/payroll/runs", period, "Payroll created.")}>Create Payroll</button>
      </div>
      {runs.map((r) => (
        <div key={r.id}>
          <h3>{r.payroll_month}/{r.payroll_year} · {r.status} · Total {formatCurrency(r.total_amount)}</h3>
          <ul>{r.payslips.map((p) => (
            <li key={p.id}>{p.staff_name} ({p.designation}) · {formatCurrency(p.net_pay)} · {p.is_paid ? "Paid" : "Unpaid"}{" "}
              <button style={btn} onClick={() => printPayslip(p.id)}>Print Payslip</button></li>
          ))}</ul>
          {r.status !== "Finalized" && (
            <button style={btn} onClick={() => post(`/payroll/runs/${r.id}/finalize`, null, "Payroll finalized and added to Expenses.")}>Finalize Payroll</button>
          )}
        </div>
      ))}
      </section>
      </div>
    </AppShell>
  );
}
