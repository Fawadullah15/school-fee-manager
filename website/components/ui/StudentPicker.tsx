"use client";
/** Searchable student picker: type name / class / admission no., pick
 * from live results. Replaces raw student-ID text inputs.
 *
 * The dropdown is portalled to <body> and fixed-positioned from the
 * input's rect, flipping above when space below is short and always
 * clamped inside the viewport, so cards/modals with overflow hidden
 * can never clip it (Phase 2). Keyboard: ArrowUp/ArrowDown move,
 * Enter picks, Escape closes. */
import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getStudents } from "@/lib/api";
import { useLanguage } from "@/lib/i18n-context";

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
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedStudent[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [retryTick, setRetryTick] = useState(0);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const timer = useRef<any>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const place = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(r.width, 260), vw - 16);
    const left = Math.min(Math.max(8, r.left), vw - width - 8);
    const spaceBelow = vh - r.bottom - 12;
    const spaceAbove = r.top - 12;
    const flip = spaceBelow < 220 && spaceAbove > spaceBelow;
    setPos(flip
      ? { left, width, bottom: vh - r.top + 6, maxHeight: Math.max(140, Math.min(320, spaceAbove)) }
      : { left, width, top: r.bottom + 6, maxHeight: Math.max(140, Math.min(320, spaceBelow)) });
  }, []);

  useEffect(() => {
    if (!open) return;
    place();
    const onMove = () => place();
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    const onDown = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      if (inputRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setLoading(true);
      setFailed(false);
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
        setHighlight(-1);
      } catch {
        setResults([]);
        setFailed(true);
      } finally { setLoading(false); }
    }, 300);
    return () => clearTimeout(timer.current);
  }, [query, open, retryTick]);

  const pick = (s: PickedStudent) => {
    onPick(s);
    setOpen(false);
    setQuery("");
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { setOpen(false); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      setHighlight((h) => {
        const next = e.key === "ArrowDown" ? h + 1 : h - 1;
        return Math.max(0, Math.min(results.length - 1, next));
      });
    }
    if (e.key === "Enter" && open && highlight >= 0 && results[highlight]) {
      e.preventDefault();
      pick(results[highlight]);
    }
  };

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
          {t("changeWord")}
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        ref={inputRef} className={inputCls} value={query} placeholder={placeholder}
        role="combobox" aria-expanded={open} aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={highlight >= 0 ? `${listId}-${highlight}` : undefined}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
      />
      {open && typeof document !== "undefined" && createPortal(
        <div ref={menuRef} id={listId} role="listbox" className="student-picker-menu" style={pos}>
          {loading && <p className="p-3 text-sm text-gray-500">{t("searchingWord")}</p>}
          {!loading && failed && (
            <div className="p-3 text-sm">
              <p style={{ color: "var(--color-error)" }}>{t("studentSearchFailed")}</p>
              <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 8, minHeight: 44 }}
                onClick={() => setRetryTick((n) => n + 1)}>
                {t("retry")}
              </button>
            </div>
          )}
          {!loading && !failed && results.map((s, i) => (
            <button key={s.id} type="button" role="option" id={`${listId}-${i}`}
              aria-selected={i === highlight}
              className="student-picker-option"
              onMouseEnter={() => setHighlight(i)}
              onClick={() => pick(s)}>
              <span>
                <strong>{s.full_name}</strong>
                {s.class_name ? ` · ${s.class_name}${s.section ? `-${s.section}` : ""}` : ""}
                {` · ${s.student_id}`}
              </span>
            </button>
          ))}
          {!loading && !failed && !results.length && (
            <p className="p-3 text-sm text-gray-500">{t("noStudentsMatch")}</p>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
