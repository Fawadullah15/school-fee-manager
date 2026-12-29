"use client";
/** Phase 7B: Customization — theme colours, report layout, module
 *  toggles, custom student fields. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  CustomField, ReportLayout, createCustomField,
  deleteCustomField, getCustomFields, getModules, getReportLayout,
  updateModules, updateReportLayout,
} from "@/lib/phase7b-api";
import { useLanguage } from "@/lib/i18n-context";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  ThemeColors, isValidHexColor, formatHexColor, onColor,
  themeContrastWarnings,
} from "@/lib/theme-utils";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const COLORS = ["primary_color", "secondary_color", "accent_color",
  "sidebar_color", "sidebar_active_color",
  "background_color", "text_color"] as const;
const FIELD_TYPES = ["text", "number", "date", "boolean", "select", "textarea"];

export default function CustomizationPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  // Theme goes through ThemeProvider so preview/save/reset apply to
  // the whole software (sidebar, topbar, buttons, cards, portals)
  // and persist per school. This page used to save directly and
  // never apply, so colours appeared to do nothing.
  const {
    previewTheme: theme, setPreviewColor, saveTheme, resetToDefault,
    resetPreviewToSaved, hasUnsavedChanges,
  } = useTheme();
  const [layout, setLayout] = useState<ReportLayout | null>(null);
  const [modules, setModules] = useState<Record<string, boolean>>({});
  const [fields, setFields] = useState<CustomField[]>([]);
  const [field, setField] = useState({ field_key: "", label: "",
    field_type: "text", options: "", is_required: false });

  const load = useCallback(async () => {
    try {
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
            <p className="text-sm">{tl("Colours preview live across the whole software. Save to keep them for your school.")}</p>
            <div className="flex flex-wrap gap-3 mt-2">
              {COLORS.map((k) => (
                <label key={k} className="text-sm">{tl(k.replace("_color", "").replaceAll("_", " "))}
                  <span className="flex items-center gap-2 mt-1">
                    <input type="color" className="min-h-[44px] w-14"
                      value={isValidHexColor(String(theme[k])) ? formatHexColor(String(theme[k])) : "#173A52"}
                      onChange={(e) => setPreviewColor(k as keyof ThemeColors, e.target.value)} />
                    <code>{String(theme[k])}</code></span>
                </label>
              ))}
            </div>
            {/* Real sample: sidebar, topbar, buttons, card — text on
                each colour is contrast-safe, never the raw colour. */}
            <div className="rounded p-3 mt-3" style={{
              background: theme.background_color, color: theme.text_color,
              border: `2px solid ${theme.primary_color}` }}>
              <div className="flex flex-wrap gap-3 items-stretch">
                <div className="rounded p-3" style={{
                  background: `linear-gradient(165deg, ${theme.sidebar_color}, ${theme.sidebar_color})`,
                  color: onColor(theme.sidebar_color), minWidth: 170 }}>
                  <div style={{ fontWeight: 800, marginBottom: 8 }}>{tl("Sidebar")}</div>
                  <div className="rounded px-3 py-2" style={{
                    background: theme.sidebar_active_color,
                    color: onColor(theme.sidebar_active_color), fontWeight: 800 }}>
                    {tl("Dashboard")}</div>
                  <div className="px-3 py-2">{tl("Students")}</div>
                </div>
                <div className="flex-1" style={{ minWidth: 200 }}>
                  <div className="rounded p-3" style={{ background: theme.card_color, color: theme.text_color }}>
                    <div style={{ fontWeight: 800 }}>{tl("Preview")}</div>
                    <div className="flex flex-wrap gap-2 mt-2">
                      <span className="rounded px-4 py-2" style={{
                        background: theme.primary_color, color: onColor(theme.primary_color), fontWeight: 700 }}>
                        {tl("Primary")}</span>
                      <span className="rounded px-4 py-2" style={{
                        background: theme.secondary_color, color: onColor(theme.secondary_color), fontWeight: 700 }}>
                        {tl("Secondary")}</span>
                      <span className="rounded px-4 py-2" style={{
                        background: theme.accent_color, color: onColor(theme.accent_color), fontWeight: 700 }}>
                        {tl("Accent")}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            {themeContrastWarnings(theme).map((w) => (
              <p key={w} className="text-sm mt-2" role="alert" style={{ color: "var(--color-warning)" }}>
                {tl("Contrast check")}: {tl(w)}</p>
            ))}
            <div className="flex flex-wrap gap-2 mt-3">
              <Button className="min-h-[48px]" disabled={!hasUnsavedChanges}
                onClick={() => saveTheme(theme)}>
                {tl("Save theme")}</Button>
              <Button variant="secondary" className="min-h-[48px]" disabled={!hasUnsavedChanges}
                onClick={() => resetPreviewToSaved()}>
                {tl("Discard changes")}</Button>
              <Button variant="outline" className="min-h-[48px]"
                onClick={() => resetToDefault()}>
                {tl("Reset to default")}</Button>
            </div>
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
                  (() => { const v = e.target.checked;
                    setModules((m) => ({ ...m, [key]: v }));
                    act(() => updateModules({ [key]: v }),
                    `${key} ${v ? "on" : "off"}`); })()} />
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
