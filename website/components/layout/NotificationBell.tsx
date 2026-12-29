"use client";
/** Admin notification bell: parent chat, leave, homework, payments,
 * admissions/enquiries, absence — everything staff must see, one tap
 * to the exact place. Polls every 20s; sound optional, off by default. */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell, MessageCircle, CalendarClock, BookOpenCheck, Wallet,
  UserPlus, MailQuestion, UserX, Megaphone, Volume2, VolumeX, CheckCheck,
} from "lucide-react";
import {
  getInbox, getUnreadCount, markNotificationRead, markAllNotificationsRead,
} from "@/lib/phase8a-api";
import { useLanguage } from "@/lib/i18n-context";

const ICONS: Record<string, React.ReactNode> = {
  chat: <MessageCircle size={17} />, leave: <CalendarClock size={17} />,
  homework: <BookOpenCheck size={17} />, fee: <Wallet size={17} />,
  admission: <UserPlus size={17} />, enquiry: <MailQuestion size={17} />,
  absence: <UserX size={17} />, notice: <Megaphone size={17} />,
};
const PASTEL: Record<string, string> = {
  chat: "#DBEAFE", leave: "#FEF3C7", homework: "#E0E7FF", fee: "#D1FAE5",
  admission: "#FCE7F3", enquiry: "#FFEDD5", absence: "#FEE2E2",
  notice: "#EDE9FE",
};

function ago(iso: string | null, ur: boolean): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return ur ? "ابھی" : "just now";
  if (s < 3600) return `${Math.floor(s / 60)}${ur ? " منٹ پہلے" : "m ago"}`;
  if (s < 86400) return `${Math.floor(s / 3600)}${ur ? " گھنٹے پہلے" : "h ago"}`;
  return new Date(iso).toLocaleDateString(ur ? "ur-PK" : "en-GB",
    { day: "numeric", month: "short" });
}

