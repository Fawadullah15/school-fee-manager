"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import {
  getStaffUsers,
  createStaffUser,
  updateStaffUser,
  resetStaffPin,
} from "@/lib/api";
import { User, UserRole } from "@/types/auth";
import {
  UserPlus,
  Search,
  Pencil,
  KeyRound,
  ToggleLeft,
  ToggleRight,
  Users,
  ShieldCheck,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

// ─── Role config ──────────────────────────────────────────────────────────────
const ROLE_META: Record<string, { label: string; color: string; bg: string; border: string }> = {
  Administrator:  { label: "Admin",          color: "#7C3AED", bg: "#F5F3FF", border: "#DDD6FE" },
  Admin:          { label: "Admin",          color: "#7C3AED", bg: "#F5F3FF", border: "#DDD6FE" },
  Administration: { label: "Administration", color: "#059669", bg: "#F0FDF4", border: "#A7F3D0" },
  Cashier:        { label: "Administration", color: "#059669", bg: "#F0FDF4", border: "#A7F3D0" },
  Viewer:         { label: "Viewer",         color: "#64748B", bg: "#F1F5F9", border: "#CBD5E1" },
};


function RolePill({ role }: { role: string }) {
  const { tl, tlf } = useLanguage();
  const meta = ROLE_META[role] ?? ROLE_META.Viewer;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center",
      padding: "3px 10px", borderRadius: "9999px",
      fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.03em",
      color: meta.color, background: meta.bg,
      border: `1px solid ${meta.border}`,
      whiteSpace: "nowrap",
    }}>
      {tl(String(meta.label ?? ""))}
    </span>
  );
}

function StatusPill({ active }: { active: boolean }) {
  const { tl } = useLanguage();
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: "5px",
      padding: "3px 10px", borderRadius: "9999px",
      fontSize: "0.7rem", fontWeight: 700,
      color: active ? "#15803D" : "#B91C1C",
      background: active ? "#F0FDF4" : "#FEF2F2",
      border: `1px solid ${active ? "#A7F3D0" : "#FECACA"}`,
    }}>
      <span style={{
        width: "6px", height: "6px", borderRadius: "50%",
        background: active ? "#16A34A" : "#DC2626",
        flexShrink: 0,
      }} />
      {active ? tl("Active") : tl("Disabled")}
    </span>
  );
}

// ─── Modal form section label ─────────────────────────────────────────────────
function FieldGroup({ children }: { children: React.ReactNode }) {
  return <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>{children}</div>;
}

