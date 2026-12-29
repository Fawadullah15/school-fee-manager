"use client";

/**
 * Phase 4: Parent Portal & Notices (Administrator).
 * Create parent accounts (phone + PIN shown once), link children
 * (auto-link by guardian phone), reset PINs, publish notices.
 * Parents sign in at /parent.
 */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { fetchFromApi } from "@/lib/api";
import { Users } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

type Child = { student_id: number; name: string; class_name: string; balance: number };
type Account = {
  id: number; name: string; phone: string; is_active: boolean;
  children: Child[]; pin: string | null;
};
type Notice = {
  id: number; title: string; body: string; audience: string;
  class_name: string | null; is_published: boolean;
};

const card: React.CSSProperties = {
  background: "#fff", border: "1px solid #E2E8F0", borderRadius: 12,
  padding: 16, marginBottom: 16,
};
const input: React.CSSProperties = {
  display: "block", width: "100%", minHeight: 44, margin: "6px 0 12px",
  padding: "8px 10px", border: "1px solid #CBD5E1", borderRadius: 8,
  fontSize: 16, boxSizing: "border-box",
};
const button: React.CSSProperties = {
  minHeight: 44, padding: "8px 16px", borderRadius: 8, border: "none",
  background: "#111827", color: "#fff", cursor: "pointer", fontWeight: 600,
  marginRight: 8,
};