export const NotificationBell: React.FC = () => {
  const router = useRouter();
  const { language , tl, tlf } = useLanguage();
  const ur = language === "ur";
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [itemsState, setItemsState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [unread, setUnread] = useState(0);
  const [sound, setSound] = useState(false);
  const prevUnread = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSound(localStorage.getItem("sfm-notif-sound") === "1");
  }, []);

  const beep = useCallback(() => {
    try {
      const ctx = new (window.AudioContext ||
        (window as any).webkitAudioContext)();
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 880; g.gain.value = 0.05;
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.15);
    } catch { /* sound is optional */ }
  }, []);

  const load = useCallback(async (withItems: boolean) => {
    if (withItems) setItemsState((prev) => (prev === "ready" ? prev : "loading"));
    try {
      const c = await getUnreadCount("staff");
      const n = c.unread || 0;
      if (n > prevUnread.current && prevUnread.current !== 0 &&
          localStorage.getItem("sfm-notif-sound") === "1") beep();
      prevUnread.current = n;
      setUnread(n);
      if (withItems) {
        setItems(await getInbox("staff", { limit: 30 }));
        setItemsState("ready");
      }
    } catch {
      // Honest error in the panel (with retry) instead of silently
      // showing an empty list that looks like "nothing happened".
      if (withItems) setItemsState("error");
    }
  }, [beep]);

  useEffect(() => {
    load(false);
    const t = setInterval(() => load(open), 20000);
    const onFocus = () => load(open);
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [load, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const openItem = async (n: any) => {
    setOpen(false);
    if (!n.is_read) {
      setItems((xs) => xs.map((x) => x.id === n.id ? { ...x, is_read: true } : x));
      setUnread((c) => Math.max(0, c - 1));
      prevUnread.current = Math.max(0, prevUnread.current - 1);
      markNotificationRead("staff", n.id).catch(() => load(true));
    }
    router.push(n.link_url && n.link_url.startsWith("/") ? n.link_url : "/notifications");
  };

  const markAll = async () => {
    setItems((xs) => xs.map((x) => ({ ...x, is_read: true })));
    setUnread(0); prevUnread.current = 0;
    try { await markAllNotificationsRead("staff"); } catch { load(true); }
  };

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    localStorage.setItem("sfm-notif-sound", next ? "1" : "0");
    if (next) beep();
  };

  return (
    <div ref={boxRef} style={{ position: "relative" }}>
      <button type="button" aria-label={ur ? "اطلاعات" : tl("Notifications")}
        title={ur ? "اطلاعات" : tl("Notifications")}
        onClick={() => { setOpen(!open); if (!open) load(true); }}
        style={{
          position: "relative", width: 44, height: 44, borderRadius: 999,
          border: "1px solid var(--color-border, #E5E7EB)",
          background: "var(--color-card, #fff)", color: "inherit",
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          cursor: "pointer", flexShrink: 0,
        }}>
        <Bell size={19} aria-hidden="true" />
        {unread > 0 && (
          <span aria-label={`${unread} unread`} style={{
            position: "absolute", top: -4, insetInlineEnd: -4, minWidth: 20,
            height: 20, padding: "0 5px", borderRadius: 999, background: "#DC2626",
            color: "#fff", fontSize: 11, fontWeight: 800, lineHeight: "20px",
            textAlign: "center", border: "2px solid #fff",
          }}>{unread > 99 ? "99+" : unread}</span>
        )}
      </button>

      <style>{`@media (max-width: 640px) {
        .sfm-notif-menu { position: fixed !important; top: 68px !important;
          left: 12px !important; right: 12px !important; width: auto !important; }
      }`}</style>
      {open && (
        <div role="menu" className="sfm-notif-menu" style={{
          position: "absolute", top: 52, insetInlineEnd: 0, width: "min(380px, 92vw)",
          maxHeight: "min(520px, 78vh)", overflowY: "auto", zIndex: 80,
          background: "var(--color-card, #fff)", color: "inherit",
          border: "1px solid var(--color-border, #E5E7EB)", borderRadius: 24,
          boxShadow: "0 24px 60px rgba(15,23,42,.22)", padding: 10,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px 10px" }}>
            <strong style={{ fontSize: 16, flex: 1 }}>
              {ur ? "اطلاعات" : tl("Notifications")}
              {unread > 0 ? ` (${unread})` : ""}
            </strong>
            <button type="button" onClick={toggleSound}
              aria-label={ur ? "آواز" : tl("Notification sound")}
              title={sound ? (ur ? "آواز بند کریں" : tl("Sound on — tap to mute"))
                           : (ur ? "آواز چالو کریں" : tl("Sound off — tap to enable"))}
              style={{ width: 44, height: 44, borderRadius: 999, border: "1px solid #E5E7EB",
                background: "#F6F7F9", cursor: "pointer", display: "inline-flex",
                alignItems: "center", justifyContent: "center" }}>
              {sound ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            {unread > 0 && (
              <button type="button" onClick={markAll}
                style={{ minHeight: 44, borderRadius: 999, border: "none", cursor: "pointer",
                  background: "var(--color-ink)", color: "var(--color-on-primary)", padding: "0 14px", fontWeight: 700,
                  display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                <CheckCheck size={15} />{ur ? "سب پڑھا ہوا" : tl("Mark all read")}
              </button>
            )}
          </div>

          {itemsState === "loading" && (
            <div role="status" aria-label={ur ? "اطلاعات لوڈ ہو رہی ہیں" : tl("Loading notifications")}>
              {[0, 1, 2].map((i) => (
                <div key={i} className="notif-skeleton-row skeleton-pulse" aria-hidden="true">
                  <span className="notif-skeleton-dot" />
                  <span style={{ flex: 1 }}>
                    <span className="notif-skeleton-line" style={{ display: "block", width: "70%" }} />
                    <span className="notif-skeleton-line" style={{ display: "block", width: "45%", marginTop: 7 }} />
                  </span>
                </div>
              ))}
            </div>
          )}
          {itemsState === "error" && (
            <div role="alert" style={{ padding: "18px 12px", fontSize: 14 }}>
              <p style={{ color: "var(--color-error)", margin: 0 }}>
                {ur ? "اطلاعات لوڈ نہیں ہو سکیں۔ اپنا کنکشن چیک کر کے دوبارہ کوشش کریں۔"
                    : tl("Could not load notifications. Check your connection and try again.")}
              </p>
              <button type="button" onClick={() => load(true)}
                style={{ marginTop: 10, minHeight: 44, borderRadius: 999, border: "none",
                  cursor: "pointer", background: "var(--color-ink)",
                  color: "var(--color-on-primary)", padding: "0 18px", fontWeight: 700 }}>
                {ur ? "دوبارہ کوشش کریں" : tl("Retry")}
              </button>
            </div>
          )}
          {itemsState === "ready" && !items.length && (
            <p style={{ padding: "18px 12px", color: "#6B7280", fontSize: 14 }}>
              {ur ? "ابھی کوئی اطلاع نہیں۔ والدین کا پیغام، چھٹی کی درخواست یا فیس کی ادائیگی یہاں نظر آئے گی۔"
                  : tl("Nothing yet. Parent messages, leave requests and fee payments will appear here.")}
            </p>
          )}
          {items.map((n) => (
            <button key={n.id} type="button" onClick={() => openItem(n)}
              style={{
                display: "flex", gap: 12, width: "100%", textAlign: "start",
                padding: "11px 10px", borderRadius: 16, border: "none", cursor: "pointer",
                background: n.is_read ? "transparent" : "#EFF6FF", color: "inherit",
                minHeight: 56, alignItems: "flex-start",
              }}>
              <span style={{
                width: 38, height: 38, borderRadius: 999, flexShrink: 0,
                background: PASTEL[n.category] || "#F3F4F6",
                display: "inline-flex", alignItems: "center", justifyContent: "center",
              }}>{ICONS[n.category] || <Bell size={17} />}</span>
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                  <strong style={{ fontSize: 14, flex: 1, overflowWrap: "anywhere" }}>{n.title}</strong>
                  <small style={{ color: "#9CA3AF", flexShrink: 0 }}>{ago(n.created_at, ur)}</small>
                </span>
                {n.body && (
                  <span style={{ display: "block", fontSize: 13, color: "#6B7280",
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {n.body}
                  </span>
                )}
              </span>
              {!n.is_read && (
                <span style={{ width: 9, height: 9, borderRadius: 999, background: "#2563EB",
                  flexShrink: 0, marginTop: 6 }} />
              )}
            </button>
          ))}

          <button type="button"
            onClick={() => { setOpen(false); router.push("/notifications"); }}
            style={{ width: "100%", minHeight: 44, marginTop: 8, borderRadius: 999,
              border: "1px solid #E5E7EB", background: "#F6F7F9", cursor: "pointer",
              fontWeight: 700, fontSize: 14 }}>
            {ur ? "تمام اطلاعات دیکھیں" : tl("See all notifications")}
          </button>
        </div>
      )}
    </div>
  );
};
