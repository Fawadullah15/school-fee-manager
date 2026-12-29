"use client";
/** Phase 7D: Custom report builder — dataset, fields, filters, CSV export. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  getReportDatasets, runReport, exportReport, getReportDefinitions,
  createReportDefinition, runReportDefinition, deleteReportDefinition,
} from "@/lib/phase7d-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export default function ReportBuilderPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [datasets, setDatasets] = useState<any[]>([]);
  const [dataset, setDataset] = useState("students");
  const [fields, setFields] = useState<string[]>([]);
  const [filterField, setFilterField] = useState("");
  const [filterOp, setFilterOp] = useState("eq");
  const [filterValue, setFilterValue] = useState("");
  const [result, setResult] = useState<any>(null);
  const [definitions, setDefinitions] = useState<any[]>([]);
  const [saveName, setSaveName] = useState("");
  const [busy, setBusy] = useState(false);

  const spec = datasets.find((d) => d.dataset === dataset);

  const load = useCallback(async () => {
    try {
      const [d, defs] = await Promise.all([getReportDatasets(), getReportDefinitions()]);
      setDatasets(d); setDefinitions(defs);
    } catch { error(tl("Could not load report builder")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setFields(spec?.fields || []); setFilterField(""); setResult(null); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataset, datasets.length]);

  const payload = () => ({
    dataset, fields,
    filters: filterField && filterValue !== ""
      ? { [filterField]: { op: filterOp, value: isNaN(Number(filterValue)) || filterValue.trim() === ""
          ? filterValue : Number(filterValue) } }
      : {},
    limit: 1000,
  });

  const run = async (fn: () => Promise<any>, msg?: string) => {
    setBusy(true);
    try { const r = await fn(); if (msg) success(msg); return r; }
    catch (e: any) { error(e?.message || tl("Action failed")); }
    finally { setBusy(false); }
  };

  const downloadCsv = async () => {
    const r = await run(() => exportReport(payload()));
    if (!r) return;
    const url = URL.createObjectURL(new Blob([r.csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = r.filename; a.click();
    URL.revokeObjectURL(url);
    success(tlf("CSV downloaded ({0} rows)", r.row_count));
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Report Builder")}</h1>

        <div className="border rounded bg-white p-4 space-y-4">
          <label className="text-sm block max-w-sm">{tl("Dataset")} <select className={inputCls} value={dataset} onChange={(e) => setDataset(e.target.value)}>
              {datasets.map((d) => <option key={d.dataset} value={d.dataset}>{tl(d.label)}</option>)}
            </select></label>

          <div>
            <div className="text-sm font-medium mb-2">{tl("Fields")}</div>
            <div className="flex flex-wrap gap-2">
              {(spec?.fields || []).map((f: string) => (
                <label key={f} className="flex items-center gap-1 border rounded px-2 py-1 text-sm min-h-[44px]">
                  <input type="checkbox" checked={fields.includes(f)}
                    onChange={(e) => setFields(e.target.checked
                      ? [...fields, f] : fields.filter((x) => x !== f))} /> {tl(String(f ?? ""))}
                </label>))}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <label className="text-sm">{tl("Filter field")}<select className={inputCls} value={filterField}
              onChange={(e) => setFilterField(e.target.value)}>
              <option value="">{tl("No filter")}</option>
              {(spec?.fields || []).map((f: string) => <option key={f} value={f}>{tl(String(f ?? ""))}</option>)}</select></label>
            <label className="text-sm">{tl("Operator")}<select className={inputCls} value={filterOp}
              onChange={(e) => setFilterOp(e.target.value)}>
              {["eq", "ne", "contains", "gte", "lte", "gt", "lt"].map((op) =>
                <option key={op} value={op}>{tl(String(op ?? ""))}</option>)}</select></label>
            <label className="text-sm">{tl("Value")}<input className={inputCls} value={filterValue}
              onChange={(e) => setFilterValue(e.target.value)} placeholder={tl("e.g. Class 5")} /></label>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || !fields.length}
              onClick={async () => setResult(await run(() => runReport(payload())))}>{tl("Run Report")}</Button>
            <Button variant="outline" disabled={busy || !fields.length} onClick={downloadCsv}>
              {tl("Export CSV")}</Button>
          </div>

          <form className="flex flex-wrap gap-2 items-end" onSubmit={(e) => { e.preventDefault();
            run(async () => { await createReportDefinition({ name: saveName, ...payload() }); load(); },
              tl("Report saved")); }}>
            <label className="text-sm flex-1 min-w-[200px]">{tl("Save this report as")} <input required className={inputCls} value={saveName}
                onChange={(e) => setSaveName(e.target.value)} placeholder={tl("Class 5 fee list")} /></label>
            <Button type="submit" variant="outline" disabled={busy}>{tl("Save")}</Button>
          </form>
        </div>

        {definitions.length > 0 && (
          <div className="border rounded bg-white p-4 space-y-2">
            <h2 className="font-semibold">{tl("Saved reports")}</h2>
            {definitions.map((d) => (
              <div key={d.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
                <span>{d.name} <span className="text-gray-500">({d.dataset})</span></span>
                <span className="flex gap-2">
                  <Button variant="outline" disabled={busy}
                    onClick={async () => setResult(await run(() => runReportDefinition(d.id)))}>{tl("Run")}</Button>
                  <Button variant="outline" disabled={busy}
                    onClick={() => run(async () => { await deleteReportDefinition(d.id); load(); },
                      tl("Deleted"))}>{tl("Delete")}</Button>
                </span>
              </div>))}
          </div>)}

        {result && (
          <div className="overflow-x-auto border rounded bg-white">
            <h2 className="font-semibold p-4 pb-0">{result.dataset} — {result.row_count}  {tl("rows")}</h2>
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b">
                {result.columns.map((c: string) => <th key={c} className="p-3">{tl(String(c ?? ""))}</th>)}
              </tr></thead>
              <tbody>{result.rows.map((r: any, i: number) => (
                <tr key={i} className="border-b">
                  {result.columns.map((c: string) => <td key={c} className="p-3">{String(r[c] ?? "")}</td>)}
                </tr>))}</tbody>
            </table>
          </div>)}
      </div>
    </AppShell>
  );
}