export default function ParentPortalSettingsPage() {
  const { tl , tlf } = useLanguage();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", pin: "" });
  const [noticeForm, setNoticeForm] = useState({
    title: "", body: "", audience: "school", class_name: "",
  });

  const load = useCallback(async () => {
    try {
      const [acc, news] = await Promise.all([
        fetchFromApi<Account[]>("/parent-portal/accounts"),
        fetchFromApi<Notice[]>("/parent-portal/notices"),
      ]);
      setAccounts(acc);
      setNotices(news);
    } catch (err) {
      setError(err instanceof Error ? err.message
        : tl("Could not load parent portal data. Administrator role is required."));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function createAccount(e: React.FormEvent) {
    e.preventDefault(); setError(""); setMessage("");
    try {
      const created = await fetchFromApi<Account>("/parent-portal/accounts", {
        method: "POST",
        body: JSON.stringify({
          name: form.name, phone: form.phone,
          pin: form.pin || undefined, auto_link_by_phone: true,
        }),
      });
      setMessage(
        tlf("Parent account created for {0}. PIN: {1} — ", created.phone, created.pin) +
        tl("give this PIN to the parent now; it will not be shown again. ") +
        tlf("{0} child(ren) linked by guardian phone. ", created.children.length) +
        tl("Parents sign in at /parent.")
      );
      setForm({ name: "", phone: "", pin: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tl("Could not create account."));
    }
  }

  async function resetPin(account: Account) {
    setError(""); setMessage("");
    try {
      const updated = await fetchFromApi<Account>(
        `/parent-portal/accounts/${account.id}/reset-pin`, { method: "POST" });
      setMessage(tlf("New PIN for {0}: {1} — give it to the parent now.", updated.phone, updated.pin));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tl("Could not reset PIN."));
    }
  }

  async function toggleActive(account: Account) {
    try {
      await fetchFromApi(`/parent-portal/accounts/${account.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !account.is_active }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tl("Could not update account."));
    }
  }

  async function createNotice(e: React.FormEvent) {
    e.preventDefault(); setError(""); setMessage("");
    try {
      await fetchFromApi("/parent-portal/notices", {
        method: "POST",
        body: JSON.stringify({
          title: noticeForm.title, body: noticeForm.body,
          audience: noticeForm.audience,
          class_name: noticeForm.audience === "class"
            ? noticeForm.class_name : undefined,
        }),
      });
      setMessage(tl("Notice published. Parents can see it in the Parent Portal."));
      setNoticeForm({ title: "", body: "", audience: "school", class_name: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tl("Could not publish notice."));
    }
  }

  async function toggleNotice(notice: Notice) {
    try {
      await fetchFromApi(`/parent-portal/notices/${notice.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_published: !notice.is_published }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tl("Could not update notice."));
    }
  }

  async function deleteNotice(notice: Notice) {
    try {
      await fetchFromApi(`/parent-portal/notices/${notice.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : tl("Could not delete notice."));
    }
  }

  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Parent Portal & Notices")}
        description={tl("Give parents a phone + PIN login to see their children's fees, receipts and school notices at /parent. No SMS cost.")}
        icon={<Users size={24} color="#fff" />}
        accentColor="#2563EB"
        accentBg="#EFF6FF"
        tag={tl("Parent Portal")}
        adminOnly
      >
        {error && <div role="alert" style={{ ...card, background: "#FEF2F2", borderColor: "#FCA5A5" }}>{tl(String(error ?? ""))}</div>}
        {message && <div role="status" style={{ ...card, background: "#F0FDF4", borderColor: "#86EFAC" }}>{tl(String(message ?? ""))}</div>}

        <form style={card} onSubmit={createAccount}>
          <h2 style={{ marginTop: 0, fontSize: 18 }}>{tl("Create Parent Account")}</h2>
          <p style={{ color: "#475569" }}>{tl("Children whose guardian phone matches are linked automatically. Leave PIN empty to generate one.")}</p>
          <label>{tl("Parent name")} <input style={input} required value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label>{tl("Mobile number")} <input style={input} required inputMode="tel" placeholder={tl("03xx xxxxxxx")}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
          <label>{tl("PIN (optional, 4–8 digits)")} <input style={input} inputMode="numeric" value={form.pin}
              onChange={(e) => setForm({ ...form, pin: e.target.value })} />
          </label>
          <button style={button} type="submit">{tl("Create Account")}</button>
        </form>

        <div style={card}>
          <h2 style={{ marginTop: 0, fontSize: 18 }}>{tl("Parent Accounts (")}{accounts.length})</h2>
          {accounts.length === 0 && <p>{tl("No parent accounts yet.")}</p>}
          {accounts.map((account) => (
            <div key={account.id} style={{ borderBottom: "1px solid #E2E8F0", padding: "10px 0" }}>
              <strong>{account.name}</strong> — {account.phone}
              {account.is_active ? "" : tl("(disabled)")}
              <div style={{ color: "#475569", margin: "4px 0" }}>
                {account.children.length
                  ? account.children.map((c) =>
                      tlf("{0} ({1}, balance Rs {2})", c.name, c.class_name, c.balance.toLocaleString("en-PK"))
                    ).join(" · ")
                  : tl("No children linked")}
              </div>
              <button style={button} onClick={() => resetPin(account)}>{tl("Reset PIN")}</button>
              <button style={{ ...button, background: "#64748B" }}
                onClick={() => toggleActive(account)}>
                {account.is_active ? tl("Disable") : tl("Enable")}
              </button>
            </div>
          ))}
        </div>

        <form style={card} onSubmit={createNotice}>
          <h2 style={{ marginTop: 0, fontSize: 18 }}>{tl("Publish Notice")}</h2>
          <label>{tl("Title")} <input style={input} required value={noticeForm.title}
              onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })} />
          </label>
          <label>{tl("Message")} <textarea style={{ ...input, minHeight: 90 }} required value={noticeForm.body}
              onChange={(e) => setNoticeForm({ ...noticeForm, body: e.target.value })} />
          </label>
          <label>{tl("Who can see it?")} <select style={input} value={noticeForm.audience}
              onChange={(e) => setNoticeForm({ ...noticeForm, audience: e.target.value })}>
              <option value="school">{tl("All parents")}</option>
              <option value="class">{tl("One class only")}</option>
            </select>
          </label>
          {noticeForm.audience === "class" && (
            <label>{tl("Class name (exactly as in student records)")} <input style={input} required placeholder={tl("Grade 1")}
                value={noticeForm.class_name}
                onChange={(e) => setNoticeForm({ ...noticeForm, class_name: e.target.value })} />
            </label>
          )}
          <button style={button} type="submit">{tl("Publish Notice")}</button>
        </form>

        <div style={card}>
          <h2 style={{ marginTop: 0, fontSize: 18 }}>{tl("Notices (")}{notices.length})</h2>
          {notices.length === 0 && <p>{tl("No notices yet.")}</p>}
          {notices.map((notice) => (
            <div key={notice.id} style={{ borderBottom: "1px solid #E2E8F0", padding: "10px 0" }}>
              <strong>{notice.title}</strong>{" "}
              <span style={{ color: "#64748B" }}>
                {notice.audience === "class" ? `(${notice.class_name})` : tl("(all parents)")}
                {notice.is_published ? "" : tl(" — hidden")}
              </span>
              <p style={{ whiteSpace: "pre-wrap", margin: "6px 0" }}>{notice.body}</p>
              <button style={button} onClick={() => toggleNotice(notice)}>
                {notice.is_published ? tl("Hide") : tl("Publish")}
              </button>
              <button style={{ ...button, background: "#B91C1C" }}
                onClick={() => deleteNotice(notice)}>{tl("Delete")}</button>
            </div>
          ))}
        </div>
      </SettingsPageShell>
    </AppShell>
  );
}
