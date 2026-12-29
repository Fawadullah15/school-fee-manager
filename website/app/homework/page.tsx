"use client";

/**
 * Phase 5: Homework Diary (staff).
 * Add/edit/delete homework per class (optionally one section), subject
 * and date. Published entries are visible to parents of that class in
 * the Parent Portal (/parent); drafts stay hidden.
 */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useLanguage } from "@/lib/i18n-context";
import {
  getAvailableClasses, getHomework, createHomework,
  updateHomework, deleteHomework,
} from "@/lib/api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export default function HomeworkPage() {
  const { success, error } = useToast();
  const { t , tl} = useLanguage();
  const today = new Date().toISOString().slice(0, 10);
  const [classes, setClasses] = useState<string[]>([]);
  const [entries, setEntries] = useState<any[]>([]);
  const [filterClass, setFilterClass] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    class_name: "", section: "", subject: "", title: "",
    description: "", homework_date: today, due_date: "",
    is_published: true,
  });

  const load = useCallback(async () => {
    try {
      setEntries(await getHomework(
        filterClass ? { class_name: filterClass } : undefined));
    } catch { error(tl("Could not load homework")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterClass]);

  useEffect(() => {
    getAvailableClasses().then((c) => {
      setClasses(c);
      if (c.length) setForm((f) => ({ ...f, class_name: f.class_name || c[0] }));
    }).catch(() => error(tl("Could not load classes")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { load(); }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setForm({
      class_name: classes[0] || "", section: "", subject: "", title: "",
      description: "", homework_date: today, due_date: "",
      is_published: true,
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const payload: Record<string, any> = {
      class_name: form.class_name,
      section: form.section.trim() || null,
      subject: form.subject.trim(),
      title: form.title.trim() || null,
      description: form.description.trim(),
      homework_date: form.homework_date,
      due_date: form.due_date || null,
      is_published: form.is_published,
    };
    try {
      if (editingId) await updateHomework(editingId, payload);
      else await createHomework(payload);
      success(t("homeworkSaved"));
      resetForm();
      load();
    } catch { error(tl("Could not save homework")); }
    setBusy(false);
  };

  const startEdit = (entry: any) => {
    setEditingId(entry.id);
    setForm({
      class_name: entry.class_name, section: entry.section || "",
      subject: entry.subject, title: entry.title || "",
      description: entry.description,
      homework_date: entry.homework_date, due_date: entry.due_date || "",
      is_published: entry.is_published,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const remove = async (entry: any) => {
    if (!window.confirm(`${t("delete")}: ${entry.subject} (${entry.homework_date})?`)) return;
    try {
      await deleteHomework(entry.id);
      success(t("homeworkDeleted"));
      if (editingId === entry.id) resetForm();
      load();
    } catch { error(tl("Could not delete homework")); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{t("homework")}</h1>

        <form onSubmit={save} className="border rounded p-4 space-y-3 bg-white">
          <h2 className="text-lg font-semibold">
            {editingId ? t("editHomework") : t("addHomework")}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-sm">{t("classLabel")}
              <select className={inputCls} required value={form.class_name}
                onChange={(e) => setForm({ ...form, class_name: e.target.value })}>
                {classes.map((c) => <option key={c} value={c}>{tl(String(c ?? ""))}</option>)}
                {!classes.length && <option value="">{t("loading")}</option>}
              </select>
            </label>
            <label className="text-sm">{t("section")} ({t("optional")})
              <input className={inputCls} value={form.section}
                placeholder={t("sectionAllHint")}
                onChange={(e) => setForm({ ...form, section: e.target.value })} />
            </label>
            <label className="text-sm">{t("subject")}
              <input className={inputCls} required value={form.subject}
                placeholder={tl("Mathematics")}
                onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            </label>
            <label className="text-sm">{t("titleLabel")} ({t("optional")})
              <input className={inputCls} value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>
            <label className="text-sm">{t("date")}
              <input type="date" className={inputCls} required
                value={form.homework_date}
                onChange={(e) => setForm({ ...form, homework_date: e.target.value })} />
            </label>
            <label className="text-sm">{t("dueDate")} ({t("optional")})
              <input type="date" className={inputCls} value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
            </label>
            <label className="text-sm">{t("status")}
              <select className={inputCls}
                value={form.is_published ? "published" : "draft"}
                onChange={(e) => setForm({ ...form, is_published: e.target.value === "published" })}>
                <option value="published">{t("published")}</option>
                <option value="draft">{t("draft")}</option>
              </select>
            </label>
          </div>
          <label className="text-sm block">{t("homeworkDescription")}
            <textarea className={inputCls} required rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>{t("save")}</Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                {t("cancel")}
              </Button>
            )}
          </div>
        </form>

        <div className="flex flex-wrap gap-3 items-end">
          <label className="text-sm">{t("classLabel")}
            <select className="block mt-1 border rounded px-3 py-2 min-h-[44px]"
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}>
              <option value="">{t("allClasses")}</option>
              {classes.map((c) => <option key={c} value={c}>{tl(String(c ?? ""))}</option>)}
            </select>
          </label>
          <Button variant="outline" onClick={load}>{t("refresh")}</Button>
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">{t("date")}</th>
              <th className="p-3">{t("classSection")}</th>
              <th className="p-3">{t("subject")}</th>
              <th className="p-3">{t("description")}</th>
              <th className="p-3">{t("dueDate")}</th>
              <th className="p-3">{t("status")}</th>
              <th className="p-3">{t("actions")}</th>
            </tr></thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b align-top">
                  <td className="p-3 whitespace-nowrap">{entry.homework_date}</td>
                  <td className="p-3 whitespace-nowrap">
                    {entry.class_name}{entry.section ? ` ${entry.section}` : ` (${t("allSections")})`}
                  </td>
                  <td className="p-3">{entry.subject}
                    {entry.title ? <div className="text-gray-500">{entry.title}</div> : null}
                  </td>
                  <td className="p-3" style={{ whiteSpace: "pre-wrap" }}>{entry.description}</td>
                  <td className="p-3 whitespace-nowrap">{entry.due_date || "—"}</td>
                  <td className="p-3">{entry.is_published ? t("published") : t("draft")}</td>
                  <td className="p-3 whitespace-nowrap">
                    <button type="button" className="px-3 py-2 border rounded min-h-[44px] mr-2"
                      onClick={() => startEdit(entry)}>{t("edit")}</button>
                    <button type="button" className="px-3 py-2 border rounded min-h-[44px] text-red-700"
                      onClick={() => remove(entry)}>{t("delete")}</button>
                  </td>
                </tr>
              ))}
              {!entries.length && (
                <tr><td className="p-4" colSpan={7}>{t("noHomeworkYet")}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
