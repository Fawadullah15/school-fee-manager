"use client";
/** Phase 7B: School Website CMS — publish switch, profile, sections. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  WebsiteProfile, WebsiteSection, createSection, deleteSection,
  getSections, getWebsiteProfile, updateSection, updateWebsiteProfile,
} from "@/lib/phase7b-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const TYPES = ["hero", "about", "programs", "admissions", "facilities",
  "gallery", "news", "contact", "custom"];

export default function WebsiteCmsPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [profile, setProfile] = useState<WebsiteProfile | null>(null);
  const [sections, setSections] = useState<WebsiteSection[]>([]);
  const [form, setForm] = useState({ section_type: "hero", title: "",
    subtitle: "", body: "", sort_order: "0", is_published: false });

  const load = useCallback(async () => {
    try {
      setProfile(await getWebsiteProfile());
      setSections(await getSections());
    } catch (e: any) { error(tl("Could not load website"), e?.message); }
  }, [error]);
  useEffect(() => { load(); }, [load]);

  const saveProfile = async (patch: Partial<WebsiteProfile>) => {
    try {
      setProfile(await updateWebsiteProfile({ ...profile, ...patch }));
      success(tl("Website settings saved"));
    } catch (e: any) { error(tl("Save failed"), e?.message); }
  };

  const addSection = async () => {
    if (!form.title.trim()) { error(tl("Give the section a title")); return; }
    try {
      await createSection({ ...form, sort_order: Number(form.sort_order) || 0 });
      setForm({ ...form, title: "", subtitle: "", body: "" });
      success(tl("Section added")); load();
    } catch (e: any) { error(tl("Could not add section"), e?.message); }
  };

  return (
    <AppShell>
      <div className="p-4 max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("School Website")}</h1>
        <p className="text-sm mt-1">{tl("Only published sections appear on your public page")}{profile?.school_slug
            ? <> (<code>{"/public/schools/"}{profile.school_slug}</code>)</> : null}{tl(". Drafts stay private.")}</p>

        {profile && (
          <section className="border rounded p-4 mt-4">
            <label className="flex items-center gap-3 min-h-[44px]">
              <input type="checkbox" checked={profile.is_published}
                onChange={(e) => saveProfile({ is_published: e.target.checked })} />
              {tl("Publish website")} </label>
            <label className="flex items-center gap-3 min-h-[44px]">
              <input type="checkbox" checked={profile.admissions_open}
                onChange={(e) => saveProfile({ admissions_open: e.target.checked })} />
              {tl("Online admissions open")} </label>
            <label className="block mt-2">{tl("Tagline")} <input className={inputCls} value={profile.tagline || ""}
                onChange={(e) => setProfile({ ...profile, tagline: e.target.value })} />
            </label>
            <label className="block mt-2">{tl("About")} <textarea className={inputCls} rows={3} value={profile.about_text || ""}
                onChange={(e) => setProfile({ ...profile, about_text: e.target.value })} />
            </label>
            <div className="grid sm:grid-cols-2 gap-3">
              <label>{tl("Contact phone")}<input className={inputCls}
                value={profile.contact_phone || ""}
                onChange={(e) => setProfile({ ...profile, contact_phone: e.target.value })} /></label>
              <label>{tl("Contact email")}<input className={inputCls}
                value={profile.contact_email || ""}
                onChange={(e) => setProfile({ ...profile, contact_email: e.target.value })} /></label>
            </div>
            <Button className="mt-3 min-h-[48px]" onClick={() => saveProfile({})}>
              {tl("Save profile")}</Button>
          </section>
        )}

        <section className="border rounded p-4 mt-4">
          <h2 className="font-semibold">{tl("Add section")}</h2>
          <div className="grid sm:grid-cols-2 gap-3 mt-2">
            <label>{tl("Type")}<select className={inputCls} value={form.section_type}
              onChange={(e) => setForm({ ...form, section_type: e.target.value })}>
              {TYPES.map((t) => <option key={t}>{tl(String(t ?? ""))}</option>)}</select></label>
            <label>{tl("Order")}<input type="number" className={inputCls}
              value={form.sort_order}
              onChange={(e) => setForm({ ...form, sort_order: e.target.value })} /></label>
          </div>
          <label className="block mt-2">{tl("Title")}<input className={inputCls}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
          <label className="block mt-2">{tl("Text")}<textarea className={inputCls} rows={3}
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })} /></label>
          <label className="flex items-center gap-3 min-h-[44px]">
            <input type="checkbox" checked={form.is_published}
              onChange={(e) => setForm({ ...form, is_published: e.target.checked })} />
            {tl("Published")}</label>
          <Button className="min-h-[48px]" onClick={addSection}>{tl("Add section")}</Button>
        </section>

        <section className="mt-4 space-y-2">
          {sections.map((s) => (
            <div key={s.id} className="border rounded p-3 flex flex-wrap gap-2 items-center">
              <div className="flex-1 min-w-[200px]">
                <strong>{s.title}</strong>
                <div className="text-sm">{s.section_type}{' '}{tl("· order")}{' '}{s.sort_order} ·{" "}
                  {s.is_published ? tl("Published") : tl("Draft")}</div>
              </div>
              <Button variant="secondary" className="min-h-[44px]" onClick={async () => {
                await updateSection(s.id, { is_published: !s.is_published }); load();
              }}>{s.is_published ? tl("Unpublish") : tl("Publish")}</Button>
              <Button variant="secondary" className="min-h-[44px]" onClick={async () => {
                if (confirm(tlf("Delete \"{0}\"?", s.title))) { await deleteSection(s.id); load(); }
              }}>{tl("Delete")}</Button>
            </div>
          ))}
          {sections.length === 0 && <p className="text-sm">{tl("No sections yet.")}</p>}
        </section>
      </div>
    </AppShell>
  );
}
