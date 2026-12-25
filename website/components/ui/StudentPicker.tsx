"use client";
/** Searchable student picker: type name / class / admission no., pick
 * from live results. Replaces raw student-ID text inputs. */
import React, { useEffect, useRef, useState } from "react";
import { getStudents } from "@/lib/api";

export interface PickedStudent {
  id: number;
  student_id: string;
  full_name: string;
  class_name?: string;
  section?: string;
}

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export function StudentPicker({
  value, onPick, placeholder = "Search student by name, class or admission no.",
}: {
  value: PickedStudent | null;
  onPick: (s: PickedStudent | null) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedStudent[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const timer = useRef<any>(null);

  useEffect(() => {
    if (!open) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res: any = await getStudents({
          search: query.trim() || undefined, page_size: 20,
        } as any);
        const items = res.items || res.students || [];
        setResults(items.map((s: any) => ({
          id: s.id, student_id: s.student_id,
          full_name: s.full_name || `${s.first_name} ${s.last_name || ""}`.trim(),
          class_name: s.class_name, section: s.section,
        })));
      } catch { setResults([]); }
      finally { setLoading(false); }
    }, 300);
    return () => clearTimeout(timer.current);
  }, [query, open]);

  if (value) {
    return (
      <div className="mt-1 flex items-center justify-between gap-2 border rounded px-3 min-h-[44px] bg-white">
        <span className="text-sm">
          <strong>{value.full_name}</strong>
          {value.class_name ? ` · ${value.class_name}${value.section ? `-${value.section}` : ""}` : ""}
          {` · ${value.student_id}`}
        </span>
        <button type="button" className="text-sm underline min-h-[44px] px-2"
          onClick={() => { onPick(null); setQuery(""); setOpen(true); }}>
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input className={inputCls} value={query} placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }} />
      {open && (
        <div className="absolute z-20 mt-1 w-full max-h-64 overflow-auto border rounded bg-white shadow-lg">
          {loading && <p className="p-3 text-sm text-gray-500">Searching…</p>}
          {!loading && results.map((s) => (
            <button key={s.id} type="button"
              className="block w-full text-left px-3 py-2 min-h-[44px] hover:bg-gray-50 text-sm"
              onClick={() => { onPick(s); setOpen(false); }}>
              <strong>{s.full_name}</strong>
              {s.class_name ? ` · ${s.class_name}${s.section ? `-${s.section}` : ""}` : ""}
              {` · ${s.student_id}`}
            </button>
          ))}
          {!loading && !results.length && (
            <p className="p-3 text-sm text-gray-500">
              No students match{query ? ` “${query}”` : ""}. Check the spelling,
              or add the student first from Students.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
