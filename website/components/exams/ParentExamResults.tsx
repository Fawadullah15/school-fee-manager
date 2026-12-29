"use client";
/**
 * Parent shell: online exam results for the selected child (read-only).
 * Shown inside the Results area; parents never take or create exams.
 */
import React, { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n-context";
import { asList } from "@/lib/role-api";
import { getParentOnlineExamResults, Rec } from "@/lib/phase7c-api";
import { demoParentOnlineResults } from "@/lib/role-demo";
import { fmtDateTime } from "./exam-shared";

export default function ParentExamResults({
  token, demo, childId, childName,
}: {
  token: string; demo: boolean; childId: number | null; childName?: string;
}) {
  const { tl, tlf } = useLanguage();
  const [rows, setRows] = useState<Rec[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let cancelled = false;
    setRows(null); setErr("");
    if (demo) {
      setRows(childId === 2 ? [] : demoParentOnlineResults);
      return;
    }
    if (!childId) { setRows([]); return; }
    getParentOnlineExamResults(token, childId)
      .then((data) => { if (!cancelled) setRows(asList(data)); })
      .catch((e2: any) => {
        if (!cancelled) {
          setErr(e2?.message || tl("Online exam results could not be loaded."));
          setRows([]);
        }
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, token, childId]);

  return (
    <section className="role-card">
      <h2>
        {tl("Online exam results")}
        {childName ? ` — ${childName}` : ""}
      </h2>
      {err && <div className="role-alert role-alert--error" role="alert" style={{ marginBottom: "1rem" }}>{tl(err)}</div>}
      {rows === null ? (
        <p>{tl("Loading results…")}</p>
      ) : rows.length === 0 ? (
        <p style={{ fontSize: ".95rem" }}>
          {tl("No online exam results yet. Results will appear here after your child attempts an online exam.")}
        </p>
      ) : (
        rows.map((r, i) => (
          <div key={r.id ?? r.exam_id ?? i} style={{
            display: "flex", flexWrap: "wrap", gap: ".75rem", alignItems: "center",
            padding: ".8rem 0", borderBottom: "1px solid var(--color-border)",
          }}>
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              <strong>{r.title || r.exam_title}</strong>
              <div style={{ fontSize: ".88rem", color: "var(--color-text-secondary)" }}>
                {[r.subject, r.class_name].filter(Boolean).join(" · ")}
                {(r.submitted_at || r.attempted_at) && (
                  <>{" · "}{fmtDateTime(r.submitted_at || r.attempted_at)}</>
                )}
              </div>
            </div>
            <span style={{ fontSize: "1.25rem", fontWeight: 800 }}>
              {r.score}/{r.total_marks}
            </span>
            {r.percentage != null && <span>{r.percentage}%</span>}
            <span className={`badge ${r.passed ? "badge-success" : "badge-error"}`}>
              {r.passed ? tl("PASS") : tl("FAIL")}
            </span>
            {r.rank != null && <span className="badge badge-neutral">{tlf("Rank {0}", r.rank)}</span>}
          </div>
        ))
      )}
    </section>
  );
}
