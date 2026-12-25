"use client";

/** Roles & Portal Access (/roles) — Phase 7A settings page (admin).
 * Custom roles with permission sets + assignment, auto-generated
 * credentials (PIN shown once), teacher class assignments, login
 * report, and the optional IP allow/block filter (off by default). */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getStaffUsers, getStudents } from "@/lib/api";
import { getStaffMembers } from "@/lib/phase6a-api";
import {
  assignCustomRole, checkIp, createCustomRole, createIpRule,
  createTeacherAssignment, deleteCustomRole, deleteIpRule,
  deleteTeacherAssignment, generateCredentials, getCustomRoles,
  getIpFilter, getLoginAttempts, getLoginSummary, getPermissionCatalog,
  getRoleUsers, getStudentAccounts, getTeacherAccounts,
  getTeacherAssignments, setStudentAccountActive, setTeacherAccountActive,
  unassignCustomRole, updateCustomRole, updateIpFilter,
} from "@/lib/phase7a-api";
import { ShieldCheck } from "lucide-react";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const sectionCls = "border rounded-xl p-4 mb-6 bg-white";

export default function RolesPage() {
  const { success, error } = useToast();
  const [catalog, setCatalog] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [teacherAccounts, setTeacherAccounts] = useState<any[]>([]);
  const [studentAccounts, setStudentAccounts] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [ip, setIp] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [roleForm, setRoleForm] = useState({ name: "", description: "",
    permissions: [] as string[] });
  const [editingRole, setEditingRole] = useState<number | null>(null);
  const [assign, setAssign] = useState({ role_id: "", user_id: "" });
  const [roleUsers, setRoleUsers] = useState<Record<number, any[]>>({});
  const [cred, setCred] = useState({ kind: "staff", target_id: "",
    create_parent_for_student: false });
  const [issued, setIssued] = useState<any>(null);
  const [tassign, setTassign] = useState({ teacher_account_id: "",
    class_name: "", section: "", subject: "", is_class_teacher: false });
  const [ipForm, setIpForm] = useState({ list_type: "block", cidr: "", note: "" });
  const [ipTest, setIpTest] = useState("");

  const load = useCallback(async () => {
    try {
      const [cat, r, u, s, ta, sa, asg, att, studs, sum, ipf] = await Promise.all([
        getPermissionCatalog(), getCustomRoles(), getStaffUsers(),
        getStaffMembers().catch(() => []), getTeacherAccounts(),
        getStudentAccounts(), getTeacherAssignments(), getLoginAttempts(), getStudents({ page_size: 500 } as any).catch(() => ({ items: [] })),
        getLoginSummary(7), getIpFilter(),
      ]);
      setCatalog(cat); setRoles(r); setUsers(u as any[]); setStaff(s as any[]);
      setTeacherAccounts(ta); setStudentAccounts(sa); setAssignments(asg); setStudents((studs as any)?.items || studs || []);
      setAttempts(att); setSummary(sum); setIp(ipf);
    } catch { error("Could not load roles and portal access"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try { await fn(); success(ok); await load(); }
    catch (err: any) { error(err?.message || "Something went wrong"); }
    setBusy(false);
  };

  const saveRole = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (editingRole) await updateCustomRole(editingRole, roleForm);
      else await createCustomRole(roleForm);
      setRoleForm({ name: "", description: "", permissions: [] });
      setEditingRole(null);
    }, "Role saved");
  };

  const togglePerm = (key: string) =>
    setRoleForm((f) => ({ ...f, permissions: f.permissions.includes(key)
      ? f.permissions.filter((p) => p !== key) : [...f.permissions, key] }));

  const issueCredentials = (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setIssued(null);
    generateCredentials({ kind: cred.kind, target_id: Number(cred.target_id),
      create_parent_for_student: cred.create_parent_for_student })
      .then((r) => { setIssued(r); load(); })
      .catch((err: any) => error(err?.message || "Could not generate credentials"))
      .finally(() => setBusy(false));
  };

  return (
    <AppShell>
      <SettingsPageShell
        title="Roles & Portal Access"
        description="Custom roles and permissions, teacher and student portal logins, auto-generated credentials, login report and IP filter."
        icon={<ShieldCheck size={24} color="#fff" />}
        accentColor="#7C3AED" accentBg="#F5F3FF" tag="Access Control"
        adminOnly={true}
      >
        <section className={sectionCls}>
          <h2 className="font-semibold text-lg mb-2">Custom roles</h2>
          <p className="text-sm mb-3">Custom roles add permissions on top of a
            staff member&apos;s built-in Administrator / Cashier / Viewer role.</p>
          {roles.map((r) => (
            <div key={r.id} className="border rounded p-3 mb-2">
              <strong>{r.name}</strong>{r.is_active ? "" : " (inactive)"} ·{" "}
              {r.assigned_user_count} user(s)
              <div className="text-sm">{r.permissions.join(", ") || "No permissions"}</div>
              {(roleUsers[r.id] || []).map((u) => (
                <div key={u.user_id} className="text-sm">
                  {u.name} ({u.username}){" "}
                  <button className="underline" disabled={busy} onClick={() =>
                    run(() => unassignCustomRole(r.id, u.user_id), "Role removed")}>
                    remove</button>
                </div>
              ))}
              <div className="flex gap-2 flex-wrap mt-2">
                <Button disabled={busy} onClick={() => {
                  setEditingRole(r.id);
                  setRoleForm({ name: r.name, description: r.description || "",
                    permissions: r.permissions });
                }}>Edit</Button>
                <Button disabled={busy} onClick={async () =>
                  setRoleUsers({ ...roleUsers, [r.id]: await getRoleUsers(r.id) })}>
                  Show users</Button>
                <Button disabled={busy} onClick={() =>
                  run(() => deleteCustomRole(r.id), "Role deleted")}>Delete</Button>
              </div>
            </div>
          ))}
          <form onSubmit={saveRole}>
            <label>Role name<input className={inputCls} value={roleForm.name}
              required onChange={(e) =>
                setRoleForm({ ...roleForm, name: e.target.value })} /></label>
            <label>Description<input className={inputCls}
              value={roleForm.description} onChange={(e) =>
                setRoleForm({ ...roleForm, description: e.target.value })} /></label>
            <div className="grid grid-cols-2 gap-1 my-3">
              {catalog.map((p) => (
                <label key={p.key} className="text-sm flex gap-2 items-center min-h-[44px]">
                  <input type="checkbox"
                    checked={roleForm.permissions.includes(p.key)}
                    onChange={() => togglePerm(p.key)} />
                  {p.label} <span className="text-gray-400">({p.key})</span>
                </label>
              ))}
            </div>
            <Button disabled={busy}>{editingRole ? "Save role" : "Create role"}</Button>
          </form>
          <div className="flex gap-2 flex-wrap mt-4 items-end">
            <label>Role<select className={inputCls} value={assign.role_id}
              onChange={(e) => setAssign({ ...assign, role_id: e.target.value })}>
              <option value="">Select role</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select></label>
            <label>Staff user<select className={inputCls} value={assign.user_id}
              onChange={(e) => setAssign({ ...assign, user_id: e.target.value })}>
              <option value="">Select user</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.name} ({u.username}, {u.role})</option>))}
            </select></label>
            <Button disabled={busy || !assign.role_id || !assign.user_id}
              onClick={() => run(() => assignCustomRole(
                Number(assign.role_id), Number(assign.user_id)), "Role assigned")}>
              Assign</Button>
          </div>
        </section>

        <section className={sectionCls}>
          <h2 className="font-semibold text-lg mb-2">Generate login credentials</h2>
          <p className="text-sm mb-3">This is where portal logins are issued: choose Teacher, Student or Parent, select the person, then Generate. Creates or resets the login; the PIN is shown once — copy or print the slip and give it to the person straight away. Student login: /student · Teacher: /teacher · Parent: /parent (guardian phone + PIN).</p>
          <form onSubmit={issueCredentials} className="flex gap-2 flex-wrap items-end">
            <label>For<select className={inputCls} value={cred.kind}
              onChange={(e) => setCred({ ...cred, kind: e.target.value })}>
              <option value="staff">Teacher (staff member)</option>
              <option value="student">Student</option>
              <option value="parent">Parent</option>
              <option value="staff_user">Staff user PIN reset</option>
            </select></label>
            {cred.kind === "staff" ? (
              <label>Staff member<select className={inputCls} value={cred.target_id}
                required onChange={(e) =>
                  setCred({ ...cred, target_id: e.target.value })}>
                <option value="">Select staff member</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.designation})</option>))}
              </select></label>
            ) : cred.kind === "student" || cred.kind === "parent" ? (
              <label>{cred.kind === "student" ? "Student" : "Student (parent is created/linked from guardian phone)"}
                <select className={inputCls} required value={cred.target_id}
                  onChange={(e) => setCred({ ...cred, target_id: e.target.value,
                    create_parent_for_student: cred.kind === "parent" ? true : cred.create_parent_for_student })}>
                  <option value="">Select student</option>
                  {students.map((st: any) => (
                    <option key={st.id} value={st.id}>{st.name} · {st.class_name}{st.section ? ` (${st.section})` : ""} · {st.student_id}</option>))}
                </select></label>
            ) : (
              <label>Staff user
                <select className={inputCls} required value={cred.target_id}
                  onChange={(e) => setCred({ ...cred, target_id: e.target.value })}>
                  <option value="">Select staff user</option>
                  {users.map((u: any) => <option key={u.id} value={u.id}>{u.name} ({u.username})</option>)}
                </select></label>
            )}
            {cred.kind === "parent" && (
              <label className="text-sm flex gap-2 items-center min-h-[44px]">
                <input type="checkbox" checked={cred.create_parent_for_student}
                  onChange={(e) => setCred({ ...cred,
                    create_parent_for_student: e.target.checked })} />
                ID above is a student — create/link parent from guardian phone
              </label>
            )}
            <Button disabled={busy}>Generate</Button>
          </form>
          {issued && (
            <div className="border-2 border-amber-400 rounded p-3 mt-3" role="alert">
              <strong>{issued.name}</strong> — username:{" "}
              <strong>{issued.username}</strong> · PIN:{" "}
              <strong>{issued.pin}</strong> · login page: {issued.login_path}
              <div className="text-sm">{issued.note}</div>
              <div className="flex gap-2 flex-wrap mt-2">
                <Button type="button" onClick={() => { navigator.clipboard?.writeText(`${issued.name}\nUsername: ${issued.username}\nPIN: ${issued.pin}\nLogin: ${window.location.origin}${issued.login_path}`); success("Login slip copied"); }}>Copy login slip</Button>
                <Button type="button" onClick={() => window.print()}>Print slip</Button>
              </div>
            </div>
          )}
          <h3 className="font-semibold mt-4">Teacher accounts</h3>
          {teacherAccounts.map((a) => (
            <p key={a.id} className="text-sm">{a.name} · {a.username} ·{" "}
              {a.is_active ? "active" : "disabled"}{" "}
              <button className="underline" disabled={busy} onClick={() =>
                run(() => setTeacherAccountActive(a.id, !a.is_active), "Updated")}>
                {a.is_active ? "disable" : "enable"}</button></p>
          ))}
          <h3 className="font-semibold mt-4">Student accounts</h3>
          {studentAccounts.map((a) => (
            <p key={a.id} className="text-sm">{a.name} ({a.student_code}) ·{" "}
              {a.username} · {a.class_name}{a.section ? ` (${a.section})` : ""} ·{" "}
              {a.is_active ? "active" : "disabled"}{" "}
              <button className="underline" disabled={busy} onClick={() =>
                run(() => setStudentAccountActive(a.id, !a.is_active), "Updated")}>
                {a.is_active ? "disable" : "enable"}</button></p>
          ))}
        </section>

        <section className={sectionCls}>
          <h2 className="font-semibold text-lg mb-2">Teacher class assignments</h2>
          <p className="text-sm mb-3">Teachers also see classes where the
            timetable names them. Assignments here add to that.</p>
          {assignments.map((a) => (
            <p key={a.id} className="text-sm">
              Teacher account #{a.teacher_account_id} · {a.class_name}
              {a.section ? ` (${a.section})` : ""}
              {a.subject ? ` · ${a.subject}` : ""}
              {a.is_class_teacher ? " · class teacher" : ""}{" "}
              <button className="underline" disabled={busy} onClick={() =>
                run(() => deleteTeacherAssignment(a.id), "Assignment removed")}>
                remove</button></p>
          ))}
          <div className="flex gap-2 flex-wrap items-end">
            <label>Teacher<select className={inputCls}
              value={tassign.teacher_account_id} onChange={(e) =>
                setTassign({ ...tassign, teacher_account_id: e.target.value })}>
              <option value="">Select teacher</option>
              {teacherAccounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.username})</option>))}
            </select></label>
            <label>Class<input className={inputCls} value={tassign.class_name}
              onChange={(e) => setTassign({ ...tassign, class_name: e.target.value })} /></label>
            <label>Section<input className={inputCls} value={tassign.section}
              onChange={(e) => setTassign({ ...tassign, section: e.target.value })} /></label>
            <label>Subject<input className={inputCls} value={tassign.subject}
              onChange={(e) => setTassign({ ...tassign, subject: e.target.value })} /></label>
            <label className="text-sm flex gap-2 items-center min-h-[44px]">
              <input type="checkbox" checked={tassign.is_class_teacher}
                onChange={(e) => setTassign({ ...tassign,
                  is_class_teacher: e.target.checked })} /> Class teacher</label>
            <Button disabled={busy || !tassign.teacher_account_id || !tassign.class_name}
              onClick={() => run(() => createTeacherAssignment({
                teacher_account_id: Number(tassign.teacher_account_id),
                class_name: tassign.class_name,
                section: tassign.section.trim() || null,
                subject: tassign.subject.trim() || null,
                is_class_teacher: tassign.is_class_teacher,
              }), "Class assigned")}>Assign class</Button>
          </div>
        </section>

        <section className={sectionCls}>
          <h2 className="font-semibold text-lg mb-2">Login report (last 7 days)</h2>
          {summary && <p className="text-sm">{summary.total} attempts ·{" "}
            {summary.success} successful · {summary.failed} failed</p>}
          {summary?.top_failed_ips?.length > 0 && (
            <p className="text-sm">Most failed IPs: {summary.top_failed_ips
              .map((x: any) => `${x.ip_address} (${x.failed})`).join(", ")}</p>)}
          <div className="overflow-x-auto">
            <table className="text-sm w-full">
              <thead><tr className="text-left">
                <th>When</th><th>Who</th><th>Username</th><th>Result</th><th>IP</th>
              </tr></thead>
              <tbody>
                {attempts.slice(0, 30).map((a) => (
                  <tr key={a.id}>
                    <td>{a.created_at ? new Date(a.created_at).toLocaleString() : ""}</td>
                    <td>{a.actor_type}</td><td>{a.identifier}</td>
                    <td>{a.success ? "OK" : `Failed (${a.reason || ""})`}</td>
                    <td>{a.ip_address || ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={sectionCls}>
          <h2 className="font-semibold text-lg mb-2">IP filter (optional)</h2>
          <p className="text-sm mb-3">Off by default. Blocklist denies listed
            networks; allowlist allows only listed networks (add your own IP
            first — with no allow rules it stays open so you cannot lock
            yourself out). Applies to teacher/student sign-in.</p>
          {ip && (
            <>
              <p className="text-sm">Status: <strong>
                {ip.enabled ? `On (${ip.mode})` : "Off"}</strong></p>
              {(ip.rules || []).map((r: any) => (
                <p key={r.id} className="text-sm">{r.list_type}: {r.cidr}
                  {r.note ? ` — ${r.note}` : ""}{" "}
                  <button className="underline" disabled={busy} onClick={() =>
                    run(() => deleteIpRule(r.id), "Rule removed")}>remove</button></p>
              ))}
              <div className="flex gap-2 flex-wrap items-end mt-2">
                <label>Mode<select className={inputCls} id="ip-mode"
                  defaultValue={ip.mode}>
                  <option value="blocklist">Blocklist</option>
                  <option value="allowlist">Allowlist</option>
                </select></label>
                <Button disabled={busy} onClick={() => run(() => updateIpFilter(
                  !ip.enabled,
                  (document.getElementById("ip-mode") as HTMLSelectElement)?.value
                    || ip.mode), "IP filter updated")}>
                  {ip.enabled ? "Turn off" : "Turn on"}</Button>
              </div>
            </>
          )}
          <div className="flex gap-2 flex-wrap items-end mt-3">
            <label>List<select className={inputCls} value={ipForm.list_type}
              onChange={(e) => setIpForm({ ...ipForm, list_type: e.target.value })}>
              <option value="block">Block</option>
              <option value="allow">Allow</option>
            </select></label>
            <label>IP or network<input className={inputCls} value={ipForm.cidr}
              placeholder="203.0.113.5 or 203.0.113.0/24"
              onChange={(e) => setIpForm({ ...ipForm, cidr: e.target.value })} /></label>
            <label>Note<input className={inputCls} value={ipForm.note}
              onChange={(e) => setIpForm({ ...ipForm, note: e.target.value })} /></label>
            <Button disabled={busy || !ipForm.cidr} onClick={() => run(async () => {
              await createIpRule({ list_type: ipForm.list_type,
                cidr: ipForm.cidr.trim(), note: ipForm.note.trim() || null });
              setIpForm({ list_type: "block", cidr: "", note: "" });
            }, "IP rule added")}>Add rule</Button>
          </div>
          <div className="flex gap-2 flex-wrap items-end mt-3">
            <label>Test an IP<input className={inputCls} value={ipTest}
              onChange={(e) => setIpTest(e.target.value)} /></label>
            <Button disabled={busy || !ipTest} onClick={async () => {
              try {
                const r = await checkIp(ipTest.trim());
                success(r.allowed ? "That IP is allowed" : `Denied (${r.reason})`);
              } catch (err: any) { error(err?.message || "Check failed"); }
            }}>Check</Button>
          </div>
        </section>
      </SettingsPageShell>
    </AppShell>
  );
}
