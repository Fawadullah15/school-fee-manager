"use client";
import React, { useCallback, useEffect, useState } from "react";
import { CloudUpload, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  getDriveOnlineStatus, connectDriveOnline, uploadBackupToDrive,
  setDriveAutoUpload, disconnectDriveOnline,
} from "@/lib/api";
import type { DriveOnlineStatus } from "@/types/backup";
import { useLanguage } from "@/lib/i18n-context";

export function GoogleDriveOnlineCard({ onChanged }: { onChanged?: () => void }) {
  const { tl, tlf } = useLanguage();
  const [status, setStatus] = useState<DriveOnlineStatus | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try { setStatus(await getDriveOnlineStatus()); } catch { /* card shows setup state */ }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("drive");
    if (q === "connected") setMessage({ ok: true, text: tl("Google Drive connected.") });
    if (q === "error") setMessage({ ok: false, text: tl("Google Drive could not be connected. Please try again.") });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name); setMessage(null);
    try { await fn(); await load(); onChanged?.(); }
    catch (err: any) { setMessage({ ok: false, text: err?.message || tl("Something went wrong. Please try again.") }); }
    finally { setBusy(""); }
  };

  return (
    <div style={{ padding: "1rem 1.125rem", backgroundColor: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: "var(--radius-md)", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}>
        <CloudUpload size={20} color="var(--color-primary)" />
        <div style={{ fontWeight: 700, fontSize: "0.9375rem" }}>{tl("Google Drive Backup (Online)")}</div>
        {status?.connected && <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-success)" }}>{tl("Connected")}</span>}
      </div>
      <div style={{ fontSize: "0.8125rem", opacity: 0.85, lineHeight: 1.6 }}>
        {tl("Connect your school Google account once. Backups go to a folder named School Fee Manager Backups in your Drive. The software can only see files it creates.")}
      </div>
      {status && !status.configured && (
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start", fontSize: "0.8125rem", color: "var(--color-warning, #92400e)" }}>
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{tl("Google Drive setup is not finished on this server yet. Download Full Backup above still works.")}</span>
        </div>
      )}
      {status?.connected && (
        <div style={{ fontSize: "0.8125rem", lineHeight: 1.6 }}>
          {status.last_upload_at
            ? tlf("Last Drive backup: {0} ({1})", status.last_upload_file || "", new Date(status.last_upload_at).toLocaleString())
            : tl("No backup uploaded to Drive yet.")}
        </div>
      )}
      {message && (
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", fontSize: "0.8125rem", fontWeight: 600, color: message.ok ? "var(--color-success)" : "var(--color-error)" }}>
          {message.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />} {message.text}
        </div>
      )}
      <div style={{ display: "flex", gap: "0.625rem", flexWrap: "wrap", alignItems: "center" }}>
        {!status?.connected ? (
          <Button disabled={!status?.configured || busy === "connect"} onClick={() => run("connect", async () => {
            const { auth_url } = await connectDriveOnline();
            window.location.href = auth_url;
          })}>{tl("Connect Google Drive")}</Button>
        ) : (
          <>
            <Button disabled={busy === "upload"} onClick={() => run("upload", async () => {
              const res = await uploadBackupToDrive();
              setMessage({ ok: true, text: tlf("Backup uploaded to Google Drive: {0}", res.file_name) });
            })}>{busy === "upload" ? tl("Uploading...") : tl("Upload Backup to Drive")}</Button>
            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.8125rem", minHeight: 44, cursor: "pointer" }}>
              <input type="checkbox" checked={Boolean(status.auto_upload)} disabled={busy === "auto"}
                onChange={(e) => run("auto", async () => { setStatus(await setDriveAutoUpload(e.target.checked)); })} />
              {tl("Also upload automatically when I download a backup")}
            </label>
            <Button variant="outline" disabled={busy === "disconnect"} onClick={() => run("disconnect", async () => {
              setStatus(await disconnectDriveOnline());
              setMessage({ ok: true, text: tl("Google Drive disconnected.") });
            })}>{tl("Disconnect")}</Button>
          </>
        )}
      </div>
    </div>
  );
}
