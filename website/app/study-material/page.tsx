"use client";

/**
 * Phase 6B: Study Material / Syllabus (staff).
 * Entries per class (optionally one section) and subject, with chapter
 * and an optional file/link. Entries marked visible appear in the
 * Parent Portal for parents of that class; hidden entries stay staff-only.
 */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getAvailableClasses } from "@/lib/api";
import {
  createStudyMaterial, deleteStudyMaterial, getStudyMaterial,
  updateStudyMaterial,
} from "@/lib/phase6b-api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const TYPES = ["Syllabus", "Notes", "Worksheet", "Video", "Link", "Other"];

export default function StudyMaterialPage() {
  const { success, error } = useToast();
  const [classes, setClasses] = useState<string[]>([]);
  const [entries, setEntries] = useState<any[]>([]);
  const [filterClass, setFilterClass] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    class_name: "", section: "", subject: "", chapter: "", title: "",
    description: "", material_type: "Syllabus", file_url: "",
    is_parent_visible: true,
  });

  const load = useCallback(async () => {
    try {
      setEntries(await getStudyMaterial(
        filterClass ? { class_name: filterClass } : undefined));
    } catch { error("Could not load study material"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterClass]);

  useEffect(() => {
    getAvailableClasses().then((c) => {
      setClasses(c);
      if (c.length) setForm((f) => ({ ...f, class_name: f.class_name || c[0] }));
    }).catch(() => error("Could not load classes"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { load(); }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      class_name: classes[0] || "", section: "", subject: "", chapter: "",
      title: "", description: "", material_type: "Syllabus", file_url: "",
      is_parent_visible: true,
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const payload = {
      class_name: form.class_name,
      section: form.section.trim() || null,
      subject: form.subject.trim(),
      chapter: form.chapter.trim() || null,
      title: form.title.trim(),
      description: form.description.trim() || null,
      material_type: form.material_type,
      file_url: form.file_url.trim() || null,
      is_parent_visible: form.is_parent_visible,
    };
    try {
      if (editingId) await updateStudyMaterial(editingId, payload);
      else await createStudyMaterial(payload);
      success("Study material saved");
      resetForm();
      load();
    } catch (err: any) {
      error(err?.message || "Could not save study material");
    }
    setBusy(false);
  };

  const startEdit = (entry: any) => {
    setEditingId(entry.id);
    setForm({
      class_name: entry.class_name, section: entry.section || "",
      subject: entry.subject, chapter: entry.chapter || "",
      title: entry.title, description: entry.description || "",
      material_type: entry.material_type || "Notes",
      file_url: entry.file_url || "",
      is_parent_visible: !!entry.is_parent_visible,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const remove = async (entry: any) => {
    if (!window.confirm(`Delete: ${entry.title}?`)) return;
    try {
      await deleteStudyMaterial(entry.id);
      success("Study material deleted");
      if (editingId === entry.id) resetForm();
      load();
    } catch { error("Could not delete study material"); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold">Study Material</h1>
          <p className="text-sm text-gray-500">
            Syllabus, notes and links per class and subject. Visible entries
            appear in the Parent Portal.
          </p>
        </div>

        <form onSubmit={save} className="border rounded p-4 space-y-3 bg-white">
          <h2 className="text-lg font-semibold">
            {editingId ? "Edit entry" : "Add entry"}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-sm">Class
              <select className={inputCls} required value={form.class_name}
                onChange={(e) => setForm({ ...form, class_name: e.target.value })}>
                {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                {!classes.length && <option value="">Loading…</option>}
              </select>
            </label>
            <label className="text-sm">Section (optional)
              <input className={inputCls} value={form.section}
                placeholder="Blank = all sections"
                onChange={(e) => setForm({ ...form, section: e.target.value })} />
            </label>
            <label className="text-sm">Subject
              <input className={inputCls} required value={form.subject}
                placeholder="Mathematics"
                onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            </label>
            <label className="text-sm">Chapter (optional)
              <input className={inputCls} value={form.chapter}
                placeholder="Chapter 1: Fractions"
                onChange={(e) => setForm({ ...form, chapter: e.target.value })} />
            </label>
            <label className="text-sm">Title
              <input className={inputCls} required value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>
            <label className="text-sm">Type
              <select className={inputCls} value={form.material_type}
                onChange={(e) => setForm({ ...form, material_type: e.target.value })}>
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="text-sm">File / link (optional)
              <input className={inputCls} value={form.file_url} type="url"
                placeholder="https://…"
                onChange={(e) => setForm({ ...form, file_url: e.target.value })} />
            </label>
            <label className="text-sm">Parent / student visible
              <select className={inputCls}
                value={form.is_parent_visible ? "visible" : "hidden"}
                onChange={(e) => setForm({
                  ...form, is_parent_visible: e.target.value === "visible",
                })}>
                <option value="visible">Visible to parents</option>
                <option value="hidden">Hidden (staff only)</option>
              </select>
            </label>
          </div>
          <label className="text-sm block">Description (optional)
            <textarea className={inputCls} rows={3} value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>Save</Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel
              </Button>
            )}
          </div>
        </form>

        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-sm">Class
            <select className="block mt-1 border rounded px-3 py-2 min-h-[44px]"
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}>
              <option value="">All classes</option>
              {classes.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <Button variant="outline" onClick={load}>Refresh</Button>
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">Class</th>
              <th className="p-3">Subject / Chapter</th>
              <th className="p-3">Title</th>
              <th className="p-3">Type</th>
              <th className="p-3">Visible</th>
              <th className="p-3">Actions</th>
            </tr></thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b align-top">
                  <td className="p-3 whitespace-nowrap">
                    {entry.class_name}
                    {entry.section ? ` ${entry.section}` : " (all sections)"}
                  </td>
                  <td className="p-3">{entry.subject}
                    {entry.chapter
                      ? <div className="text-gray-500">{entry.chapter}</div>
                      : null}
                  </td>
                  <td className="p-3">
                    {entry.file_url ? (
                      <a className="text-blue-700 underline" href={entry.file_url}
                        target="_blank" rel="noreferrer">{entry.title}</a>
                    ) : entry.title}
                    {entry.description
                      ? <div className="text-gray-500"
                          style={{ whiteSpace: "pre-wrap" }}>
                          {entry.description}
                        </div>
                      : null}
                  </td>
                  <td className="p-3">{entry.material_type}</td>
                  <td className="p-3">
                    {entry.is_parent_visible ? "Parents" : "Hidden"}
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <button type="button"
                      className="px-3 py-2 border rounded min-h-[44px] mr-2"
                      onClick={() => startEdit(entry)}>Edit</button>
                    <button type="button"
                      className="px-3 py-2 border rounded min-h-[44px] text-red-700"
                      onClick={() => remove(entry)}>Delete</button>
                  </td>
                </tr>
              ))}
              {!entries.length && (
                <tr><td className="p-4" colSpan={6}>
                  No study material yet.
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
