"use client";
/** Staff payroll — premium design (Phase 2): stat cards, white
 * rounded cards, pill actions, pastel badges, phone-first tables.
 * Same API and payloads as before. */
import React, { useCallback, useEffect, useState } from "react";
import { Banknote, Printer, UserPlus, Users, Wallet } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { currentPdfLang, fetchFromApi, getApiBaseUrl, getAuthToken } from "@/lib/api";
import { formatCurrency } from "@/lib/formatters";
import { useLanguage } from "@/lib/i18n-context";

type Staff = { id: number; name: string; designation: string; basic_salary: number; allowances: number; deductions: number; net_salary: number; is_active: boolean };
type Payslip = { id: number; staff_name: string; designation: string; net_pay: number; is_paid: boolean };
type Run = { id: number; payroll_year: number; payroll_month: number; status: string; total_amount: number; payslips: Payslip[] };

const MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

export default function PayrollPage() {
  const { t, language , tl} = useLanguage();
  const ur = language === "ur";
  const [staff, setStaff] = useState<Staff[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [msg, setMsg] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const now = new Date();
  const [form, setForm] = useState({ name: "", designation: "Teacher", basic_salary: 0, allowances: 0, deductions: 0 });
  const [period, setPeriod] = useState({ payroll_year: now.getFullYear(), payroll_month: now.getMonth() + 1 });

  const load = useCallback(async () => {
    try {
      setStaff(await fetchFromApi<Staff[]>("/payroll/staff"));
      setRuns(await fetchFromApi<Run[]>("/payroll/runs"));
      setLoadError(false);
    } catch { setLoadError(true); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const post = async (url: string, body: unknown, ok: string) => {
    try { await fetchFromApi(url, { method: "POST", body: body ? JSON.stringify(body) : undefined }); setMsg(ok); load(); }
    catch (e) { setMsg(e instanceof Error ? e.message : tl("Something went wrong.")); }
  };

  const printPayslip = async (id: number) => {
    const res = await fetch(`${getApiBaseUrl()}/payroll/payslips/${id}/print?lang=${currentPdfLang()}`, {
      headers: { Authorization: `Bearer ${getAuthToken() || ""}` },
    });
    const html = await res.text();
    const w = window.open("", "_blank");
    if (w) { w.document.write(html); w.document.close(); }
  };

  const active = staff.filter((s) => s.is_active);
  const totalNet = active.reduce((sum, s) => sum + (s.net_salary || 0), 0);
  const numField = (label: string, key: "basic_salary" | "allowances" | "deductions") => (
    <label>
      <span className="field-label">{tl(String(label ?? ""))}</span>
      <input className="form-input" type="number" min={0} value={form[key] || ""}
        onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} />
    </label>
  );

  return (
    <AppShell>
      <div className="page-stack">
        <div>
          <h1>{t("payroll")}</h1>
          <p>{ur
            ? "عملے کا ریکارڈ، تنخواہ کی ساخت اور ماہانہ تنخواہ۔ حتمی تنخواہ خودکار طور پر اخراجات میں شامل ہو جاتی ہے۔"
            : tl("Staff records, salary structure and monthly payroll. Finalizing a payroll adds it to Expenses automatically.")}</p>
        </div>

        <div className="stat-grid">
          <MetricCard title={t("staffCount")} value={String(active.length)}
            icon={<Users size={20} />} iconBg="var(--pastel-blue-bg)" iconColor="var(--pastel-blue-text)"
            isLoading={loading} />
          <MetricCard title={t("totalNetPay")} value={formatCurrency(totalNet)}
            icon={<Wallet size={20} />} iconBg="var(--pastel-green-bg)" iconColor="var(--pastel-green-text)"
            isLoading={loading} />
          <MetricCard title={t("payrollRuns")} value={String(runs.length)}
            icon={<Banknote size={20} />} iconBg="var(--pastel-lavender-bg)" iconColor="var(--pastel-lavender-text)"
            isLoading={loading} />
        </div>

        {msg && <p role="status" className="badge badge-info" style={{ alignSelf: "flex-start", padding: "0.6rem 1rem" }}>{msg}</p>}
        {loadError && (
          <Card><CardBody>
            <p role="alert" style={{ color: "var(--color-error)" }}>{t("couldNotLoad")}</p>
            <Button variant="secondary" onClick={load} style={{ marginTop: 10 }}>{t("retry")}</Button>
          </CardBody></Card>
        )}

        <Card>
          <CardHeader title={t("addStaff")} />
          <CardBody>
            <div className="form-grid">
              <label>
                <span className="field-label">{ur ? "نام" : tl("Name")}</span>
                <input className="form-input" value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label>
                <span className="field-label">{ur ? "عہدہ" : tl("Designation")}</span>
                <input className="form-input" value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })} />
              </label>
              {numField(ur ? "بنیادی تنخواہ" : tl("Basic salary"), "basic_salary")}
              {numField(ur ? "الاؤنسز" : tl("Allowances"), "allowances")}
              {numField(ur ? "کٹوتیاں" : tl("Deductions"), "deductions")}
              <Button variant="primary" icon={<UserPlus size={16} />}
                onClick={() => post("/payroll/staff", form, "Staff added.")}>
                {t("addStaff")}
              </Button>
            </div>

            {active.length ? (
              <div className="table-wrap" style={{ marginTop: "1.25rem" }}>
                <table className="data-table">
                  <thead><tr>
                    <th>{ur ? "نام" : tl("Name")}</th><th>{ur ? "عہدہ" : tl("Designation")}</th>
                    <th>{ur ? "بنیادی" : tl("Basic")}</th><th>{ur ? "الاؤنسز" : tl("Allowances")}</th>
                    <th>{ur ? "کٹوتیاں" : tl("Deductions")}</th><th>{ur ? "خالص تنخواہ" : tl("Net salary")}</th>
                  </tr></thead>
                  <tbody>
                    {active.map((s) => (
                      <tr key={s.id}>
                        <td><strong>{s.name}</strong></td>
                        <td><span className="badge badge-neutral">{tl(String(s.designation ?? ""))}</span></td>
                        <td>{formatCurrency(s.basic_salary)}</td>
                        <td>{formatCurrency(s.allowances)}</td>
                        <td>{formatCurrency(s.deductions)}</td>
                        <td><strong>{formatCurrency(s.net_salary)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !loading && !loadError && (
              <p style={{ marginTop: "1rem" }}>{t("noRecordsYet")}</p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={ur ? "ماہانہ تنخواہ" : tl("Monthly Payroll")} />
          <CardBody>
            <div className="form-grid">
              <label>
                <span className="field-label">{ur ? "مہینہ" : tl("Month")}</span>
                <select className="form-select" value={period.payroll_month}
                  onChange={(e) => setPeriod({ ...period, payroll_month: Number(e.target.value) })}>
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>{tl(String(m ?? ""))}</option>)}
                </select>
              </label>
              <label>
                <span className="field-label">{ur ? "سال" : tl("Year")}</span>
                <input className="form-input" type="number" value={period.payroll_year}
                  onChange={(e) => setPeriod({ ...period, payroll_year: Number(e.target.value) })} />
              </label>
              <Button variant="primary"
                onClick={() => post("/payroll/runs", period, "Payroll created.")}>
                {t("createPayroll")}
              </Button>
            </div>

            {runs.map((r) => (
              <div key={r.id} style={{ marginTop: "1.5rem" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                  <h3 style={{ margin: 0 }}>{MONTHS[r.payroll_month - 1] || r.payroll_month} {r.payroll_year}</h3>
                  <Badge variant={r.status === "Finalized" ? "success" : "warning"}>
                    {r.status === "Finalized" ? t("finalizedWord") : r.status}
                  </Badge>
                  <span className="stat-label">{ur ? "کل" : tl("Total")}: <strong>{formatCurrency(r.total_amount)}</strong></span>
                  {r.status !== "Finalized" && (
                    <Button variant="secondary" size="sm" style={{ minHeight: 44, marginInlineStart: "auto" }}
                      onClick={() => post(`/payroll/runs/${r.id}/finalize`, null, "Payroll finalized and added to Expenses.")}>
                      {t("finalizePayroll")}
                    </Button>
                  )}
                </div>
                <div className="table-wrap" style={{ marginTop: "0.75rem" }}>
                  <table className="data-table">
                    <thead><tr>
                      <th>{ur ? "نام" : tl("Name")}</th><th>{ur ? "عہدہ" : tl("Designation")}</th>
                      <th>{ur ? "خالص ادائیگی" : tl("Net pay")}</th><th>{t("status")}</th><th>{t("actions")}</th>
                    </tr></thead>
                    <tbody>
                      {r.payslips.map((p) => (
                        <tr key={p.id}>
                          <td><strong>{p.staff_name}</strong></td>
                          <td>{p.designation}</td>
                          <td>{formatCurrency(p.net_pay)}</td>
                          <td><Badge variant={p.is_paid ? "success" : "warning"}>
                            {p.is_paid ? t("paidWord") : t("unpaidWord")}</Badge></td>
                          <td>
                            <Button variant="outline" size="sm" style={{ minHeight: 44 }}
                              icon={<Printer size={15} />} onClick={() => printPayslip(p.id)}>
                              {t("printPayslip")}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            {!runs.length && !loading && !loadError && (
              <p style={{ marginTop: "1rem" }}>{t("noRecordsYet")}</p>
            )}
          </CardBody>
        </Card>
      </div>
    </AppShell>
  );
}
