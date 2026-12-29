"use client";
/** Phase 6C: Library — books, members, issue/return, overdue, fines. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import { ListSkeleton, PageSkeleton } from "@/components/ui/LoadingState";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { StudentPicker, PickedStudent } from "@/components/ui/StudentPicker";
import {
  getBooks, createBook, getMembers, createMember, issueBook, returnBook,
  getIssuedBooks, getOverdueBooks, getLibrarySummary,
} from "@/lib/phase6c-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export default function LibraryPage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [books, setBooks] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [issued, setIssued] = useState<any[]>([]);
  const [overdue, setOverdue] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [bookForm, setBookForm] = useState({ title: "", author: "", isbn: "", category: "", total_copies: 1 });
  const [memberForm, setMemberForm] = useState({ member_type: "student", name: "", class_name: "", phone: "" });
  const [pickedMember, setPickedMember] = useState<PickedStudent | null>(null);
  const [issueForm, setIssueForm] = useState({ book_id: "", member_id: "", loan_days: 14, fine_per_day: 10 });

  const load = useCallback(async () => {
    try {
      const [b, m, i, o, s] = await Promise.all([
        getBooks(debouncedSearch ? { search: debouncedSearch } : undefined), getMembers(),
        getIssuedBooks(), getOverdueBooks(), getLibrarySummary(),
      ]);
      setBooks(Array.isArray(b) ? b : []); setMembers(Array.isArray(m) ? m : []); setIssued(Array.isArray(i) ? i : []); setOverdue(Array.isArray(o) ? o : []); setSummary(s && typeof s === "object" ? s : null);
    } catch { error(tl("Could not load library")); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { await fn(); success(msg); load(); }
    catch (e: any) { error(e?.message || tl("Action failed")); }
    setBusy(false);
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("Library")}</h1>
        {loading && !summary && <PageSkeleton cards={4} rows={4} label={tl("Loading library")} />}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[["Titles", summary.total_titles], ["Copies", summary.total_copies],
              ["Issued", summary.issued_copies], ["Overdue", summary.overdue_count],
              ["Available", summary.available_copies], ["Members", summary.members],
              ["Unpaid fines", summary.unpaid_fines]].map(([k, v]) => (
              <div key={k as string} className="border rounded p-3 bg-white">
                <div className="text-sm text-gray-500">{k}</div>
                <div className="text-xl font-semibold">{v as any}</div>
              </div>))}
          </div>
        )}

        <form className="border rounded p-4 space-y-3 bg-white" onSubmit={(e) => {
          e.preventDefault();
          run(() => createBook({ ...bookForm, author: bookForm.author || null,
            isbn: bookForm.isbn || null, category: bookForm.category || null }), tl("Book added"));
        }}>
          <h2 className="text-lg font-semibold">{tl("Add Book")}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <label className="text-sm">{tl("Title")}<input required className={inputCls} value={bookForm.title}
              onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} /></label>
            <label className="text-sm">{tl("Author")}<input className={inputCls} value={bookForm.author}
              onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} /></label>
            <label className="text-sm">{tl("ISBN")}<input className={inputCls} value={bookForm.isbn}
              onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} /></label>
            <label className="text-sm">{tl("Category")}<input className={inputCls} value={bookForm.category}
              onChange={(e) => setBookForm({ ...bookForm, category: e.target.value })} /></label>
            <label className="text-sm">{tl("Copies")}<input type="number" min={0} className={inputCls}
              value={bookForm.total_copies}
              onChange={(e) => setBookForm({ ...bookForm, total_copies: Number(e.target.value) })} /></label>
          </div>
          <Button type="submit" disabled={busy}>{tl("Add Book")}</Button>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form className="border rounded p-4 space-y-3 bg-white" onSubmit={(e) => {
            e.preventDefault();
            run(() => createMember({ ...memberForm, class_name: memberForm.class_name || null,
              phone: memberForm.phone || null }), tl("Member added"));
          }}>
            <h2 className="text-lg font-semibold">{tl("Add Member")}</h2>
            <label className="text-sm">{tl("Type")}<select className={inputCls} value={memberForm.member_type}
              onChange={(e) => setMemberForm({ ...memberForm, member_type: e.target.value })}>
              <option value="student">{tl("Student")}</option><option value="staff">{tl("Staff")}</option></select></label>
            {memberForm.member_type === "student" ? (
              <label className="text-sm">{tl("Student")} <StudentPicker value={pickedMember} onPick={(s) => { setPickedMember(s);
                  setMemberForm({ ...memberForm, name: s ? s.full_name : "",
                    class_name: s?.class_name || "" }); }} /></label>
            ) : (
              <label className="text-sm">{tl("Name")}<input required className={inputCls} value={memberForm.name}
                onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })} /></label>
            )}
            <label className="text-sm">{tl("Class")}<input className={inputCls} value={memberForm.class_name}
              onChange={(e) => setMemberForm({ ...memberForm, class_name: e.target.value })} /></label>
            <Button type="submit" disabled={busy}>{tl("Add Member")}</Button>
          </form>

          <form className="border rounded p-4 space-y-3 bg-white" onSubmit={(e) => {
            e.preventDefault();
            run(() => issueBook({ book_id: Number(issueForm.book_id),
              member_id: Number(issueForm.member_id),
              loan_days: issueForm.loan_days, fine_per_day: issueForm.fine_per_day }), tl("Book issued"));
          }}>
            <h2 className="text-lg font-semibold">{tl("Issue Book")}</h2>
            <label className="text-sm">{tl("Book")}<select required className={inputCls} value={issueForm.book_id}
              onChange={(e) => setIssueForm({ ...issueForm, book_id: e.target.value })}>
              <option value="">{tl("Select book")}</option>
              {books.map((b) => <option key={b.id} value={b.id} disabled={b.available_copies < 1}>
                {b.title} ({b.available_copies}{' '}{tl("available)")}</option>)}
            </select></label>
            <label className="text-sm">{tl("Member")}<select required className={inputCls} value={issueForm.member_id}
              onChange={(e) => setIssueForm({ ...issueForm, member_id: e.target.value })}>
              <option value="">{tl("Select member")}</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.member_type})</option>)}
            </select></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">{tl("Loan days")}<input type="number" min={1} className={inputCls}
                value={issueForm.loan_days}
                onChange={(e) => setIssueForm({ ...issueForm, loan_days: Number(e.target.value) })} /></label>
              <label className="text-sm">{tl("Fine / day")}<input type="number" min={0} className={inputCls}
                value={issueForm.fine_per_day}
                onChange={(e) => setIssueForm({ ...issueForm, fine_per_day: Number(e.target.value) })} /></label>
            </div>
            <Button type="submit" disabled={busy}>{tl("Issue")}</Button>
          </form>
        </div>

        <div className="flex gap-3 items-end">
          <label className="text-sm flex-1">{tl("Search books")}<input className={inputCls} value={search}
            onChange={(e) => setSearch(e.target.value)} placeholder={tl("Title, author or ISBN")} /></label>
          <Button variant="outline" onClick={load}>{tl("Refresh")}</Button>
        </div>
        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left">
              <th className="p-3">{tl("Title")}</th><th className="p-3">{tl("Author")}</th>
              <th className="p-3">{tl("ISBN")}</th><th className="p-3">{tl("Category")}</th>
              <th className="p-3">{tl("Copies")}</th><th className="p-3">{tl("Issued")}</th>
              <th className="p-3">{tl("Available")}</th></tr></thead>
            <tbody>{books.map((b) => (
              <tr key={b.id} className="border-b">
                <td className="p-3">{b.title}</td><td className="p-3">{b.author || "-"}</td>
                <td className="p-3">{b.isbn || "-"}</td><td className="p-3">{b.category || "-"}</td>
                <td className="p-3">{b.total_copies}</td><td className="p-3">{b.issued_copies}</td>
                <td className="p-3">{b.available_copies}</td></tr>))}
              {!loading && books.length === 0 && <tr><td className="p-3" colSpan={7}><EmptyState title={search ? tl("No books match your search") : tl("No books yet")} description={search ? tl("Try a different title, author or ISBN.") : tl("Add your first book using the Add Book form above.")} /></td></tr>}
            </tbody>
          </table>
        </div>

        <h2 className="text-lg font-semibold">{tl("Currently Issued (")}{issued.length})
          {overdue.length > 0 && <span className="text-red-600"> — {overdue.length}  {tl("overdue")}</span>}</h2>
        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left">
              <th className="p-3">{tl("Book")}</th><th className="p-3">{tl("Member")}</th>
              <th className="p-3">{tl("Issued")}</th><th className="p-3">{tl("Due")}</th>
              <th className="p-3">{tl("Fine so far")}</th><th className="p-3">{tl("Action")}</th></tr></thead>
            <tbody>{issued.map((i) => (
              <tr key={i.id} className={`border-b ${i.is_overdue ? "bg-red-50" : ""}`}>
                <td className="p-3">{i.book_title}</td>
                <td className="p-3">{i.member_name} ({i.member_type})</td>
                <td className="p-3">{i.issue_date}</td><td className="p-3">{i.due_date}</td>
                <td className="p-3">{i.fine_amount}</td>
                <td className="p-3"><Button variant="outline" disabled={busy}
                  onClick={() => run(async () => {
                    const r = await returnBook(i.id, {});
                    if (r.fine_amount > 0) success(tlf("Fine: {0}", r.fine_amount));
                  }, tl("Book returned"))}>{tl("Return")}</Button></td></tr>))}
              {!loading && issued.length === 0 && <tr><td className="p-3" colSpan={6}><EmptyState title={tl("Nothing issued")} description={tl("Issue a book to a member using the Issue Book form above.")} /></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
