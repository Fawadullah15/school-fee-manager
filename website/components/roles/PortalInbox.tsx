"use client";

/**
 * Shared portal inbox pieces (recheck A): notices with real read
 * receipts and the in-app notifications list. Flow notifications
 * (fees, absence, homework, results, leave, chat) were written by the
 * backend but no portal screen ever showed them, and notice read
 * receipts were never marked from the UI. Viewing the full notices
 * list marks those notices read (the body is fully shown in the
 * list); the home preview slice does not.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Inbox } from "lucide-react";
import { Rec, asList, fmtDate, portalFetch, postBody } from "@/lib/role-api";
import { roleT } from "@/lib/role-i18n";
import { RoleEmpty } from "@/components/roles/RoleShell";

type T = ReturnType<typeof roleT>;
export type PortalKind = "teacher" | "student" | "parent";

export function PortalNoticesCard({
  notices, t, kind, token, demo, markRead,
}: {
  notices: Rec[]; t: T; kind: PortalKind; token: string;
  demo: boolean; markRead: boolean;
}) {
  const marked = useRef<Set<number>>(new Set());
  useEffect(() => {
    if (!markRead || demo || !token) return;
    notices
      .filter((n) => n.id && !n.is_read && !marked.current.has(n.id))
      .forEach((n) => {
        marked.current.add(n.id);
        portalFetch(`/${kind}/notices/${n.id}/read`, token, postBody({}))
          .catch(() => marked.current.delete(n.id));
      });
  }, [notices, markRead, demo, token, kind]);
  return (
    <section className="role-card">
      <h2>{t("notices")}</h2>
      {notices.length === 0 ? (
        <RoleEmpty icon={Bell} title={t("noNotices")} body={t("noNoticesBody")} />
      ) : (
        notices.map((n) => (
          <div className="role-row" key={n.id} style={{ alignItems: "flex-start" }}>
            <span className="icon-badge icon-badge--amber">
              <Bell size={19} aria-hidden="true" />
            </span>
            <div className="role-row-main">
              <div className="role-row-title">
                {n.title}
                {!n.is_read && !demo ? ` · ${t("unread")}` : ""}
              </div>
              <div className="role-row-sub">
                {n.audience === "class" && n.class_name
                  ? `${n.class_name}${n.section ? ` (${n.section})` : ""} · `
                  : ""}
                {n.published_at ? fmtDate(n.published_at) : ""}
              </div>
              <p style={{ whiteSpace: "pre-wrap" }}>{n.body}</p>
            </div>
          </div>
        ))
      )}
    </section>
  );
}

export function PortalNotificationsCard({
  t, kind, token, demo,
}: {
  t: T; kind: PortalKind; token: string; demo: boolean;
}) {
  const [items, setItems] = useState<Rec[] | null>(null);
  const load = useCallback(async () => {
    if (demo) {
      setItems([]);
      return;
    }
    try {
      setItems(asList(await portalFetch(`/${kind}/notifications`, token)));
    } catch {
      setItems([]);
    }
  }, [demo, kind, token]);
  useEffect(() => {
    load();
  }, [load]);
  const mark = async (id: number) => {
    setItems((rows) =>
      (rows || []).map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    try {
      await portalFetch(`/${kind}/notifications/${id}/read`, token, postBody({}));
    } catch {
      load();
    }
  };
  return (
    <section className="role-card">
      <h2>{t("notifications")}</h2>
      {items === null ? (
        <p>{t("loading")}</p>
      ) : items.length === 0 ? (
        <RoleEmpty icon={Inbox} title={t("noNotifications")}
          body={t("noNotificationsBody")} />
      ) : (
        items.map((n) => (
          <div className="role-row" key={n.id} style={{ alignItems: "flex-start" }}>
            <span className="icon-badge icon-badge--blue">
              <Inbox size={19} aria-hidden="true" />
            </span>
            <div className="role-row-main">
              <div className="role-row-title">
                {n.title}
                {!n.is_read ? ` · ${t("unread")}` : ""}
              </div>
              {n.created_at && (
                <div className="role-row-sub">{fmtDate(n.created_at)}</div>
              )}
              {n.body && <p style={{ whiteSpace: "pre-wrap" }}>{n.body}</p>}
              {!n.is_read && (
                <button type="button" className="btn btn-secondary"
                  style={{ minHeight: 44, marginTop: ".5rem" }}
                  onClick={() => mark(n.id)}>
                  {t("markRead")}
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </section>
  );
}
