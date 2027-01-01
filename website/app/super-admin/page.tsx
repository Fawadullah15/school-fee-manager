"use client";

/** Super Admin centre: one platform, one final admin (Fawadullah).
 * Schools, demo leads, manual payments, expiry, suspend, support
 * tickets and platform audit. Server allows super-admin only.
 * Payment/expiry enforcement stays OFF until owner approval. */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { fetchFromApi } from "@/lib/api";
import { useLanguage } from "@/lib/i18n-context";
import { Building2, CheckCircle2, Circle, Crown, LifeBuoy, ReceiptText, School, ScrollText, Sparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { enterSchoolContext } from "@/lib/platform-mode";
import type { PlatformTab } from "@/components/layout/PlatformSidebar";

type School = any;
const card: React.CSSProperties = { background: "#fff", border: "1px solid #E2E8F0", borderRadius: 16, padding: 18, marginBottom: 16 };
const input: React.CSSProperties = { display: "block", width: "100%", minHeight: 48, margin: "6px 0 12px", padding: "10px 12px", border: "1px solid #CBD5E1", borderRadius: 10, fontSize: 16, background: "#fff", color: "#111827" };
const btn: React.CSSProperties = { minHeight: 48, padding: "10px 18px", borderRadius: 999, border: "none", background: "#0F766E", color: "#fff", cursor: "pointer", fontWeight: 700, fontSize: 15 };
const btnSoft: React.CSSProperties = { ...btn, background: "#EEF2FF", color: "#1E3A8A" };
const btnDanger: React.CSSProperties = { ...btn, background: "#B91C1C" };
const chip: React.CSSProperties = { display: "inline-block", padding: "3px 10px", borderRadius: 999, background: "#ECFDF5", color: "#065F46", fontWeight: 700, fontSize: 13 };

export default function SuperAdminPage() {
  const { tl, tlf } = useLanguage();
  const router = useRouter();
  const [tab, setTab] = useState<PlatformTab>("schools");
  const [overview, setOverview] = useState<any>(null);
  const [schools, setSchools] = useState<School[]>([]);
  const [leads, setLeads] = useState<School[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [audit, setAudit] = useState<any[]>([]);
  const [detail, setDetail] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: "", plan: "Trial", admin_name: "", admin_username: "", admin_pin: "", contact_phone: "" });
  const [pay, setPay] = useState({ amount: "", method: "Cash", plan: "Basic", period_end: "", reference: "" });
  const [ticketForm, setTicketForm] = useState({ title: "", details: "", priority: "Normal" });
  const [convertLead, setConvertLead] = useState<any>(null);
  const [convertForm, setConvertForm] = useState({ name: "", plan: "Basic", admin_name: "", admin_username: "", admin_pin: "" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const convertRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, sc, ld, tk, au] = await Promise.all([
        fetchFromApi<any>("/super-admin/overview"),
        fetchFromApi<School[]>(`/super-admin/schools?search=${encodeURIComponent(search)}&state=${stateFilter === "expiring" ? "all" : stateFilter}`),
        fetchFromApi<School[]>("/super-admin/demo-leads"),
        fetchFromApi<any[]>("/super-admin/tickets"),
        fetchFromApi<any[]>("/super-admin/audit?limit=50"),
      ]);
      setOverview(ov);
      setSchools(stateFilter === "expiring" ? sc.filter((x: any) => x.days_left !== null && x.days_left !== undefined && x.days_left >= 0 && x.days_left <= 30) : sc);
      setLeads(ld); setTickets(tk); setAudit(au); setError("");
    } catch (e: any) {
      setError(e?.message || tl("Could not load the Super Admin centre."));
    } finally { setLoading(false); }
  }, [search, stateFilter, tl]);

  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<any>, ok: string) => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await fn(); setNotice(tl(ok)); await load(); if (detail?.id) await openDetail(detail.id, true); }
    catch (e: any) { setError(e?.message || tl("Something went wrong. Please try again.")); }
    finally { setBusy(false); }
  };

  const openDetail = async (id: number, keepOpen = false) => {
    if (!keepOpen) {
      const known = [...schools, ...leads].find((x) => x.id === id);
      setDetail({ id, name: known?.name || tl("Loading…"), payments: [] });
    }
    setDetailLoading(true); setError("");
    try { setDetail(await fetchFromApi<any>(`/super-admin/schools/${id}`)); }
    catch (e: any) { setError(e?.message || tl("Could not load school.")); if (!keepOpen) setDetail(null); }
    finally { setDetailLoading(false); }
  };
  useEffect(() => {
    if (!detail) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDetail(null); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [detail]);
  useEffect(() => { if (showCreate) createRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [showCreate]);
  useEffect(() => { if (convertLead) convertRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [convertLead]);

  const openSchoolSoftware = (s: School) => {
    try { enterSchoolContext(window.localStorage, { id: s.id, name: s.name }); } catch { /* storage unavailable */ }
    router.push("/dashboard");
  };

  const stateLabel = (s: string) => tl({ paid: "Paid", trial: "Trial", demo: "Demo", demo_expired: "Demo ended", expired: "Expired", suspended: "Suspended" }[s] || s);
  const money = (v: any) => `Rs. ${Number(v || 0).toLocaleString("en-PK")}`;
  const date = (v: any) => v ? String(v).slice(0, 10) : tl("Not set");

  const counts = overview ? [
    { label: tl("Schools"), value: overview.total_schools, go: () => { setTab("schools"); setStateFilter("all"); setSearch(""); } },
    { label: tl("Paid"), value: overview.paid_schools, go: () => { setTab("schools"); setStateFilter("paid"); } },
    { label: tl("Demo leads"), value: overview.demo_leads_new, go: () => setTab("leads") },
    { label: tl("Expiring"), value: overview.expiring_30_days, go: () => { setTab("schools"); setStateFilter("expiring"); } },
  ] : [];

  const schoolCard = (s: School, lead = false) => (
    <div key={s.id} style={{ ...card, marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <strong style={{ fontSize: 18 }}>{s.name}</strong>{" "}
          <span style={chip}>{stateLabel(s.state)}</span>{" "}
          <span style={{ ...chip, background: "#EFF6FF", color: "#1D4ED8" }}>{tl(s.plan)}</span>
          <div style={{ color: "#475569", marginTop: 6, lineHeight: 1.7 }}>
            {tl("Students:")} {s.students} · {tl("Staff users:")} {s.users} · {tl("Admin:")} {s.admin_username || tl("Not set")}
            <br />{tl("Expiry:")} {date(s.is_demo ? s.demo_expires_at : s.plan_expires_at)}
            {s.days_left !== null && s.days_left !== undefined ? ` (${tlf("{0} days left", s.days_left)})` : ""}
            <br />{tl("Access given:")} {tl("School Admin")} {s.access?.school_admin ? "✓" : "—"}
            {" · "}{tl("Teacher logins:")} {s.access?.teachers ?? 0}
            {" · "}{tl("Student logins:")} {s.access?.students ?? 0}
            {" · "}{tl("Parent logins:")} {s.access?.parents ?? 0}
            {" · "}{tl("Google Drive:")} {s.backup?.drive_connected ? tl("Connected") : tl("Not connected")}
            {lead && <><br />{s.demo_contact_name || ""} · {s.demo_contact_email || ""} · {s.contact_phone || ""}</>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
          <button style={btnSoft} disabled={detailLoading && detail?.id === s.id} onClick={() => openDetail(s.id)}>{detailLoading && detail?.id === s.id ? tl("Opening school…") : tl("Open")}</button>
          <button style={btnSoft} onClick={() => openSchoolSoftware(s)}><School size={17} /> {tl("Open school software")}</button>
          {lead && !s.converted_school_id && (
            <button style={btn} onClick={() => { setConvertLead(s); setConvertForm({ name: s.name, plan: "Basic", admin_name: s.demo_contact_name || "", admin_username: s.demo_contact_email || "", admin_pin: "" }); }}>
              {tl("Convert to real school")}
            </button>
          )}
        </div>
      </div>
      {lead && (
        <label style={{ display: "block", marginTop: 10 }}>{tl("Lead status")}
          <select style={input} disabled={busy} value={s.lead_status || "New"} onChange={(e) => act(
            () => fetchFromApi(`/super-admin/demo-leads/${s.id}`, { method: "PATCH", body: JSON.stringify({ lead_status: e.target.value }) }),
            "Lead updated.")}>
            {["New", "Contacted", "Interested", "Converted", "Not interested"].map((x) => <option key={x} value={x}>{tl(x)}</option>)}
          </select>
        </label>
      )}
    </div>
  );

  return (
    <AppShell
      variant="platform"
      platformTab={tab}
      onPlatformTab={(next) => setTab(next)}
      onCreateSchool={() => { setTab("schools"); setShowCreate(true); }}
    >
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "20px 16px 48px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: "clamp(24px,4vw,32px)", lineHeight: 1.15, overflowWrap: "anywhere", color: "#F0FDFA" }}>{tl("Platform Control")}</h1>
            <p style={{ margin: "6px 0 0", color: "#CCFBF1" }}>{tl("You give school access. Each school stays separate.")}</p>
          </div>
          <button style={{ ...btn, fontSize: 16, padding: "12px 22px" }} onClick={() => { setTab("schools"); setShowCreate(!showCreate); }} aria-expanded={showCreate}>{showCreate ? tl("Close") : tl("Create school")}</button>
        </div>
        {error && <div style={{ ...card, borderColor: "#FCA5A5", color: "#991B1B" }}>{tl(error)}</div>}
        {notice && <div style={{ ...card, borderColor: "#6EE7B7", color: "#065F46" }}>{notice}</div>}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
          {counts.map((c: any) => (
            <button type="button" key={c.label} onClick={c.go} aria-label={c.label}
              style={{ ...card, marginBottom: 0, textAlign: "center", padding: "12px 10px", flex: "1 1 40%", boxSizing: "border-box", cursor: "pointer", fontFamily: "inherit", minHeight: 76 }}>
              <div style={{ fontSize: 24, fontWeight: 800, display: "block" }}>{c.value}</div>
              <div style={{ color: "#0F766E", fontWeight: 700, display: "block" }}>{c.label} ›</div>
            </button>
          ))}
          {loading && !overview && <div style={{ ...card, marginBottom: 0, flex: "1 1 100%" }} role="status">{tl("Loading schools…")}</div>}
        </div>


        {showCreate && (
          <div style={card} ref={createRef}>
            <h2 style={{ marginTop: 0 }}>{tl("Create school and school admin access")}</h2>
            <label>{tl("School name")}<input style={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label>{tl("Plan")}<select style={input} value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
              {["Trial", "Basic", "Pro"].map((x) => <option key={x} value={x}>{tl(x)}</option>)}</select></label>
            <label>{tl("School admin name")}<input style={input} value={form.admin_name} onChange={(e) => setForm({ ...form, admin_name: e.target.value })} /></label>
            <label>{tl("School admin username")}<input style={input} value={form.admin_username} onChange={(e) => setForm({ ...form, admin_username: e.target.value })} /></label>
            <label>{tl("School admin PIN")}<input style={input} type="password" inputMode="numeric" value={form.admin_pin} onChange={(e) => setForm({ ...form, admin_pin: e.target.value })} /></label>
            <label>{tl("Phone")}<input style={input} value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} /></label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button style={btn} disabled={busy} onClick={() => act(async () => {
                await fetchFromApi("/super-admin/schools", { method: "POST", body: JSON.stringify(form) });
                setShowCreate(false); setForm({ name: "", plan: "Trial", admin_name: "", admin_username: "", admin_pin: "", contact_phone: "" });
              }, "School created.")}>{busy ? tl("Loading…") : tl("Create school")}</button>
              <button style={btnSoft} disabled={busy} onClick={() => setShowCreate(false)}>{tl("Cancel")}</button>
            </div>
          </div>
        )}

        {convertLead && (
          <div ref={convertRef} style={{ ...card, borderColor: "#FDE68A", background: "#FFFBEB" }}>
            <h2 style={{ marginTop: 0 }}>{tl("Convert demo to a clean real school")}</h2>
            <p>{tl("Demo sample data stays in the demo. The real school starts clean.")}</p>
            <label>{tl("School name")}<input style={input} value={convertForm.name} onChange={(e) => setConvertForm({ ...convertForm, name: e.target.value })} /></label>
            <label>{tl("Plan")}<select style={input} value={convertForm.plan} onChange={(e) => setConvertForm({ ...convertForm, plan: e.target.value })}>
              {["Trial", "Basic", "Pro"].map((x) => <option key={x} value={x}>{tl(x)}</option>)}</select></label>
            <label>{tl("School admin name")}<input style={input} value={convertForm.admin_name} onChange={(e) => setConvertForm({ ...convertForm, admin_name: e.target.value })} /></label>
            <label>{tl("School admin username")}<input style={input} value={convertForm.admin_username} onChange={(e) => setConvertForm({ ...convertForm, admin_username: e.target.value })} /></label>
            <label>{tl("School admin PIN")}<input style={input} type="password" inputMode="numeric" value={convertForm.admin_pin} onChange={(e) => setConvertForm({ ...convertForm, admin_pin: e.target.value })} /></label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button style={btn} disabled={busy} onClick={() => act(async () => {
                await fetchFromApi(`/super-admin/demo-leads/${convertLead.id}/convert`, { method: "POST", body: JSON.stringify(convertForm) });
                setConvertLead(null);
              }, "Demo converted to a clean real school.")}>{tl("Convert")}</button>
              <button style={btnSoft} onClick={() => setConvertLead(null)}>{tl("Cancel")}</button>
            </div>
          </div>
        )}

        {tab === "schools" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
              <input style={input} placeholder={tl("Search schools")} value={search} onChange={(e) => setSearch(e.target.value)} />
              <select style={input} value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
                <option value="all">{tl("All schools")}</option>
                {["paid", "trial", "demo", "expired", "suspended"].map((x) => <option key={x} value={x}>{stateLabel(x)}</option>)}
                <option value="expiring">{tl("Expiring")}</option>
              </select>
            </div>
            {loading && <div style={card} role="status" aria-live="polite">{tl("Loading schools…")}</div>}
            {!loading && schools.length === 0 && <div style={card}>{tl("No schools found.")}</div>}
            {schools.map((s) => schoolCard(s))}
          </>
        )}

        {tab === "leads" && (<>
          {loading && <div style={card} role="status">{tl("Loading schools…")}</div>}
          {!loading && leads.length === 0 && <div style={card}>{tl("No demo leads yet.")}</div>}
          {leads.map((s) => schoolCard(s, true))}
        </>)}

        {tab === "tickets" && (<>
          {loading && <div style={card} role="status">{tl("Loading schools…")}</div>}
          {!loading && tickets.length === 0 && <div style={card}>{tl("No support tickets yet.")}</div>}
          {tickets.map((t) => (
            <div key={t.id} style={card}>
              <strong>{t.title}</strong> <span style={chip}>{tl(t.status)}</span> <span style={chip}>{tl(t.priority)}</span>
              <div style={{ color: "#475569", margin: "6px 0" }}>{t.school_name} · {date(t.created_at)}{t.details ? ` · ${t.details}` : ""}</div>
              <select style={input} disabled={busy} value={t.status} onChange={(e) => act(
                () => fetchFromApi(`/super-admin/tickets/${t.id}`, { method: "PATCH", body: JSON.stringify({ status: e.target.value }) }),
                "Ticket updated.")}>
                {["Open", "In progress", "Waiting for school", "Resolved", "Closed"].map((x) => <option key={x} value={x}>{tl(x)}</option>)}
              </select>
            </div>
          ))}
        </>)}

        {tab === "audit" && (
          <div style={card}>
            {loading ? tl("Loading schools…") : audit.length === 0 && tl("No platform activity yet.")}
            {audit.map((a) => (
              <div key={a.id} style={{ padding: "10px 0", borderBottom: "1px solid #F1F5F9" }}>
                <strong>{tl(a.action)}</strong> · {a.school_name || ""} · {date(a.created_at)}
                <div style={{ color: "#475569" }}>{a.details || ""}{a.amount ? ` · ${money(a.amount)}` : ""}</div>
              </div>
            ))}
          </div>
        )}

        {detail && (
          <div role="presentation" onClick={() => setDetail(null)}
            style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(2,7,8,0.62)", display: "flex", alignItems: "flex-start", justifyContent: "center", overflowY: "auto", padding: "16px 12px" }}>
          <div role="dialog" aria-modal="true" aria-label={detail.name} onClick={(e) => e.stopPropagation()}
            style={{ ...card, borderColor: "#99F6E4", background: "#F0FDF9", width: "min(860px,100%)", maxHeight: "calc(100dvh - 32px)", overflowY: "auto", marginBottom: 0, boxSizing: "border-box" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0 }}>{detail.name}</h2>
              <button style={{ ...btnSoft, display: "inline-flex", alignItems: "center", gap: 6 }} onClick={() => setDetail(null)} aria-label={tl("Close")}><X size={18} /> {tl("Close")}</button>
            </div>
            {detailLoading && <p role="status" style={{ fontWeight: 700, color: "#0F766E" }}>{tl("Opening school…")}</p>}
            <p>{tl("Backup:")} {detail.backup?.last_download_at ? date(detail.backup.last_download_at) : tl("No backup downloaded yet")} · {tl("Google Drive:")} {detail.backup?.drive_connected ? tl("Connected") : tl("Not connected")}</p>
            <p>{tl("Students:")} {detail.students} · {tl("Staff users:")} {detail.users} · {tl("Plan:")} {tl(detail.plan)} · {tl("Expiry:")} {date(detail.plan_expires_at)} · {tl("Paid total:")} {money(detail.total_paid)}</p>

            <h3>{tl("School onboarding checklist")}</h3>
            <div style={{ display: "grid", gap: 8, lineHeight: 1.6 }}>
              {[
                [true, tl("School created by Super Admin")],
                [!!detail.access?.school_admin, `${tl("School Admin access given")}${detail.admin_username ? `: ${detail.admin_username}` : ""}${detail.access?.admin_last_login_at ? ` · ${tl("Last sign-in:")} ${date(detail.access.admin_last_login_at)}` : ` · ${tl("Not signed in yet")}`}`],
                [(detail.access?.teachers ?? 0) > 0, `${tl("Teacher logins given by School Admin:")} ${detail.access?.teachers ?? 0}`],
                [(detail.access?.students ?? 0) > 0, `${tl("Student logins given by School Admin:")} ${detail.access?.students ?? 0}`],
                [(detail.access?.parents ?? 0) > 0, `${tl("Parent logins given by School Admin:")} ${detail.access?.parents ?? 0}`],
              ].map(([done, label]: any, i: number) => (
                <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {done ? <CheckCircle2 size={20} color="#0F766E" /> : <Circle size={20} color="#94A3B8" />}
                  <span>{label}</span>
                </div>
              ))}
            </div>
            <p style={{ color: "#475569", lineHeight: 1.7 }}>
              {tl("Login links for this school:")} {tl("School Admin")} /admin-login · {tl("Teacher")} /teacher · {tl("Student")} /student · {tl("Parent")} /parent
              <br />{tl("The School Admin gives Teacher, Student and Parent logins from Roles & Access inside the school software.")}
            </p>
            <button style={btn} onClick={() => openSchoolSoftware(detail)}><School size={17} /> {tl("Open this school's software")}</button>

            <h3><ReceiptText size={19} /> {tl("Record payment")}</h3>
            <label>{tl("Amount")}<input style={input} inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></label>
            <label>{tl("Method")}<select style={input} value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
              {["Cash", "Bank transfer", "JazzCash", "EasyPaisa", "Other"].map((x) => <option key={x} value={x}>{tl(x)}</option>)}</select></label>
            <label>{tl("Plan")}<select style={input} value={pay.plan} onChange={(e) => setPay({ ...pay, plan: e.target.value })}>
              {["Trial", "Basic", "Pro"].map((x) => <option key={x} value={x}>{tl(x)}</option>)}</select></label>
            <label>{tl("Paid until")}<input style={input} type="date" value={pay.period_end} onChange={(e) => setPay({ ...pay, period_end: e.target.value })} /></label>
            <label>{tl("Reference")}<input style={input} value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button style={btn} onClick={() => act(() => fetchFromApi(`/super-admin/schools/${detail.id}/payments`, {
                method: "POST", body: JSON.stringify({ ...pay, period_end: pay.period_end ? `${pay.period_end}T23:59:59Z` : null }),
              }), "Payment recorded.")}>{tl("Record payment")}</button>
              <button style={btnSoft} onClick={() => act(() => fetchFromApi(`/super-admin/schools/${detail.id}/extend`, {
                method: "POST", body: JSON.stringify({ days: 365 }),
              }), "Expiry extended by one year.")}>{tl("Extend one year")}</button>
              {detail.is_active
                ? <button style={btnDanger} onClick={() => act(() => fetchFromApi(`/super-admin/schools/${detail.id}/suspend`, {
                    method: "POST", body: JSON.stringify({ reason: "Suspended by Super Admin" }),
                  }), "School suspended.")}>{tl("Suspend school")}</button>
                : <button style={btn} onClick={() => act(() => fetchFromApi(`/super-admin/schools/${detail.id}/reactivate`, { method: "POST" }),
                    "School reactivated.")}>{tl("Reactivate school")}</button>}
            </div>

            <h3>{tl("Payments")}</h3>
            {(detail.payments || []).length === 0 && <p>{tl("No payments recorded yet.")}</p>}
            {(detail.payments || []).map((p: any) => (
              <div key={p.id} style={{ padding: "8px 0", borderBottom: "1px solid #E2E8F0" }}>
                {money(p.amount)} · {tl(p.method)} · {date(p.created_at)}{p.reference ? ` · ${p.reference}` : ""}
              </div>
            ))}

            <h3><LifeBuoy size={19} /> {tl("Add support ticket")}</h3>
            <label>{tl("Title")}<input style={input} value={ticketForm.title} onChange={(e) => setTicketForm({ ...ticketForm, title: e.target.value })} /></label>
            <label>{tl("Details")}<input style={input} value={ticketForm.details} onChange={(e) => setTicketForm({ ...ticketForm, details: e.target.value })} /></label>
            <label>{tl("Priority")}<select style={input} value={ticketForm.priority} onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}>
              {["Low", "Normal", "High", "Urgent"].map((x) => <option key={x} value={x}>{tl(x)}</option>)}</select></label>
            <button style={btn} onClick={() => act(async () => {
              await fetchFromApi("/super-admin/tickets", { method: "POST", body: JSON.stringify({ school_id: detail.id, ...ticketForm }) });
              setTicketForm({ title: "", details: "", priority: "Normal" });
            }, "Ticket created.")}>{tl("Create ticket")}</button>
          </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
