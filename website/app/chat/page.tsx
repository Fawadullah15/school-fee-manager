"use client";
/** Phase 7D: Internal staff chat channels, messages and file-link sharing. */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import { ListSkeleton } from "@/components/ui/LoadingState";
import {
  getChannels, createChannel, getMessages, postMessage,
  getOfficeChatThreads, getOfficeChatMessages, replyOfficeChat,
  closeOfficeChat,
} from "@/lib/phase7d-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export default function ChatPage() {
  const { tl } = useLanguage();
  const { success, error } = useToast();
  const [channels, setChannels] = useState<any[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState({ body: "", file_url: "", file_name: "" });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadChannels = useCallback(async () => {
    try {
      const c = await getChannels();
      setChannels(c);
      setActive((prev) => prev ?? (c[0]?.id ?? null));
    } catch { error(tl("Could not load channels")); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { loadChannels(); }, [loadChannels]);

  const loadMessages = useCallback(async () => {
    if (!active) return;
    try { setMessages(await getMessages(active)); } catch { /* keep old */ }
  }, [active]);
  useEffect(() => {
    loadMessages();
    const t = setInterval(loadMessages, 10000); // simple polling, no paid service
    return () => clearInterval(t);
  }, [loadMessages]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { await fn(); success(msg); }
    catch (e: any) { error(e?.message || tl("Action failed")); }
    setBusy(false);
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-4 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Chat")}</h1>
        <p className="text-sm text-gray-500">{tl("Staff channels below, and parent messages to the school office.")}</p>
        <div className="grid md:grid-cols-[280px_1fr] gap-4">
          <div className="border rounded bg-white p-4 space-y-3">
            <h2 className="font-semibold">{tl("Channels")}</h2>
            {channels.map((c) => (
              <button key={c.id} onClick={() => setActive(c.id)}
                className={`block w-full text-left rounded px-3 py-2 min-h-[44px] ${
                  active === c.id ? "bg-blue-600 text-white" : "bg-gray-100"}`}>
                #{c.name} <span className="text-xs opacity-75">({c.message_count})</span>
              </button>))}
            {loading && !channels.length ? <ListSkeleton rows={3} label={tl("Loading channels")} /> : !channels.length && <EmptyState title={tl("No channels yet")} description={tl("Create your first channel below, for example teachers.")} />}
            <form onSubmit={(e) => { e.preventDefault();
              run(async () => { await createChannel({ name }); setName(""); loadChannels(); },
                tl("Channel created")); }}>
              <label className="text-sm">{tl("New channel")}<input required className={inputCls} value={name}
                onChange={(e) => setName(e.target.value)} placeholder={tl("teachers")} /></label>
              <Button type="submit" disabled={busy} className="mt-2">{tl("Create Channel")}</Button>
            </form>
          </div>

          <div className="border rounded bg-white p-4 flex flex-col min-h-[480px]">
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {messages.map((m) => (
                <div key={m.id} className="text-sm">
                  <div className="font-semibold">{m.sender_name}{" "}
                    <span className="text-gray-400 font-normal">
                      {m.created_at ? new Date(m.created_at).toLocaleString() : ""}</span></div>
                  {m.body && <div className="whitespace-pre-wrap">{m.body}</div>}
                  {m.file_url && <a className="text-blue-600 underline" href={m.file_url}
                    target="_blank" rel="noreferrer">📎 {m.file_name || m.file_url}</a>}
                </div>))}
              {!messages.length && <EmptyState title={active ? tl("No messages yet") : tl("No channel selected")}
                description={active ? tl("Say salaam using the message box below.") : tl("Create or select a channel on the left.")} />}
              <div ref={bottomRef} />
            </div>
            <form className="mt-4 space-y-2" onSubmit={(e) => { e.preventDefault();
              if (!active) return;
              run(async () => {
                await postMessage(active, { body: draft.body || undefined,
                  file_url: draft.file_url || undefined, file_name: draft.file_name || undefined });
                setDraft({ body: "", file_url: "", file_name: "" }); loadMessages();
              }, tl("Sent")); }}>
              <label className="text-sm">{tl("Message")}<textarea className={inputCls} rows={2} value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></label>
              <div className="grid sm:grid-cols-2 gap-2">
                <label className="text-sm">{tl("File link (optional)")}<input className={inputCls} value={draft.file_url}
                  onChange={(e) => setDraft({ ...draft, file_url: e.target.value })}
                  placeholder={tl("https://…/timetable.pdf")} /></label>
                <label className="text-sm">{tl("File name")}<input className={inputCls} value={draft.file_name}
                  onChange={(e) => setDraft({ ...draft, file_name: e.target.value })} /></label>
              </div>
              <Button type="submit" disabled={busy || !active}>{tl("Send")}</Button>
            </form>
          </div>
        </div>
        <OfficeChatSection />
      </div>
    </AppShell>
  );
}

/** Parent <-> office chat (staff side). Parents write from the parent
 * portal; without this section their messages had no office screen. */
function OfficeChatSection() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [threads, setThreads] = useState<any[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadThreads = useCallback(async () => {
    try {
      const rows = await getOfficeChatThreads();
      setThreads(rows);
      const wanted = Number(new URLSearchParams(window.location.search).get("thread"));
      setActive((prev) => (wanted && rows.some((r: any) => r.id === wanted)
        ? wanted : prev ?? (rows[0]?.id ?? null)));
    } catch { /* role without chat permission: section stays empty */ }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    loadThreads();
    const t = setInterval(loadThreads, 20000);
    return () => clearInterval(t);
  }, [loadThreads]);

  const loadMessages = useCallback(async () => {
    if (!active) { setMessages([]); return; }
    try { setMessages(await getOfficeChatMessages(active)); } catch { /* keep old */ }
  }, [active]);
  useEffect(() => { loadMessages(); }, [loadMessages]);

  const thread = threads.find((th) => th.id === active);
  const act = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { await fn(); success(msg); await loadThreads(); await loadMessages(); }
    catch (e: any) { error(e?.message || tl("Action failed")); }
    setBusy(false);
  };

  return (
    <section className="space-y-3" id="office-chat">
      <h2 className="text-xl font-bold">{tl("Parent messages (office inbox)")}</h2>
      <div className="grid md:grid-cols-[280px_1fr] gap-4">
        <div className="border rounded bg-white p-4 space-y-2">
          {loading && !threads.length && <ListSkeleton rows={3} label={tl("Loading parent messages")} />}
          {!loading && !threads.length && (
            <EmptyState title={tl("No parent messages yet")}
              description={tl("When a parent writes from the parent portal, it will appear here.")} />)}
          {threads.map((th) => (
            <button key={th.id} onClick={() => setActive(th.id)}
              className={`block w-full text-left rounded px-3 py-2 min-h-[44px] ${
                active === th.id ? "bg-blue-600 text-white" : "bg-gray-100"}`}>
              <span className="font-semibold">{th.parent_name || tl("Parent")}</span>
              {th.student_name ? ` · ${th.student_name}` : ""}
              {th.unread_count ? ` · ${th.unread_count} new` : ""}
              {th.status === "closed" ? tl(" · closed") : ""}
              <span className="block text-xs opacity-75 truncate">
                {th.last_message?.body || ""}
              </span>
            </button>))}
        </div>
        <div className="border rounded bg-white p-4 flex flex-col min-h-[320px]">
          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {messages.map((m) => (
              <div key={m.id} className="text-sm">
                <div className="font-semibold">
                  {m.sender_type === "parent" ? (m.sender_name || tl("Parent")) : tlf("Office ({0})", m.sender_name || "staff")}
                  <span className="text-gray-400 font-normal">
                    {" "}{m.created_at ? new Date(m.created_at).toLocaleString() : ""}
                    {m.read_at ? tl(" · read") : ""}
                  </span>
                </div>
                <div className="whitespace-pre-wrap">{m.body}</div>
              </div>))}
            {!messages.length && (
              <EmptyState title={active ? tl("No messages yet") : tl("No conversation selected")}
                description={tl("Pick a parent conversation on the left.")} />)}
          </div>
          {thread && thread.status !== "closed" ? (
            <form className="mt-4 space-y-2" onSubmit={(e) => {
              e.preventDefault();
              if (!active || !reply.trim()) return;
              act(async () => { await replyOfficeChat(active, reply.trim()); setReply(""); }, tl("Reply sent"));
            }}>
              <label className="text-sm">{tl("Reply to parent")} <textarea className={inputCls} rows={2} value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder={tl("Assalam-o-Alaikum…")} /></label>
              <div className="flex gap-2">
                <Button type="submit" disabled={busy || !reply.trim()}>{tl("Send reply")}</Button>
                <Button type="button" disabled={busy}
                  onClick={() => active && act(() => closeOfficeChat(active), tl("Conversation closed"))}>
                  {tl("Close conversation")} </Button>
              </div>
            </form>
          ) : thread ? (
            <p className="mt-4 text-sm text-gray-500">{tl("This conversation is closed. The parent can start a new one from the parent portal.")}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
