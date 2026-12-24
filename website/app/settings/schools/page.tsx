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
  background: "#2563EB", color: "#fff", cursor: "pointer", fontWeight: 600,
};

export default function SchoolsSettingsPage() {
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
      setError(e?.message || "Could not load school information.");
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
      setNotice(`School created: ${created.name} (plan ${created.plan}).`);
      setForm({ name: "", plan: "Trial", admin_name: "", admin_username: "", admin_pin: "" });
      load();
    } catch (e: any) {
      setError(e?.message || "Could not create the school.");
    }
  };

  const bootstrap = async () => {
    setError(""); setNotice("");
    try {
      await fetchFromApi("/schools/bootstrap-super-admin", { method: "POST" });
      setNotice("You are now the platform super administrator.");
      load();
    } catch (e: any) {
      setError(e?.message || "Super administrator already exists.");
    }
  };

  return (
    <AppShell>
      <SettingsPageShell
        title="Schools & Plan"
        description="Your school, plan limits and usage. Super administrator can manage all schools."
        icon={<Building2 size={24} color="#fff" />}
        accentColor="#2563EB"
        accentBg="#EFF6FF"
        tag="Multi-School"
      >
        {error && <div style={{ ...card, borderColor: "#FCA5A5" }}>{error}</div>}
        {notice && <div style={{ ...card, borderColor: "#6EE7B7" }}>{notice}</div>}

        {current && (
          <div style={card}>
            <h3 style={{ marginTop: 0 }}>{current.name}</h3>
            <p>Plan: <strong>{current.plan}</strong>
              {current.plan_expires_at ? ` (expires ${current.plan_expires_at.slice(0, 10)})` : ""}
              {current.expired ? " — expired" : ""}</p>
            <p>Students: {current.usage.students}
              {current.limits.max_students ? ` / ${current.limits.max_students}` : " (unlimited)"}
              {" · "}Staff users: {current.usage.users}
              {current.limits.max_users ? ` / ${current.limits.max_users}` : " (unlimited)"}</p>
            <p>{current.licensing_enforced
              ? "Licensing is enforced on this server."
              : "Licensing enforcement is currently OFF — all features are open."}</p>
            {!current.is_super_admin && (
              <button style={button} onClick={bootstrap}>
                Become platform super administrator (first time only)
              </button>
            )}
          </div>
        )}

        {current?.is_super_admin && (
          <>
            <div style={card}>
              <h3 style={{ marginTop: 0 }}>All schools</h3>
              {schools.map((s) => (
                <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 0", borderBottom: "1px solid #F1F5F9" }}>
                  <span>{s.name} — {s.plan} — {s.usage.students} students{s.is_active ? "" : " (disabled)"}</span>
                  <button style={button} onClick={() => switchSchool(s.id)}>Open</button>
                </div>
              ))}
            </div>
            <div style={card}>
              <h3 style={{ marginTop: 0 }}>Create a new school</h3>
              <label>School name
                <input style={input} value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label>Plan
                <select style={input} value={form.plan}
                  onChange={(e) => setForm({ ...form, plan: e.target.value })}>
                  <option>Trial</option><option>Basic</option><option>Pro</option>
                </select></label>
              <label>School admin name
                <input style={input} value={form.admin_name}
                  onChange={(e) => setForm({ ...form, admin_name: e.target.value })} /></label>
              <label>School admin username
                <input style={input} value={form.admin_username}
                  onChange={(e) => setForm({ ...form, admin_username: e.target.value })} /></label>
              <label>School admin PIN
                <input style={input} type="password" value={form.admin_pin}
                  onChange={(e) => setForm({ ...form, admin_pin: e.target.value })} /></label>
              <button style={button} onClick={createSchool}>Create school</button>
            </div>
          </>
        )}

        <div style={card}>
          <h3 style={{ marginTop: 0 }}><HelpCircle size={18} /> Help & feedback</h3>
          <p>See the product page and guide for help. For support, contact
            your provider (support contact to be added before launch).</p>
          <p><a href="/landing">Open product page</a></p>
        </div>
      </SettingsPageShell>
    </AppShell>
  );
}
