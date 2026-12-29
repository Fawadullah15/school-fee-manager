"use client";
/** Phase 7B: Enquiry CRM — pipeline stages, follow-ups, convert. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  Enquiry, addFollowUp, convertEnquiry, createEnquiry, deleteEnquiry,
  getEnquiries, getEnquiryPipeline, getFollowUps, updateEnquiry,
} from "@/lib/phase7b-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const STAGES = ["New", "Contacted", "VisitScheduled", "Visited", "Applied",
  "Enrolled", "Lost"];
const SOURCES = ["WalkIn", "Phone", "Website", "Referral", "SocialMedia", "Other"];

export default function EnquiriesPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [pipeline, setPipeline] = useState<{ stage: string; count: number }[]>([]);
  const [stage, setStage] = useState("");
  const [form, setForm] = useState({ parent_name: "", phone: "",
    child_name: "", class_interested: "", source: "WalkIn", notes: "" });
  const [notes, setNotes] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      setRows(await getEnquiries(stage || undefined));
      setPipeline((await getEnquiryPipeline()).stages);
    } catch (e: any) { error(tl("Could not load enquiries"), e?.message); }
  }, [stage, error]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); success(msg); load(); }
    catch (e: any) { error(tl("Action failed"), e?.message); }
  };

  return (
    <AppShell>
      <div className="p-4 max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Enquiries")}</h1>
        <div className="flex flex-wrap gap-2 mt-3">
          {pipeline.map((p) => (
            <button key={p.stage} onClick={() => setStage(
              stage === p.stage ? "" : p.stage)}
              className="border rounded px-3 min-h-[44px]"
              style={stage === p.stage ? { fontWeight: 700 } : undefined}>
              {p.stage}: {p.count}</button>
          ))}
        </div>

        <section className="border rounded p-4 mt-4">
          <h2 className="font-semibold">{tl("New enquiry")}</h2>
          <div className="grid sm:grid-cols-2 gap-3 mt-2">
            <label>{tl("Parent name")}<input className={inputCls} value={form.parent_name}
              onChange={(e) => setForm({ ...form, parent_name: e.target.value })} /></label>
            <label>{tl("Phone")}<input className={inputCls} value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
            <label>{tl("Child name")}<input className={inputCls} value={form.child_name}
              onChange={(e) => setForm({ ...form, child_name: e.target.value })} /></label>
            <label>{tl("Class interested")}<input className={inputCls}
              value={form.class_interested}
              onChange={(e) => setForm({ ...form, class_interested: e.target.value })} /></label>
            <label>{tl("Source")}<select className={inputCls} value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}>
              {SOURCES.map((s) => <option key={s}>{tl(String(s ?? ""))}</option>)}</select></label>
          </div>
          <Button className="mt-3 min-h-[48px]" onClick={() => act(async () => {
            await createEnquiry(form);
            setForm({ ...form, parent_name: "", phone: "", child_name: "" });
          }, tl("Enquiry added"))}>{tl("Add enquiry")}</Button>
        </section>

        <div className="mt-4 space-y-2">
          {rows.map((e) => (
            <div key={e.id} className="border rounded p-3">
              <div className="flex flex-wrap gap-2 items-center">
                <strong className="flex-1 min-w-[220px]">{e.parent_name}
                  {e.child_name ? ` · ${e.child_name}` : ""}</strong>
                <span className="text-sm">{e.phone} · {tl(String(e.source ?? ""))}
                  {e.next_follow_up_date
                    ? tlf(" · follow up {0}", e.next_follow_up_date) : ""}</span>
                <select className="border rounded px-2 min-h-[44px]" value={e.stage}
                  onChange={(ev) => act(
                    () => updateEnquiry(e.id, { stage: ev.target.value }),
                    tl("Stage updated"))}>
                  {STAGES.map((s) => <option key={s}>{tl(String(s ?? ""))}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap gap-2 mt-2 items-end">
                <label className="flex-1 min-w-[220px]">{tl("Follow-up note")} <input className={inputCls} value={notes[e.id] || ""}
                    onChange={(ev) => setNotes({ ...notes, [e.id]: ev.target.value })} />
                </label>
                <Button variant="secondary" className="min-h-[44px]"
                  onClick={() => act(async () => {
                    await addFollowUp(e.id, { note: notes[e.id] || "" });
                    setNotes({ ...notes, [e.id]: "" });
                  }, tl("Follow-up saved"))}>{tl("Add follow-up")}</Button>
                <Button variant="secondary" className="min-h-[44px]"
                  onClick={async () => {
                    const f = await getFollowUps(e.id);
                    success(`${f.length} follow-up(s)`,
                      f[0]?.note || tl("None yet"));
                  }}>{tl("History")}</Button>
                <Button className="min-h-[44px]" onClick={() => act(async () => {
                  const r = await convertEnquiry(e.id);
                  if (r.already_converted) throw new Error(
                    tlf("Already applied ({0})", r.admission.reference_code));
                }, tl("Converted to admission application"))}>{tl("Convert")}</Button>
                <Button variant="secondary" className="min-h-[44px]"
                  onClick={() => {
                    if (confirm(tl("Delete this enquiry?")))
                      act(() => deleteEnquiry(e.id), tl("Deleted"));
                  }}>{tl("Delete")}</Button>
              </div>
            </div>
          ))}
          {rows.length === 0 && <p className="text-sm">{tl("No enquiries.")}</p>}
        </div>
      </div>
    </AppShell>
  );
}
