"use client";

/**
 * Phase 6A: Certificates.
 * Edit the wording of character / bonafide / leaving / merit (and custom)
 * templates, issue a certificate to a student (serial number + record),
 * print it as PDF, revoke it, and verify any serial number.
 */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getAvailableClasses, getStudents } from "@/lib/api";
import {
  CertificateTemplate, CertificateVerifyResult, IssuedCertificate,
  createCertificateTemplate, deleteCertificateTemplate,
  getCertificatePlaceholders, getCertificateTemplates,
  getIssuedCertificates, issueCertificate, openCertificatePdf,
  revokeCertificate, updateCertificateTemplate, verifyCertificate,
} from "@/lib/phase6a-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const CERT_TYPES = ["character", "bonafide", "leaving", "merit", "custom"];

export default function CertificatesPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [templates, setTemplates] = useState<CertificateTemplate[]>([]);
  const [placeholders, setPlaceholders] = useState<any[]>([]);
  const [issued, setIssued] = useState<IssuedCertificate[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [verifySerial, setVerifySerial] = useState("");
  const [verifyResult, setVerifyResult] =
    useState<CertificateVerifyResult | null>(null);

  const [issueForm, setIssueForm] = useState({
    class_name: "", student_id: "", template_id: "",
    issue_date: today, purpose: "",
    achievement: "", position: "", academic_year: "", remarks: "",
  });
  const [editingTemplate, setEditingTemplate] =
    useState<CertificateTemplate | null>(null);
  const [templateForm, setTemplateForm] = useState({
    cert_type: "custom", name: "", title: "", body: "",
    signatory_name: "", signatory_title: "Principal",
    is_active: true, is_default: false,
  });

  const selectedTemplate = templates.find(
    (t) => String(t.id) === issueForm.template_id);

  const loadTemplates = useCallback(async () => {
    try {
      const rows = await getCertificateTemplates();
      setTemplates(rows);
      setIssueForm((f) => ({
        ...f,
        template_id: f.template_id ||
          String((rows.find((t) => t.is_default && t.is_active)
            || rows[0])?.id || ""),
      }));
    } catch { error(tl("Could not load certificate templates")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadIssued = useCallback(async () => {
    try {
      setIssued(await getIssuedCertificates(
        search.trim() ? { search: search.trim() } : {}));
    } catch { error(tl("Could not load issued certificates")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    loadTemplates();
    loadIssued();
    getCertificatePlaceholders().then(setPlaceholders).catch(() => {});
    getAvailableClasses().then((rows) => {
      setClasses(rows);
      if (rows.length) {
        setIssueForm((f) => ({ ...f, class_name: f.class_name || rows[0] }));
      }
    }).catch(() => error(tl("Could not load classes")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!issueForm.class_name) { setStudents([]); return; }
    getStudents({ class_name: issueForm.class_name, page_size: 500 } as any)
      .then((res: any) => {
        const items = res.items || res.students || [];
        setStudents(items);
        setIssueForm((f) => ({
          ...f,
          student_id: items.some((s: any) => String(s.id) === f.student_id)
            ? f.student_id : String(items[0]?.id || ""),
        }));
      })
      .catch(() => error(tl("Could not load students")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueForm.class_name]);

  const issue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issueForm.student_id || !issueForm.template_id) {
      error(tl("Choose a student and a template first"));
      return;
    }
    setBusy(true);
    const extra: Record<string, string> = {};
    (["achievement", "position", "academic_year", "remarks"] as const)
      .forEach((key) => {
        if (issueForm[key].trim()) extra[key] = issueForm[key].trim();
      });
    try {
      const cert = await issueCertificate({
        student_id: Number(issueForm.student_id),
        template_id: Number(issueForm.template_id),
        issue_date: issueForm.issue_date,
        purpose: issueForm.purpose.trim() || null,
        extra,
      });
      success(tlf("Issued {0} to {1}", cert.serial_number, cert.student_name));
      loadIssued();
      openCertificatePdf(cert.id).catch(() =>
        error("Certificate issued, but the PDF could not be opened"));
    } catch (err: any) {
      error(err?.message || tl("Could not issue the certificate"));
    }
    setBusy(false);
  };

  const startEditTemplate = (template: CertificateTemplate) => {
    setEditingTemplate(template);
    setTemplateForm({
      cert_type: template.cert_type, name: template.name,
      title: template.title, body: template.body,
      signatory_name: template.signatory_name || "",
      signatory_title: template.signatory_title || tl("Principal"),
      is_active: template.is_active, is_default: template.is_default,
    });
    window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  };

  const saveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const payload = {
      ...templateForm,
      signatory_name: templateForm.signatory_name.trim() || null,
    };
    try {
      if (editingTemplate) {
        await updateCertificateTemplate(editingTemplate.id, payload);
        success(tl("Template saved"));
      } else {
        await createCertificateTemplate(payload);
        success(tl("Template created"));
      }
      setEditingTemplate(null);
      setTemplateForm({
        cert_type: "custom", name: "", title: "", body: "",
        signatory_name: "", signatory_title: "Principal",
        is_active: true, is_default: false,
      });
      loadTemplates();
    } catch (err: any) {
      error(err?.message || tl("Could not save the template"));
    }
    setBusy(false);
  };

  const removeTemplate = async (template: CertificateTemplate) => {
    if (!window.confirm(
      tlf("Delete template \"{0}\"? Issued certificates are kept.", template.name))) {
      return;
    }
    try {
      await deleteCertificateTemplate(template.id);
      success(tl("Template deleted"));
      loadTemplates();
    } catch { error(tl("Could not delete the template")); }
  };

  const revoke = async (cert: IssuedCertificate) => {
    const reason = window.prompt(
      tlf("Revoke {0} ({1})? Reason (optional):", cert.serial_number, cert.student_name));
    if (reason === null) return;
    try {
      await revokeCertificate(cert.id, reason || undefined);
      success(tl("Certificate revoked"));
      loadIssued();
    } catch (err: any) {
      error(err?.message || tl("Could not revoke the certificate"));
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifySerial.trim()) return;
    try {
      setVerifyResult(await verifyCertificate(verifySerial));
    } catch { error(tl("Could not verify that serial number")); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Certificates")}</h1>

        <form onSubmit={issue} className="border rounded p-4 space-y-3 bg-white">
          <h2 className="text-lg font-semibold">{tl("Issue a certificate")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-sm">{tl("Class")} <select className={inputCls} value={issueForm.class_name}
                onChange={(e) => setIssueForm(
                  { ...issueForm, class_name: e.target.value })}>
                {classes.map((c) => <option key={c} value={c}>{tl(String(c ?? ""))}</option>)}
                {!classes.length && <option value="">{tl("Loading…")}</option>}
              </select>
            </label>
            <label className="text-sm">{tl("Student")} <select className={inputCls} required
                value={issueForm.student_id}
                onChange={(e) => setIssueForm(
                  { ...issueForm, student_id: e.target.value })}>
                {students.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name || `${s.first_name} ${s.last_name || ""}`}
                    {s.section ? ` (${s.section})` : ""} — {s.student_id}
                  </option>
                ))}
                {!students.length && <option value="">{tl("No students in")}{' '}{issueForm.class_name || tl("this class")}{' '}{tl("— choose another class above")}</option>}
              </select>
            </label>
            <label className="text-sm">{tl("Certificate template")} <select className={inputCls} required
                value={issueForm.template_id}
                onChange={(e) => setIssueForm(
                  { ...issueForm, template_id: e.target.value })}>
                {templates.filter((t) => t.is_active).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.cert_type}){t.is_default ? " ★" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">{tl("Issue date")} <input type="date" className={inputCls} required
                value={issueForm.issue_date}
                onChange={(e) => setIssueForm(
                  { ...issueForm, issue_date: e.target.value })} />
            </label>
            <label className="text-sm sm:col-span-2">{tl("Purpose")} <input className={inputCls} value={issueForm.purpose}
                placeholder={tl("e.g. admission to college")}
                onChange={(e) => setIssueForm(
                  { ...issueForm, purpose: e.target.value })} />
            </label>
            {selectedTemplate?.cert_type === "merit" && (
              <>
                <label className="text-sm">{tl("Achievement")} <input className={inputCls} value={issueForm.achievement}
                    placeholder={tl("1st position in Mathematics")}
                    onChange={(e) => setIssueForm(
                      { ...issueForm, achievement: e.target.value })} />
                </label>
                <label className="text-sm">{tl("Position")} <input className={inputCls} value={issueForm.position}
                    placeholder={tl("1st")}
                    onChange={(e) => setIssueForm(
                      { ...issueForm, position: e.target.value })} />
                </label>
                <label className="text-sm">{tl("Academic year")} <input className={inputCls} value={issueForm.academic_year}
                    placeholder="2026-27"
                    onChange={(e) => setIssueForm(
                      { ...issueForm, academic_year: e.target.value })} />
                </label>
              </>
            )}
            {selectedTemplate?.cert_type === "leaving" && (
              <label className="text-sm sm:col-span-2">{tl("Remarks")} <input className={inputCls} value={issueForm.remarks}
                  onChange={(e) => setIssueForm(
                    { ...issueForm, remarks: e.target.value })} />
              </label>
            )}
          </div>
          <Button type="submit" disabled={busy}>
            {tl("Issue & print PDF")} </Button>
        </form>

        <form onSubmit={verify} className="border rounded p-4 space-y-3 bg-white">
          <h2 className="text-lg font-semibold">{tl("Verify a certificate")}</h2>
          <div className="flex flex-wrap gap-2 items-end">
            <label className="text-sm flex-1 min-w-[220px]">{tl("Serial number")} <input className={inputCls} value={verifySerial}
                placeholder={tl("CERT-1-2026-00001")}
                onChange={(e) => setVerifySerial(e.target.value)} />
            </label>
            <Button type="submit" variant="outline">{tl("Verify")}</Button>
          </div>
          {verifyResult && (
            <p className="text-sm">
              {!verifyResult.found
                ? tlf("No certificate with serial {0} in this school.", verifyResult.serial_number)
                : verifyResult.valid
                  ? tlf("Valid: {0} issued to {1} ({2}), class {3}, on {4}.", verifyResult.title, verifyResult.student_name, verifyResult.student_code, verifyResult.class_name, verifyResult.issue_date)
                  : tlf("REVOKED: {0} for {1} ({2}) was revoked and is not valid.", verifyResult.title, verifyResult.student_name, verifyResult.student_code)}
            </p>
          )}
        </form>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 items-end">
            <h2 className="text-lg font-semibold flex-1">{tl("Issued certificates")}</h2>
            <label className="text-sm">{tl("Search")} <input className="block mt-1 border rounded px-3 py-2 min-h-[44px]"
                value={search} placeholder={tl("Name, code or serial")}
                onChange={(e) => setSearch(e.target.value)} />
            </label>
            <Button variant="outline" onClick={loadIssued}>{tl("Refresh")}</Button>
          </div>
          <div className="overflow-x-auto border rounded bg-white">
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b">
                <th className="p-3">{tl("Serial")}</th>
                <th className="p-3">{tl("Student")}</th>
                <th className="p-3">{tl("Type")}</th>
                <th className="p-3">{tl("Issued")}</th>
                <th className="p-3">{tl("Status")}</th>
                <th className="p-3">{tl("Actions")}</th>
              </tr></thead>
              <tbody>
                {issued.map((cert) => (
                  <tr key={cert.id} className="border-b align-top">
                    <td className="p-3 whitespace-nowrap">{cert.serial_number}</td>
                    <td className="p-3">{cert.student_name}
                      <div className="text-gray-500">
                        {cert.class_name}{cert.section ? ` ${cert.section}` : ""}
                        {" — "}{cert.student_code}
                      </div>
                    </td>
                    <td className="p-3">{cert.title}</td>
                    <td className="p-3 whitespace-nowrap">{cert.issue_date}</td>
                    <td className="p-3">
                      {cert.status === "Revoked"
                        ? <span className="text-red-700 font-semibold">{tl("Revoked")}</span>
                        : tl("Issued")}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <button type="button"
                        className="px-3 py-2 border rounded min-h-[44px] mr-2"
                        onClick={() => openCertificatePdf(cert.id)
                          .catch(() => error(tl("Could not open the PDF")))}>
                        {tl("Print PDF")} </button>
                      {cert.status === "Issued" && (
                        <button type="button"
                          className="px-3 py-2 border rounded min-h-[44px] text-red-700"
                          onClick={() => revoke(cert)}>
                          {tl("Revoke")} </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!issued.length && (
                  <tr><td className="p-4" colSpan={6}>
                    {tl("No certificates issued yet.")} </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="text-lg font-semibold">{tl("Certificate templates")}</h2>
          <div className="overflow-x-auto border rounded bg-white">
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b">
                <th className="p-3">{tl("Name")}</th>
                <th className="p-3">{tl("Type")}</th>
                <th className="p-3">{tl("Title")}</th>
                <th className="p-3">{tl("Default")}</th>
                <th className="p-3">{tl("Active")}</th>
                <th className="p-3">{tl("Actions")}</th>
              </tr></thead>
              <tbody>
                {templates.map((template) => (
                  <tr key={template.id} className="border-b align-top">
                    <td className="p-3">{template.name}</td>
                    <td className="p-3">{template.cert_type}</td>
                    <td className="p-3">{template.title}</td>
                    <td className="p-3">{template.is_default ? tl("Yes") : "—"}</td>
                    <td className="p-3">{template.is_active ? tl("Yes") : tl("No")}</td>
                    <td className="p-3 whitespace-nowrap">
                      <button type="button"
                        className="px-3 py-2 border rounded min-h-[44px] mr-2"
                        onClick={() => startEditTemplate(template)}>
                        {tl("Edit wording")} </button>
                      <button type="button"
                        className="px-3 py-2 border rounded min-h-[44px] text-red-700"
                        onClick={() => removeTemplate(template)}>
                        {tl("Delete")} </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form onSubmit={saveTemplate}
            className="border rounded p-4 space-y-3 bg-white">
            <h3 className="font-semibold">
              {editingTemplate
                ? tlf("Edit template: {0}", editingTemplate.name)
                : tl("New template")}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="text-sm">{tl("Type")} <select className={inputCls} value={templateForm.cert_type}
                  disabled={!!editingTemplate}
                  onChange={(e) => setTemplateForm(
                    { ...templateForm, cert_type: e.target.value })}>
                  {CERT_TYPES.map((t) => (
                    <option key={t} value={t}>{tl(String(t ?? ""))}</option>))}
                </select>
              </label>
              <label className="text-sm">{tl("Template name")} <input className={inputCls} required value={templateForm.name}
                  onChange={(e) => setTemplateForm(
                    { ...templateForm, name: e.target.value })} />
              </label>
              <label className="text-sm">{tl("Printed title")} <input className={inputCls} required value={templateForm.title}
                  onChange={(e) => setTemplateForm(
                    { ...templateForm, title: e.target.value })} />
              </label>
              <label className="text-sm">{tl("Signatory name")} <input className={inputCls}
                  value={templateForm.signatory_name}
                  onChange={(e) => setTemplateForm(
                    { ...templateForm, signatory_name: e.target.value })} />
              </label>
              <label className="text-sm">{tl("Signatory title")} <input className={inputCls}
                  value={templateForm.signatory_title}
                  onChange={(e) => setTemplateForm(
                    { ...templateForm, signatory_title: e.target.value })} />
              </label>
              <label className="text-sm">{tl("Status")} <select className={inputCls}
                  value={templateForm.is_active ? "active" : "inactive"}
                  onChange={(e) => setTemplateForm({
                    ...templateForm,
                    is_active: e.target.value === "active",
                  })}>
                  <option value="active">{tl("Active")}</option>
                  <option value="inactive">{tl("Inactive")}</option>
                </select>
              </label>
              <label className="text-sm">{tl("Default for its type")} <select className={inputCls}
                  value={templateForm.is_default ? "yes" : "no"}
                  onChange={(e) => setTemplateForm({
                    ...templateForm,
                    is_default: e.target.value === "yes",
                  })}>
                  <option value="no">{tl("No")}</option>
                  <option value="yes">{tl("Yes")}</option>
                </select>
              </label>
            </div>
            <label className="text-sm block">{tl("Body (placeholders are filled in when a certificate is issued)")}<textarea className={inputCls} required rows={6}
                value={templateForm.body}
                onChange={(e) => setTemplateForm(
                  { ...templateForm, body: e.target.value })} />
            </label>
            {placeholders.length > 0 && (
              <p className="text-xs text-gray-600">
                {tl("Placeholders:")} {placeholders
                  .map((p) => p.placeholder).join("  ")}
              </p>
            )}
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>{tl("Save template")}</Button>
              {editingTemplate && (
                <Button type="button" variant="outline"
                  onClick={() => setEditingTemplate(null)}>
                  {tl("Cancel")} </Button>
              )}
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
