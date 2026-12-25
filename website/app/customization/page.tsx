"use client";
/** Phase 7B: Customization — theme colours, report layout, module
 *  toggles, custom student fields. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  CustomField, ReportLayout, ThemeSettings, createCustomField,
  deleteCustomField, getCustomFields, getModules, getReportLayout,
  getTheme, updateModules, updateReportLayout, updateTheme,
} from "@/lib/phase7b-api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const FIELD_TYPES = ["text", "number", "date", "boolean", "select", "textarea"];

export default function CustomizationPage() {
  const { success, error } = useToast();
  const [theme, setTheme] = useState<ThemeSettings | null>(null);
  const [layout, setLayout] = useState<ReportLayout | null>(null);
  const [modules, setModules] = useState<Record<string, boolean>>({});
  const [fields, setFields] = useState<CustomField[]>([]);
  const [field, setField] = useState({ field_key: "", label: "",
    field_type: "text", options: "", is_required: false });

  const load = useCallback(async () => {
    try {
      setTheme(await getTheme());
      setLayout(await getReportLayout());
      setModules((await getModules()).modules);
      setFields(await getCustomFields());
    } catch (e: any) { error("Could not load customization", e?.message); }
  }, [error]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); success(msg); load(); }
    catch (e: any) { error("Save failed", e?.message); }
  };

  return (
    <AppShell>
      <div className="p-4 max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold">Customization</h1>

        <section className="border rounded bg-white p-4 mt-4">
          <h2 className="font-semibold">Whole-website theme</h2>
          <p className="text-sm mt-1">
            Colours for every page and portal — buttons, sidebar, page
            background, cards, text and charts — are controlled from one
            place, with presets, live preview and contrast checks.
          </p>
          {theme && (
            <div className="flex flex-wrap gap-2 mt-3" aria-hidden="true">
              {[theme.primary_color, theme.secondary_color, theme.accent_color,
                theme.background_color, theme.text_color].map((c, i) => (
                <span key={i} style={{ width: 34, height: 34, borderRadius: 9999,
                  background: c, border: "1px solid var(--color-border)" }} />
              ))}
            </div>
          )}
          <a href="/settings/appearance" className="btn btn-primary mt-3">
            Open Appearance &amp; Theme editor</a>
        </section>

        {layout && (
          <section className="border rounded p-4 mt-4">
            <h2 className="font-semibold">Report layout</h2>
            <div className="grid sm:grid-cols-3 gap-3 mt-2">
              <label>Layout<select className={inputCls} value={layout.layout}
                onChange={(e) => setLayout({ ...layout, layout: e.target.value })}>
                {["classic", "modern", "compact"].map((o) =>
                  <option key={o}>{o}</option>)}</select></label>
              <label>Paper<select className={inputCls} value={layout.paper_size}
                onChange={(e) => setLayout({ ...layout, paper_size: e.target.value })}>
                {["A4", "A5", "Letter", "Thermal80", "Thermal58"].map((o) =>
                  <option key={o}>{o}</option>)}</select></label>
              <label>Orientation<select className={inputCls}
                value={layout.orientation}
                onChange={(e) => setLayout({ ...layout, orientation: e.target.value })}>
                {["portrait", "landscape"].map((o) =>
                  <option key={o}>{o}</option>)}</select></label>
            </div>
            {(["show_logo", "show_school_address", "show_signature"] as const)
              .map((k) => (
                <label key={k} className="flex items-center gap-3 min-h-[44px]">
                  <input type="checkbox" checked={layout[k]}
                    onChange={(e) => setLayout({ ...layout, [k]: e.target.checked })} />
                  {k.replaceAll("_", " ")}</label>
              ))}
            <label className="block">Footer text<input className={inputCls}
              value={layout.footer_text || ""}
              onChange={(e) => setLayout({ ...layout, footer_text: e.target.value })} /></label>
            <Button className="mt-3 min-h-[48px]"
              onClick={() => act(() => updateReportLayout(layout),
                "Report layout saved")}>Save report layout</Button>
          </section>
        )}

        <section className="border rounded p-4 mt-4">
          <h2 className="font-semibold">Modules</h2>
          <p className="text-sm">Turn optional modules off for this school.
            Students, fees and payments always stay on.</p>
          <div className="grid sm:grid-cols-2 mt-2">
            {Object.entries(modules).map(([key, on]) => (
              <label key={key} className="flex items-center gap-3 min-h-[44px]">
                <input type="checkbox" checked={on} onChange={(e) =>
                  act(() => updateModules({ [key]: e.target.checked }),
                    `${key} ${e.target.checked ? "on" : "off"}`)} />
                {key.replaceAll("_", " ")}</label>
            ))}
          </div>
        </section>

        <section className="border rounded p-4 mt-4">
          <h2 className="font-semibold">Custom student fields</h2>
          <div className="grid sm:grid-cols-2 gap-3 mt-2">
            <label>Key (e.g. blood_group)<input className={inputCls}
              value={field.field_key}
              onChange={(e) => setField({ ...field, field_key: e.target.value })} /></label>
            <label>Label<input className={inputCls} value={field.label}
              onChange={(e) => setField({ ...field, label: e.target.value })} /></label>
            <label>Type<select className={inputCls} value={field.field_type}
              onChange={(e) => setField({ ...field, field_type: e.target.value })}>
              {FIELD_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label>Options (select only, comma separated)<input className={inputCls}
              value={field.options}
              onChange={(e) => setField({ ...field, options: e.target.value })} /></label>
          </div>
          <label className="flex items-center gap-3 min-h-[44px]">
            <input type="checkbox" checked={field.is_required}
              onChange={(e) => setField({ ...field, is_required: e.target.checked })} />
            Required</label>
          <Button className="min-h-[48px]" onClick={() => act(async () => {
            await createCustomField({ ...field,
              options: field.options.split(",").map((s) => s.trim()).filter(Boolean) });
            setField({ ...field, field_key: "", label: "", options: "" });
          }, "Field added")}>Add field</Button>
          <div className="mt-3 space-y-2">
            {fields.map((f) => (
              <div key={f.id} className="border rounded p-3 flex flex-wrap gap-2 items-center">
                <span className="flex-1 min-w-[200px]"><strong>{f.label}</strong>{" "}
                  <code>{f.field_key}</code> · {f.field_type}
                  {f.is_required ? " · required" : ""}
                  {f.options.length ? ` · ${f.options.join("/")}` : ""}</span>
                <Button variant="secondary" className="min-h-[44px]"
                  onClick={() => {
                    if (confirm(`Delete field "${f.label}" and its values?`))
                      act(() => deleteCustomField(f.id), "Field deleted");
                  }}>Delete</Button>
              </div>
            ))}
            {fields.length === 0 && <p className="text-sm">No custom fields yet.</p>}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
