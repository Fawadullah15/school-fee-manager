"use client";
/** Phase 7B: Online admissions — review, convert, letter; public form. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  Admission, convertAdmission, getAdmissions, getWebsiteProfile,
  openAdmissionLetter, reviewAdmission, submitPublicAdmission,
} from "@/lib/phase7b-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const STATUSES = ["", "Submitted", "UnderReview", "Approved", "Waitlisted",
  "Rejected", "Converted"];

export default function AdmissionsPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [rows, setRows] = useState<Admission[]>([]);
  const [filter, setFilter] = useState("");
  const [slug, setSlug] = useState("");
  const [pub, setPub] = useState({ child_first_name: "", child_last_name: "",
    class_applying_for: "", guardian_name: "", guardian_phone: "",
    guardian_email: "", website: "" }); // website = honeypot, keep hidden

  const load = useCallback(async () => {
    try { setRows(await getAdmissions(filter || undefined)); }
    catch (e: any) { error(tl("Could not load admissions"), e?.message); }
  }, [filter, error]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    getWebsiteProfile().then((p) => setSlug(p.school_slug || "")).catch(() => {});
  }, []);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); success(msg); load(); }
    catch (e: any) { error(tl("Action failed"), e?.message); }
  };

  return (
    <AppShell>
      <div className="p-4 max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Online Admissions")}</h1>
        <label className="block mt-3 max-w-xs">{tl("Status")} <select className={inputCls} value={filter}
            onChange={(e) => setFilter(e.target.value)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s || tl("All")}</option>)}
          </select></label>

        <div className="mt-4 space-y-2">
          {rows.map((a) => (
            <div key={a.id} className="border rounded p-3">
              <div className="flex flex-wrap gap-2 items-center">
                <strong className="flex-1 min-w-[220px]">
                  {a.child_first_name} {a.child_last_name} — {a.class_applying_for}
                </strong>
                <span className="text-sm">{a.reference_code} · {tl(String(a.status ?? ""))}</span>
              </div>
              <div className="text-sm mt-1">{tl("Guardian:")} {a.guardian_name} ·{" "}
                {a.guardian_phone}{a.guardian_email ? ` · ${a.guardian_email}` : ""}</div>
              {a.message && <div className="text-sm mt-1">{tl(String(a.message ?? ""))}</div>}
              <div className="flex flex-wrap gap-2 mt-2">
                {["UnderReview", "Approved", "Waitlisted", "Rejected"].map((s) => (
                  <Button key={s} variant="secondary" className="min-h-[44px]"
                    onClick={() => act(() => reviewAdmission(a.id, s), tlf("Marked {0}", s))}>
                    {tl(String(s ?? ""))}</Button>
                ))}
                <Button className="min-h-[44px]" onClick={() => act(async () => {
                  const r = await convertAdmission(a.id, {});
                  if (r.already_converted) throw new Error(
                    tlf("Already a student ({0})", r.student_code));
                }, tl("Converted to student"))}>{tl("Convert to student")}</Button>
                <Button variant="secondary" className="min-h-[44px]"
                  onClick={() => act(() => openAdmissionLetter(a.id),
                    tl("Letter opened"))}>{tl("Admission letter PDF")}</Button>
              </div>
            </div>
          ))}
          {rows.length === 0 && <p className="text-sm">{tl("No applications.")}</p>}
        </div>

        <section className="border rounded p-4 mt-6">
          <h2 className="font-semibold">{tl("Public application form (preview)")}</h2>
          <p className="text-sm">{tl("Parents submit this on your public page. School slug:")}{' '}<code>{slug || "—"}</code></p>
          <div className="grid sm:grid-cols-2 gap-3 mt-2">
            {(["child_first_name", "child_last_name", "class_applying_for",
               "guardian_name", "guardian_phone", "guardian_email"] as const)
              .map((k) => (
                <label key={k}>{k.replaceAll("_", " ")}
                  <input className={inputCls} value={pub[k]}
                    onChange={(e) => setPub({ ...pub, [k]: e.target.value })} />
                </label>
              ))}
          </div>
          {/* Honeypot: hidden from people, bots fill it and are dropped. */}
          <input aria-hidden="true" tabIndex={-1} autoComplete="off"
            style={{ position: "absolute", left: "-9999px" }}
            value={pub.website}
            onChange={(e) => setPub({ ...pub, website: e.target.value })} />
          <Button className="mt-3 min-h-[48px]" onClick={async () => {
            try {
              const r = await submitPublicAdmission(slug, pub);
              success(r.message, r.reference_code || undefined); load();
            } catch (e: any) { error(tl("Submit failed"), e?.message); }
          }}>{tl("Submit application")}</Button>
        </section>
      </div>
    </AppShell>
  );
}
