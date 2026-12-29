"use client";

/**
 * Phase 3: Schools & Plan (multi-school + licensing screen).
 * - Everyone sees their own school, plan and usage.
 * - Super-admin sees all schools, can create a school + its admin,
 *   and switch the active school (X-School-Id header via localStorage).
 * - Plan enforcement is OFF unless LICENSE_AUTH_ENABLED=true on the
 *   server; this screen only displays tiers/limits (no prices).
 */
import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { fetchFromApi } from "@/lib/api";
import { Building2, HelpCircle } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

type SchoolInfo = {
  id: number;
  name: string;
  slug: string;
  is_active: boolean;
  plan: string;
  plan_expires_at: string | null;
  expired: boolean;
  usage: { students: number; users: number };
  limits: { max_students: number | null; max_users: number | null; features: string[] };
  licensing_enforced: boolean;
  is_super_admin?: boolean;
  current_role?: string;
};

const card: React.CSSProperties = {
  background: "#fff", border: "1px solid #E2E8F0", borderRadius: 12,
  padding: 16, marginBottom: 16,
};
const input: React.CSSProperties = {
  display: "block", width: "100%", minHeight: 44, margin: "6px 0 12px",
  padding: "8px 10px", border: "1px solid #CBD5E1", borderRadius: 8,
  fontSize: 16,
};
const button: React.CSSProperties = {
  minHeight: 44, padding: "8px 16px", borderRadius: 8, border: "none",
  background: "#111827", color: "#fff", cursor: "pointer", fontWeight: 600,
};

export default function SchoolsSettingsPage() {
  const { tl , tlf } = useLanguage();
  const [current, setCurrent] = useState<SchoolInfo | null>(null);
  const [schools, setSchools] = useState<SchoolInfo[]>([]);
  const [error, setError] = useState<string>("");
  const [notice, setNotice] = useState<string>("");
  const [form, setForm] = useState({
    name: "", plan: "Trial", admin_name: "", admin_username: "", admin_pin: "",
  });

  const load = async () => {
    try {
      const cur = await fetchFromApi<SchoolInfo>("/schools/current");
      setCurrent(cur);
      const all = await fetchFromApi<SchoolInfo[]>("/schools");
      setSchools(all);
    } catch (e: any) {
      setError(e?.message || tl("Could not load school information."));
    }
  };

  useEffect(() => { load(); }, []);

  const switchSchool = (id: number) => {
    localStorage.setItem("sfm_school_id", String(id));
    window.location.reload();
  };

  const createSchool = async () => {
    setError(""); setNotice("");
    try {
      const created = await fetchFromApi<SchoolInfo>("/schools", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setNotice(tlf("School created: {0} (plan {1}).", created.name, created.plan));
      setForm({ name: "", plan: "Trial", admin_name: "", admin_username: "", admin_pin: "" });
      load();
    } catch (e: any) {
      setError(e?.message || tl("Could not create the school."));
    }
  };

  const bootstrap = async () => {
    setError(""); setNotice("");
    try {
      await fetchFromApi("/schools/bootstrap-super-admin", { method: "POST" });
      setNotice(tl("You are now the platform super administrator."));
      load();
    } catch (e: any) {
      setError(e?.message || tl("Super administrator already exists."));
    }
  };

  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Schools & Plan")}
        description={tl("Your school, plan limits and usage. Super administrator can manage all schools.")}
        icon={<Building2 size={24} color="#fff" />}
        accentColor="#2563EB"
        accentBg="#EFF6FF"
        tag={tl("Multi-School")}
      >
        {error && <div style={{ ...card, borderColor: "#FCA5A5" }}>{tl(String(error ?? ""))}</div>}
        {notice && <div style={{ ...card, borderColor: "#6EE7B7" }}>{tl(String(notice ?? ""))}</div>}

        {current && (
          <div style={card}>
            <h3 style={{ marginTop: 0 }}>{current.name}</h3>
            <p>{tl("Plan:")} <strong>{tl(String(current.plan ?? ""))}</strong>
              {current.plan_expires_at ? tlf(" (expires {0})", current.plan_expires_at.slice(0, 10)) : ""}
              {current.expired ? tl(" — expired") : ""}</p>
            <p>{tl("Students:")} {current.usage.students}
              {current.limits.max_students ? ` / ${current.limits.max_students}` : tl("(unlimited)")}
              {" · "}{tl("Staff users:")}{' '}{current.usage.users}
              {current.limits.max_users ? ` / ${current.limits.max_users}` : tl("(unlimited)")}</p>
            <p>{current.licensing_enforced
              ? tl("Licensing is enforced on this server.")
              : tl("Licensing enforcement is currently OFF — all features are open.")}</p>
            {!current.is_super_admin && (current.current_role === "Administrator" || current.current_role === "Admin") && (
              <button style={button} onClick={bootstrap}>
                {tl("Become platform super administrator (first time only)")} </button>
            )}
          </div>
        )}

        {current?.is_super_admin && (
          <>
            <div style={card}>
              <h3 style={{ marginTop: 0 }}>{tl("All schools")}</h3>
              {schools.map((s) => (
                <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid #F1F5F9" }}>
                  <span>{s.name} — {tl(String(s.plan ?? ""))} — {s.usage.students}  {tl("students")}{s.is_active ? "" : tl("(disabled)")}</span>
                  <button style={button} onClick={() => switchSchool(s.id)}>{tl("Open")}</button>
                </div>
              ))}
            </div>
            <div style={card}>
              <h3 style={{ marginTop: 0 }}>{tl("Create a new school")}</h3>
              <label>{tl("School name")} <input style={input} value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label>{tl("Plan")} <select style={input} value={form.plan}
                  onChange={(e) => setForm({ ...form, plan: e.target.value })}>
                  <option>{tl("Trial")}</option><option>{tl("Basic")}</option><option>{tl("Pro")}</option>
                </select></label>
              <label>{tl("School admin name")} <input style={input} value={form.admin_name}
                  onChange={(e) => setForm({ ...form, admin_name: e.target.value })} /></label>
              <label>{tl("School admin username")} <input style={input} value={form.admin_username}
                  onChange={(e) => setForm({ ...form, admin_username: e.target.value })} /></label>
              <label>{tl("School admin PIN")} <input style={input} type="password" value={form.admin_pin}
                  onChange={(e) => setForm({ ...form, admin_pin: e.target.value })} /></label>
              <button style={button} onClick={createSchool}>{tl("Create school")}</button>
            </div>
          </>
        )}

        <div style={card}>
          <h3 style={{ marginTop: 0 }}><HelpCircle size={18} />  {tl("Help & feedback")}</h3>
          <p>{tl("See the product page and guide for help. For support, contact your provider (support contact to be added before launch).")}</p>
          <p><a href="/landing">{tl("Open product page")}</a></p>
        </div>
      </SettingsPageShell>
    </AppShell>
  );
}
