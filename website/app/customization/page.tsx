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
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const COLORS = ["primary_color", "secondary_color", "accent_color",
  "background_color", "text_color"] as const;
const FIELD_TYPES = ["text", "number", "date", "boolean", "select", "textarea"];

export default function CustomizationPage() {
  const { tl , tlf } = useLanguage();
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
    } catch (e: any) { error(tl("Could not load customization"), e?.message); }
  }, [error]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    try { await fn(); success(msg); load(); }
    catch (e: any) { error(tl("Save failed"), e?.message); }
  };

  return (
    <AppShell>
      <div className="p-4 max-w-4xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Customization")}</h1>

        {theme && (
          <section className="border rounded p-4 mt-4">
            <h2 className="font-semibold">{tl("Theme colours")}</h2>
            <div className="flex flex-wrap gap-3 mt-2">
              {COLORS.map((k) => (
                <label key={k} className="text-sm">{k.replace("_color", "")}
                  <span className="flex items-center gap-2 mt-1">
                    <input type="color" className="min-h-[44px] w-14"
                      value={theme[k]}
                      onChange={(e) => setTheme({ ...theme, [k]: e.target.value })} />
                    <code>{theme[k]}</code></span>
                </label>
              ))}
            </div>
            <div className="rounded p-3 mt-3" style={{
              background: theme.background_color, color: theme.text_color,
              border: `2px solid ${theme.primary_color}` }}>{tl("Preview —")}{' '}<span style={{ color: theme.primary_color }}>
                {tl("Primary")}</span> · <span style={{ color: theme.secondary_color }}>
                {tl("Secondary")}</span> · <span style={{ color: theme.accent_color }}>
                {tl("Accent")}</span>
            </div>
            <Button className="mt-3 min-h-[48px]"
              onClick={() => act(() => updateTheme(theme), tl("Theme saved"))}>
              {tl("Save theme")}</Button>
          </section>
        )}

        {layout && (
          <section className="border rounded p-4 mt-4">
            <h2 className="font-semibold">{tl("Report layout")}</h2>
            <div className="grid sm:grid-cols-3 gap-3 mt-2">
              <label>{tl("Layout")}<select className={inputCls} value={layout.layout}
                onChange={(e) => setLayout({ ...layout, layout: e.target.value })}>
                {["classic", "modern", "compact"].map((o) =>
                  <option key={o}>{tl(String(o ?? ""))}</option>)}</select></label>
              <label>{tl("Paper")}<select className={inputCls} value={layout.paper_size}
                onChange={(e) => setLayout({ ...layout, paper_size: e.target.value })}>
                {["A4", "A5", "Letter", "Thermal80", "Thermal58"].map((o) =>
                  <option key={o}>{tl(String(o ?? ""))}</option>)}</select></label>
              <label>{tl("Orientation")}<select className={inputCls}
                value={layout.orientation}
                onChange={(e) => setLayout({ ...layout, orientation: e.target.value })}>
                {["portrait", "landscape"].map((o) =>
                  <option key={o}>{tl(String(o ?? ""))}</option>)}</select></label>
            </div>
            {(["show_logo", "show_school_address", "show_signature"] as const)
              .map((k) => (
                <label key={k} className="flex items-center gap-3 min-h-[44px]">
                  <input type="checkbox" checked={layout[k]}
                    onChange={(e) => setLayout({ ...layout, [k]: e.target.checked })} />
                  {k.replaceAll("_", " ")}</label>
              ))}
            <label className="block">{tl("Footer text")}<input className={inputCls}
              value={layout.footer_text || ""}
              onChange={(e) => setLayout({ ...layout, footer_text: e.target.value })} /></label>
            <Button className="mt-3 min-h-[48px]"
              onClick={() => act(() => updateReportLayout(layout),
                tl("Report layout saved"))}>{tl("Save report layout")}</Button>
          </section>
        )}

        <section className="border rounded p-4 mt-4">
          <h2 className="font-semibold">{tl("Modules")}</h2>
          <p className="text-sm">{tl("Turn optional modules off for this school. Students, fees and payments always stay on.")}</p>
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
          <h2 className="font-semibold">{tl("Custom student fields")}</h2>
          <div className="grid sm:grid-cols-2 gap-3 mt-2">
            <label>{tl("Key (e.g. blood_group)")}<input className={inputCls}
              value={field.field_key}
              onChange={(e) => setField({ ...field, field_key: e.target.value })} /></label>
            <label>{tl("Label")}<input className={inputCls} value={field.label}
              onChange={(e) => setField({ ...field, label: e.target.value })} /></label>
            <label>{tl("Type")}<select className={inputCls} value={field.field_type}
              onChange={(e) => setField({ ...field, field_type: e.target.value })}>
              {FIELD_TYPES.map((t) => <option key={t}>{tl(String(t ?? ""))}</option>)}</select></label>
            <label>{tl("Options (select only, comma separated)")}<input className={inputCls}
              value={field.options}
              onChange={(e) => setField({ ...field, options: e.target.value })} /></label>
          </div>
          <label className="flex items-center gap-3 min-h-[44px]">
            <input type="checkbox" checked={field.is_required}
              onChange={(e) => setField({ ...field, is_required: e.target.checked })} />
            {tl("Required")}</label>
          <Button className="min-h-[48px]" onClick={() => act(async () => {
            await createCustomField({ ...field,
              options: field.options.split(",").map((s) => s.trim()).filter(Boolean) });
            setField({ ...field, field_key: "", label: "", options: "" });
          }, tl("Field added"))}>{tl("Add field")}</Button>
          <div className="mt-3 space-y-2">
            {fields.map((f) => (
              <div key={f.id} className="border rounded p-3 flex flex-wrap gap-2 items-center">
                <span className="flex-1 min-w-[200px]"><strong>{tl(String(f.label ?? ""))}</strong>{" "}
                  <code>{f.field_key}</code> · {f.field_type}
                  {f.is_required ? tl(" · required") : ""}
                  {f.options.length ? ` · ${f.options.join("/")}` : ""}</span>
                <Button variant="secondary" className="min-h-[44px]"
                  onClick={() => {
                    if (confirm(tlf("Delete field \"{0}\" and its values?", f.label)))
                      act(() => deleteCustomField(f.id), tl("Field deleted"));
                  }}>{tl("Delete")}</Button>
              </div>
            ))}
            {fields.length === 0 && <p className="text-sm">{tl("No custom fields yet.")}</p>}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