// ─── Main component ───────────────────────────────────────────────────────────
export function StaffManagementTable() {
  const { tl , tlf } = useLanguage();
  const { success, warning, error, info } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isResetPinOpen, setIsResetPinOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);

  const [formName, setFormName] = useState("");
  const [formUsername, setFormUsername] = useState("");
  const [formRole, setFormRole] = useState<UserRole>("Cashier");
  const [formPin, setFormPin] = useState("");
  const [formConfirmPin, setFormConfirmPin] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => { loadUsers(); }, [search, roleFilter, statusFilter]);

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const activeParam = statusFilter === "All" ? undefined : statusFilter === "Active";
      const data = await getStaffUsers({
        search: search.trim() || undefined,
        role: roleFilter !== "All" ? roleFilter : undefined,
        is_active: activeParam,
      });
      setUsers(data);
    } catch (err: any) {
      error(tl("Load Error"), err.message || tl("Failed to load staff users."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenAdd = () => {
    setFormName(""); setFormUsername(""); setFormRole("Cashier");
    setFormPin(""); setFormConfirmPin("");
    setIsAddOpen(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formUsername.trim() || !formPin.trim()) {
      warning(tl("Incomplete Form"), tl("Please fill in all required fields.")); return;
    }
    if (formPin.length < 4) { warning(tl("Invalid PIN"), tl("PIN must be at least 4 digits.")); return; }
    if (formPin !== formConfirmPin) { error(tl("PIN Mismatch"), tl("PIN and Confirmation PIN do not match.")); return; }
    setIsSubmitting(true);
    try {
      await createStaffUser({ name: formName.trim(), username: formUsername.trim().toLowerCase(), pin: formPin.trim(), role: formRole });
      success(tl("User Created"), tlf("Staff account '{0}' created successfully.", formUsername));
      setIsAddOpen(false); loadUsers();
    } catch (err: any) {
      error(tl("Create Failed"), err.message || tl("Failed to create staff account."));
    } finally { setIsSubmitting(false); }
  };

  const handleOpenEdit = (user: User) => {
    setSelectedUser(user); setFormName(user.name);
    setFormRole(user.role); setFormIsActive(user.is_active);
    setIsEditOpen(true);
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setIsSubmitting(true);
    try {
      await updateStaffUser(selectedUser.id, { name: formName.trim(), role: formRole, is_active: formIsActive });
      success(tl("User Updated"), tlf("Staff account '{0}' updated.", selectedUser.username));
      setIsEditOpen(false); loadUsers();
    } catch (err: any) {
      error(tl("Update Failed"), err.message || tl("Failed to update staff account."));
    } finally { setIsSubmitting(false); }
  };

  const handleOpenResetPin = (user: User) => {
    setSelectedUser(user); setFormPin(""); setFormConfirmPin("");
    setIsResetPinOpen(true);
  };

  const handleResetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (formPin.length < 4) { warning(tl("Invalid PIN"), tl("PIN must be at least 4 digits.")); return; }
    if (formPin !== formConfirmPin) { error(tl("PIN Mismatch"), tl("PIN and Confirmation PIN do not match.")); return; }
    setIsSubmitting(true);
    try {
      await resetStaffPin(selectedUser.id, { pin: formPin.trim(), confirm_pin: formConfirmPin.trim() });
      success(tl("PIN Reset"), tlf("PIN reset successfully for '{0}'.", selectedUser.username));
      setIsResetPinOpen(false);
    } catch (err: any) {
      error(tl("Reset Failed"), err.message || tl("Failed to reset PIN."));
    } finally { setIsSubmitting(false); }
  };

  const handleToggleStatus = async (user: User) => {
    try {
      await updateStaffUser(user.id, { is_active: !user.is_active });
      info(tl("Status Updated"), tlf("Account '{0}' {1}.", user.username, user.is_active ? "disabled" : "enabled"));
      loadUsers();
    } catch (err: any) {
      error(tl("Action Failed"), err.message || tl("Failed to update account status."));
    }
  };

  // ── Stat counts ──
  const totalAdmins  = users.filter(u => u.role === "Administrator").length;
  const totalCashier = users.filter(u => u.role === "Cashier").length;
  const totalActive  = users.filter(u => u.is_active).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>

      {/* ── Summary Stats ── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "1rem" }}>
        {[
          { label: tl("Total Staff"),     value: users.length,   icon: <Users size={16} />,      color: "#2563EB", bg: "#EFF6FF" },
          { label: tl("Administrators"),  value: totalAdmins,    icon: <ShieldCheck size={16} />, color: "#7C3AED", bg: "#F5F3FF" },
          { label: tl("Cashiers"),        value: totalCashier,   icon: <UserPlus size={16} />,    color: "#059669", bg: "#F0FDF4" },
          { label: tl("Active Accounts"), value: totalActive,    icon: <ToggleRight size={16} />, color: "#0284C7", bg: "#F0F9FF" },
        ].map(s => (
          <div key={s.label} style={{
            background: "var(--color-card)", border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)", padding: "1rem 1.125rem",
            display: "flex", alignItems: "center", gap: "0.75rem",
            boxShadow: "var(--shadow-xs)",
          }}>
            <div style={{
              width: "36px", height: "36px", borderRadius: "var(--radius-sm)",
              background: s.bg, color: s.color,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              {s.icon}
            </div>
            <div>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text)", lineHeight: 1 }}>{s.value}</div>
              <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)", marginTop: "2px", fontWeight: 500 }}>{tl(String(s.label ?? ""))}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Action Bar ── */}
      <div style={{
        background: "var(--color-card)", border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-md)", padding: "0.875rem 1.125rem",
        display: "flex", alignItems: "center", justifyContent: "space-between",
        gap: "0.75rem", flexWrap: "wrap",
        boxShadow: "var(--shadow-xs)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", flexWrap: "wrap" }}>
          {/* Search */}
          <div style={{ position: "relative" }}>
            <Search size={14} style={{
              position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)",
              color: "var(--color-text-muted)", pointerEvents: "none",
            }} />
            <input
              placeholder={tl("Search name or username…")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{
                paddingLeft: "32px", paddingRight: "12px",
                height: "36px", fontSize: "0.8125rem",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-sm)",
                background: "var(--color-surface)",
                color: "var(--color-text)",
                outline: "none", width: "220px",
              }}
            />
          </div>
          <Select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            options={[
              { value: "All", label: tl("All Roles") },
              { value: "Admin", label: tl("Admin") },
              { value: "Administration", label: tl("Administration") },
              { value: "Viewer", label: tl("Viewer") },
            ]}
          />
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: "All", label: tl("All Status") },
              { value: "Active", label: tl("Active Only") },
              { value: "Disabled", label: tl("Disabled Only") },
            ]}
          />
        </div>
        <Button variant="primary" icon={<UserPlus size={15} />} onClick={handleOpenAdd}>
          {tl("Add Staff Account")} </Button>
      </div>

      {/* ── Staff Table ── */}
      <div style={{
        background: "var(--color-card)", border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-lg)", overflow: "hidden",
        boxShadow: "var(--shadow-sm)",
      }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
            <thead>
              <tr style={{
                background: "var(--color-surface)",
                borderBottom: "1px solid var(--color-border)",
              }}>
                {["Staff Member", "Username", "Role", "Status", "Last Sign In", "Actions"].map((h, i) => (
                  <th key={h} style={{
                    padding: "0.75rem 1rem",
                    textAlign: i === 5 ? "right" : "left",
                    fontSize: "0.6875rem", fontWeight: 700,
                    letterSpacing: "0.07em", textTransform: "uppercase",
                    color: "var(--color-text-muted)",
                    whiteSpace: "nowrap",
                  }}>
                    {tl(String(h ?? ""))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-muted)", fontSize: "0.875rem" }}>
                    {tl("Loading staff accounts…")} </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: "3rem", textAlign: "center" }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.5rem" }}>
                      <Users size={32} color="var(--color-text-muted)" strokeWidth={1.5} />
                      <p style={{ color: "var(--color-text-muted)", fontSize: "0.875rem", margin: 0 }}>
                        {tl("No staff accounts found")} </p>
                      <p style={{ color: "var(--color-text-muted)", fontSize: "0.75rem", margin: 0 }}>
                        {search || roleFilter !== "All" || statusFilter !== "All"
                          ? tl("Try adjusting your filters")
                          : tl("Add your first staff account to get started")}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                users.map((u, idx) => (
                  <tr
                    key={u.id}
                    style={{
                      borderBottom: idx < users.length - 1 ? "1px solid var(--color-border)" : "none",
                      transition: "background 0.12s",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--color-surface)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    {/* Name + Avatar */}
                    <td style={{ padding: "0.875rem 1rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
                        <div style={{
                          width: "32px", height: "32px", borderRadius: "50%",
                          background: ROLE_META[u.role]?.bg ?? "#F1F5F9",
                          color: ROLE_META[u.role]?.color ?? "#64748B",
                          display: "flex", alignItems: "center", justifyContent: "center",
                          fontSize: "0.75rem", fontWeight: 700, flexShrink: 0,
                          border: `1px solid ${ROLE_META[u.role]?.border ?? "#CBD5E1"}`,
                        }}>
                          {u.name.charAt(0).toUpperCase()}
                        </div>
                        <span style={{ fontWeight: 600, color: "var(--color-text)" }}>{u.name}</span>
                      </div>
                    </td>

                    {/* Username */}
                    <td style={{ padding: "0.875rem 1rem" }}>
                      <code style={{
                        fontSize: "0.75rem", color: "var(--color-text-secondary)",
                        background: "var(--color-surface)",
                        padding: "2px 7px", borderRadius: "var(--radius-xs)",
                        border: "1px solid var(--color-border)",
                      }}>
                        {u.username}
                      </code>
                    </td>

                    {/* Role */}
                    <td style={{ padding: "0.875rem 1rem" }}>
                      <RolePill role={u.role} />
                    </td>

                    {/* Status */}
                    <td style={{ padding: "0.875rem 1rem" }}>
                      <StatusPill active={u.is_active} />
                    </td>

                    {/* Last Login */}
                    <td style={{ padding: "0.875rem 1rem", color: "var(--color-text-muted)", fontSize: "0.75rem" }}>
                      {u.last_login_at
                        ? new Date(u.last_login_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
                        : <span style={{ fontStyle: "italic" }}>{tl("Never")}</span>}
                    </td>

                    {/* Actions */}
                    <td style={{ padding: "0.875rem 1rem" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "0.375rem" }}>
                        <Button variant="outline" size="sm" icon={<Pencil size={12} />} onClick={() => handleOpenEdit(u)}>
                          {tl("Edit")} </Button>
                        <Button variant="outline" size="sm" icon={<KeyRound size={12} />} onClick={() => handleOpenResetPin(u)}>
                          {tl("Reset PIN")} </Button>
                        <button
                          onClick={() => handleToggleStatus(u)}
                          title={u.is_active ? tl("Disable account") : tl("Enable account")}
                          style={{
                            display: "inline-flex", alignItems: "center", gap: "4px",
                            padding: "5px 10px", borderRadius: "var(--radius-sm)",
                            fontSize: "0.75rem", fontWeight: 600, cursor: "pointer",
                            border: `1px solid ${u.is_active ? "#FECACA" : "#A7F3D0"}`,
                            background: u.is_active ? "#FEF2F2" : "#F0FDF4",
                            color: u.is_active ? "#B91C1C" : "#15803D",
                            transition: "opacity 0.15s",
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.75")}
                          onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
                        >
                          {u.is_active ? <ToggleLeft size={13} /> : <ToggleRight size={13} />}
                          {u.is_active ? tl("Disable") : tl("Enable")}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Modal: Add Staff ── */}
      <Modal isOpen={isAddOpen} onClose={() => setIsAddOpen(false)} title={tl("Add Staff Account")} maxWidth="460px">
        <form onSubmit={handleCreateUser}>
          <FieldGroup>
            {/* Info banner */}
            <div style={{
              padding: "0.75rem 1rem", borderRadius: "var(--radius-sm)",
              background: "#F5F3FF", border: "1px solid #DDD6FE", fontSize: "0.78rem",
              color: "#6D28D9", lineHeight: 1.5,
            }}>
              <strong>{tl("Role Guide:")}</strong> <em>{tl("Administration")}</em>{' '}{tl("can manage students, generate fees & collect payments.")}{' '}<em>{tl("Viewer")}</em>{' '}{tl("has read-only access.")}{' '}<em>{tl("Admin")}</em>{' '}{tl("has full system access.")}</div>

            <Input label={tl("Full Name")} placeholder={tl("e.g. Muhammad Ali")} value={formName}
              onChange={(e) => setFormName(e.target.value)} required />
            <Input label={tl("Username")} placeholder={tl("e.g. admin01")} value={formUsername}
              onChange={(e) => setFormUsername(e.target.value)} required />
            <Select label={tl("Role")} value={formRole}
              onChange={(e) => setFormRole(e.target.value as UserRole)}
              options={[
                { value: "Administration", label: tl("Administration — Daily school & fee operations") },
                { value: "Viewer",         label: tl("Viewer — Read-only access") },
                { value: "Admin",          label: tl("Admin — Full system access") },
              ]}
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <Input label={tl("Numeric PIN")} type="password" placeholder="••••" maxLength={8}
                value={formPin} onChange={(e) => setFormPin(e.target.value.replace(/\D/g, ""))} required />
              <Input label={tl("Confirm PIN")} type="password" placeholder="••••" maxLength={8}
                value={formConfirmPin} onChange={(e) => setFormConfirmPin(e.target.value.replace(/\D/g, ""))} required />
            </div>
            <p style={{ fontSize: "0.72rem", color: "var(--color-text-muted)", margin: 0 }}>
              {tl("Minimum 4 digits. Numeric only. Staff will use this PIN to sign in.")} </p>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", paddingTop: "0.25rem" }}>
              <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)}>{tl("Cancel")}</Button>
              <Button type="submit" variant="primary" icon={<UserPlus size={14} />} isLoading={isSubmitting}>
                {tl("Create Account")} </Button>
            </div>
          </FieldGroup>
        </form>
      </Modal>

      {/* ── Modal: Edit Staff ── */}
      <Modal isOpen={isEditOpen} onClose={() => setIsEditOpen(false)} title={tlf("Edit — {0}", selectedUser?.username ?? "")} maxWidth="460px">
        <form onSubmit={handleUpdateUser}>
          <FieldGroup>
            <Input label={tl("Full Name")} value={formName}
              onChange={(e) => setFormName(e.target.value)} required />
            <Select label={tl("Role")} value={formRole}
              onChange={(e) => setFormRole(e.target.value as UserRole)}
              options={[
                { value: "Administration", label: tl("Administration — Daily school & fee operations") },
                { value: "Viewer",         label: tl("Viewer — Read-only access") },
                { value: "Admin",          label: tl("Admin — Full system access") },
              ]}
            />


            {/* Active toggle */}
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "0.875rem 1rem", borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)", background: "var(--color-surface)",
            }}>
              <div>
                <div style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
                  {tl("Account Status")} </div>
                <div style={{ fontSize: "0.72rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
                  {formIsActive ? tl("Staff member can sign in") : tl("Account is locked — cannot sign in")}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFormIsActive(!formIsActive)}
                style={{
                  width: "44px", height: "24px", borderRadius: "12px",
                  background: formIsActive ? "var(--color-success)" : "var(--color-border)",
                  border: "none", cursor: "pointer",
                  position: "relative", transition: "background 0.2s",
                  flexShrink: 0,
                }}
              >
                <span style={{
                  position: "absolute", top: "3px",
                  left: formIsActive ? "23px" : "3px",
                  width: "18px", height: "18px", borderRadius: "50%",
                  background: "#fff", transition: "left 0.2s",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                }} />
              </button>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", paddingTop: "0.25rem" }}>
              <Button type="button" variant="outline" onClick={() => setIsEditOpen(false)}>{tl("Cancel")}</Button>
              <Button type="submit" variant="primary" icon={<Pencil size={14} />} isLoading={isSubmitting}>
                {tl("Save Changes")} </Button>
            </div>
          </FieldGroup>
        </form>
      </Modal>

      {/* ── Modal: Reset PIN ── */}
      <Modal isOpen={isResetPinOpen} onClose={() => setIsResetPinOpen(false)} title={tlf("Reset PIN — {0}", selectedUser?.username ?? "")} maxWidth="400px">
        <form onSubmit={handleResetPin}>
          <FieldGroup>
            <div style={{
              padding: "0.75rem 1rem", borderRadius: "var(--radius-sm)",
              background: "var(--color-warning-light)", border: "1px solid var(--color-warning-border)",
              fontSize: "0.78rem", color: "#92400E", lineHeight: 1.5,
            }}>{tl("You are resetting the PIN for")}{' '}<strong>{selectedUser?.username}</strong>{tl(". Resetting also clears any active lockout on this account.")}</div>
            <Input label={tl("New Numeric PIN")} type="password" placeholder="••••" maxLength={8}
              value={formPin} onChange={(e) => setFormPin(e.target.value.replace(/\D/g, ""))} required />
            <Input label={tl("Confirm New PIN")} type="password" placeholder="••••" maxLength={8}
              value={formConfirmPin} onChange={(e) => setFormConfirmPin(e.target.value.replace(/\D/g, ""))} required />
            <p style={{ fontSize: "0.72rem", color: "var(--color-text-muted)", margin: 0 }}>
              {tl("Minimum 4 digits. Numeric only.")} </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", paddingTop: "0.25rem" }}>
              <Button type="button" variant="outline" onClick={() => setIsResetPinOpen(false)}>{tl("Cancel")}</Button>
              <Button type="submit" variant="primary" icon={<KeyRound size={14} />} isLoading={isSubmitting}>
                {tl("Reset PIN")} </Button>
            </div>
          </FieldGroup>
        </form>
      </Modal>
    </div>
  );
}
