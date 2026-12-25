"use client";

/**
 * Phase 6A: ID cards + Admit cards.
 * Student and staff ID-card data (photo, validity, QR payload), bulk
 * print sheets (PDF/HTML), and exam admit cards bulk-generated per
 * exam term and class with bulk printing.
 */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getAvailableClasses, getExamTerms, getStudents } from "@/lib/api";
import {
  AdmitCard, IdCard, StaffMemberRecord,
  bulkGenerateAdmitCards, deleteIdCard, getAdmitCards, getIdCards,
  getStaffMembers, openAdmitCardsPdf, openAdmitCardsSheetHtml,
  openIdCardsBulkPdf, openIdCardsSheetHtml, updateIdCard, upsertIdCard,
} from "@/lib/phase6a-api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export default function IdCardsPage() {
  const { success, error } = useToast();
  const [tab, setTab] = useState<"id" | "admit">("id");
  const [classes, setClasses] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // --- ID cards state ---
  const [personType, setPersonType] = useState<"student" | "staff">("student");
  const [className, setClassName] = useState("");
  const [section, setSection] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [cards, setCards] = useState<IdCard[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMemberRecord[]>([]);
  const [cardForm, setCardForm] = useState({
    person_id: "", photo_url: "", blood_group: "",
    emergency_contact: "", valid_until: "", card_number: "",
  });

  // --- Admit cards state ---
  const [terms, setTerms] = useState<any[]>([]);
  const [termId, setTermId] = useState("");
  const [admitClass, setAdmitClass] = useState("");
  const [admitSection, setAdmitSection] = useState("");
  const [room, setRoom] = useState("");
  const [rollPrefix, setRollPrefix] = useState("");
  const [rollStart, setRollStart] = useState("1");
  const [admitCards, setAdmitCards] = useState<AdmitCard[]>([]);

  const loadCards = useCallback(async () => {
    try {
      setCards(await getIdCards({
        person_type: personType,
        class_name: personType === "student" ? className : undefined,
        section: personType === "student" ? section : undefined,
      }));
    } catch { error("Could not load ID cards"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personType, className, section]);

  const loadAdmit = useCallback(async () => {
    if (!termId) { setAdmitCards([]); return; }
    try {
      setAdmitCards(await getAdmitCards({
        exam_term_id: termId, class_name: admitClass,
        section: admitSection || undefined,
      }));
    } catch { error("Could not load admit cards"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termId, admitClass, admitSection]);

  useEffect(() => {
    getAvailableClasses().then((rows) => {
      setClasses(rows);
      if (rows.length) {
        setClassName((c) => c || rows[0]);
        setAdmitClass((c) => c || rows[0]);
      }
    }).catch(() => error("Could not load classes"));
    getExamTerms().then((rows: any[]) => {
      setTerms(rows);
      if (rows.length) setTermId(String(rows[0].id));
    }).catch(() => {});
    getStaffMembers().then(setStaffMembers).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { loadCards(); }, [loadCards]);
  useEffect(() => { loadAdmit(); }, [loadAdmit]);

  useEffect(() => {
    if (personType !== "student" || !className) { setStudents([]); return; }
    getStudents({ class_name: className, page_size: 500 } as any)
      .then((res: any) => setStudents(res.items || res.students || []))
      .catch(() => {});
  }, [personType, className]);

  const people = personType === "student"
    ? students.map((s: any) => ({
        id: s.id,
        label: `${s.full_name || `${s.first_name} ${s.last_name || ""}`}`
          + `${s.section ? ` (${s.section})` : ""} — ${s.student_id}`,
      }))
    : staffMembers.map((m) => ({
        id: m.id, label: `${m.name} — ${m.designation}`,
      }));

  const saveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardForm.person_id) { error("Choose a person first"); return; }
    setBusy(true);
    try {
      const card = await upsertIdCard({
        person_type: personType,
        student_id: personType === "student"
          ? Number(cardForm.person_id) : undefined,
        staff_id: personType === "staff"
          ? Number(cardForm.person_id) : undefined,
        photo_url: cardForm.photo_url.trim() || undefined,
        blood_group: cardForm.blood_group.trim() || undefined,
        emergency_contact: cardForm.emergency_contact.trim() || undefined,
        valid_until: cardForm.valid_until || undefined,
        card_number: cardForm.card_number.trim() || undefined,
      });
      success(`ID card ${card.card_number} saved for ${card.name}`);
      loadCards();
    } catch (err: any) {
      error(err?.message || "Could not save the ID card");
    }
    setBusy(false);
  };

  const setCardStatus = async (card: IdCard, status: string) => {
    try {
      await updateIdCard(card.id, { status });
      success(`Card ${card.card_number} marked ${status}`);
      loadCards();
    } catch { error("Could not update the card"); }
  };

  const removeCard = async (card: IdCard) => {
    if (!window.confirm(`Delete ID card data for ${card.name}?`)) return;
    try {
      await deleteIdCard(card.id);
      success("ID card deleted");
      loadCards();
    } catch { error("Could not delete the card"); }
  };

  const printIdPdf = async () => {
    setBusy(true);
    try {
      await openIdCardsBulkPdf({
        person_type: personType,
        class_name: personType === "student" ? className : undefined,
        section: personType === "student" && section ? section : undefined,
        valid_until: validUntil || undefined,
      });
      success("ID card sheet opened (missing cards were created)");
      loadCards();
    } catch (err: any) {
      error(err?.message || "Could not print ID cards");
    }
    setBusy(false);
  };

  const generateAdmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termId || !admitClass) {
      error("Choose an exam term and class first");
      return;
    }
    setBusy(true);
    try {
      const result = await bulkGenerateAdmitCards({
        exam_term_id: Number(termId),
        class_name: admitClass,
        section: admitSection.trim() || undefined,
        room: room.trim() || undefined,
        roll_prefix: rollPrefix.trim() || undefined,
        roll_start: Number(rollStart) || 1,
      });
      success(
        `Admit cards: ${result.created} created, `
        + `${result.updated} updated (${result.total} total)`);
      loadAdmit();
    } catch (err: any) {
      error(err?.message || "Could not generate admit cards");
    }
    setBusy(false);
  };

  const admitPrintParams = {
    exam_term_id: termId, class_name: admitClass,
    section: admitSection || undefined,
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">ID Cards &amp; Admit Cards</h1>
        <div className="flex gap-2">
          <Button variant={tab === "id" ? undefined : "outline"}
            onClick={() => setTab("id")}>
            ID Cards
          </Button>
          <Button variant={tab === "admit" ? undefined : "outline"}
            onClick={() => setTab("admit")}>
            Admit Cards
          </Button>
        </div>

        {tab === "id" && (
          <>
            <div className="border rounded p-4 space-y-3 bg-white">
              <h2 className="text-lg font-semibold">Bulk print ID cards</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="text-sm">Cards for
                  <select className={inputCls} value={personType}
                    onChange={(e) => setPersonType(
                      e.target.value as "student" | "staff")}>
                    <option value="student">Students</option>
                    <option value="staff">Staff</option>
                  </select>
                </label>
                {personType === "student" && (
                  <>
                    <label className="text-sm">Class
                      <select className={inputCls} value={className}
                        onChange={(e) => setClassName(e.target.value)}>
                        {classes.map((c) => (
                          <option key={c} value={c}>{c}</option>))}
                        {!classes.length && <option value="">Loading…</option>}
                      </select>
                    </label>
                    <label className="text-sm">Section (optional)
                      <input className={inputCls} value={section}
                        placeholder="All sections"
                        onChange={(e) => setSection(e.target.value)} />
                    </label>
                  </>
                )}
                <label className="text-sm">Valid until (new cards)
                  <input type="date" className={inputCls} value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)} />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={printIdPdf} disabled={busy}>
                  Print sheet (PDF)
                </Button>
                <Button variant="outline" disabled={busy}
                  onClick={() => openIdCardsSheetHtml({
                    person_type: personType,
                    class_name: personType === "student"
                      ? className : undefined,
                    section: personType === "student" && section
                      ? section : undefined,
                  }).catch((err: any) =>
                    error(err?.message || "Could not open the sheet"))}>
                  Print sheet (HTML)
                </Button>
                <Button variant="outline" onClick={loadCards}>
                  Refresh list
                </Button>
              </div>
              <p className="text-xs text-gray-600">
                Printing creates card data automatically for people who
                do not have a card yet. Each card carries a QR code with
                the card number.
              </p>
            </div>

            <form onSubmit={saveCard}
              className="border rounded p-4 space-y-3 bg-white">
              <h2 className="text-lg font-semibold">
                Add / edit one {personType} card
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="text-sm">
                  {personType === "student" ? "Student" : "Staff member"}
                  <select className={inputCls} required
                    value={cardForm.person_id}
                    onChange={(e) => setCardForm(
                      { ...cardForm, person_id: e.target.value })}>
                    <option value="">{people.length ? "Choose…"
                        : personType === "student"
                          ? `No students in ${className || "this class"} — choose another class above`
                          : "No staff yet — add staff first"}</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>))}
                  </select>
                </label>
                <label className="text-sm">Photo URL
                  <input className={inputCls} value={cardForm.photo_url}
                    placeholder="https://…/photo.jpg"
                    onChange={(e) => setCardForm(
                      { ...cardForm, photo_url: e.target.value })} />
                </label>
                <label className="text-sm">Blood group
                  <input className={inputCls} value={cardForm.blood_group}
                    placeholder="B+"
                    onChange={(e) => setCardForm(
                      { ...cardForm, blood_group: e.target.value })} />
                </label>
                <label className="text-sm">Emergency contact
                  <input className={inputCls}
                    value={cardForm.emergency_contact}
                    onChange={(e) => setCardForm(
                      { ...cardForm, emergency_contact: e.target.value })} />
                </label>
                <label className="text-sm">Valid until
                  <input type="date" className={inputCls}
                    value={cardForm.valid_until}
                    onChange={(e) => setCardForm(
                      { ...cardForm, valid_until: e.target.value })} />
                </label>
                <label className="text-sm">Card number (optional)
                  <input className={inputCls} value={cardForm.card_number}
                    placeholder="Automatic if empty"
                    onChange={(e) => setCardForm(
                      { ...cardForm, card_number: e.target.value })} />
                </label>
              </div>
              <Button type="submit" disabled={busy}>Save card data</Button>
            </form>

            <div className="overflow-x-auto border rounded bg-white">
              <table className="w-full text-sm">
                <thead><tr className="text-left border-b">
                  <th className="p-3">Photo</th>
                  <th className="p-3">Name</th>
                  <th className="p-3">Card No</th>
                  <th className="p-3">Valid until</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Actions</th>
                </tr></thead>
                <tbody>
                  {cards.map((card) => (
                    <tr key={card.id} className="border-b align-top">
                      <td className="p-3">
                        {card.photo_url
                          ? <img src={card.photo_url} alt="" loading="lazy" decoding="async" width={40} height={48}
                              className="w-10 h-12 object-cover border" />
                          : <span className="text-gray-400">—</span>}
                      </td>
                      <td className="p-3">{card.name}
                        <div className="text-gray-500">
                          {card.detail_line} — {card.code}
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {card.card_number}
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {card.valid_until || "—"}
                      </td>
                      <td className="p-3">{card.status}</td>
                      <td className="p-3 whitespace-nowrap">
                        {card.status !== "Active" && (
                          <button type="button"
                            className="px-3 py-2 border rounded min-h-[44px] mr-2"
                            onClick={() => setCardStatus(card, "Active")}>
                            Activate
                          </button>
                        )}
                        {card.status === "Active" && (
                          <>
                            <button type="button"
                              className="px-3 py-2 border rounded min-h-[44px] mr-2"
                              onClick={() => setCardStatus(card, "Lost")}>
                              Mark lost
                            </button>
                            <button type="button"
                              className="px-3 py-2 border rounded min-h-[44px] mr-2 text-red-700"
                              onClick={() => setCardStatus(card, "Revoked")}>
                              Revoke
                            </button>
                          </>
                        )}
                        <button type="button"
                          className="px-3 py-2 border rounded min-h-[44px] text-red-700"
                          onClick={() => removeCard(card)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!cards.length && (
                    <tr><td className="p-4" colSpan={6}>
                      No ID cards yet for this selection. Use
                      “Print sheet” to create them in bulk.
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "admit" && (
          <>
            <form onSubmit={generateAdmit}
              className="border rounded p-4 space-y-3 bg-white">
              <h2 className="text-lg font-semibold">
                Generate admit cards for an exam
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="text-sm">Exam term
                  <select className={inputCls} required value={termId}
                    onChange={(e) => setTermId(e.target.value)}>
                    {terms.map((t: any) => (
                      <option key={t.id} value={t.id}>{t.name}</option>))}
                    {!terms.length && (
                      <option value="">No exam terms — create one on
                        the Exams page</option>)}
                  </select>
                </label>
                <label className="text-sm">Class
                  <select className={inputCls} value={admitClass}
                    onChange={(e) => setAdmitClass(e.target.value)}>
                    {classes.map((c) => (
                      <option key={c} value={c}>{c}</option>))}
                    {!classes.length && <option value="">Loading…</option>}
                  </select>
                </label>
                <label className="text-sm">Section (optional)
                  <input className={inputCls} value={admitSection}
                    placeholder="All sections"
                    onChange={(e) => setAdmitSection(e.target.value)} />
                </label>
                <label className="text-sm">Exam room (optional)
                  <input className={inputCls} value={room}
                    placeholder="Room 5"
                    onChange={(e) => setRoom(e.target.value)} />
                </label>
                <label className="text-sm">Roll number prefix (optional)
                  <input className={inputCls} value={rollPrefix}
                    placeholder="Empty = admission number"
                    onChange={(e) => setRollPrefix(e.target.value)} />
                </label>
                <label className="text-sm">Roll numbers start at
                  <input type="number" min={1} className={inputCls}
                    value={rollStart}
                    onChange={(e) => setRollStart(e.target.value)} />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy}>
                  Generate / update cards
                </Button>
                <Button type="button" variant="outline" disabled={busy}
                  onClick={() => openAdmitCardsPdf(admitPrintParams)
                    .catch((err: any) =>
                      error(err?.message || "Could not print admit cards"))}>
                  Print sheet (PDF)
                </Button>
                <Button type="button" variant="outline" disabled={busy}
                  onClick={() => openAdmitCardsSheetHtml(admitPrintParams)
                    .catch((err: any) =>
                      error(err?.message || "Could not open the sheet"))}>
                  Print sheet (HTML)
                </Button>
                <Button type="button" variant="outline" onClick={loadAdmit}>
                  Refresh list
                </Button>
              </div>
            </form>

            <div className="overflow-x-auto border rounded bg-white">
              <table className="w-full text-sm">
                <thead><tr className="text-left border-b">
                  <th className="p-3">Roll No</th>
                  <th className="p-3">Student</th>
                  <th className="p-3">Class</th>
                  <th className="p-3">Room</th>
                  <th className="p-3">Subjects</th>
                  <th className="p-3">Status</th>
                </tr></thead>
                <tbody>
                  {admitCards.map((card) => (
                    <tr key={card.id} className="border-b align-top">
                      <td className="p-3 whitespace-nowrap">
                        {card.roll_number}
                      </td>
                      <td className="p-3">{card.student_name}
                        <div className="text-gray-500">
                          {card.student_code}
                        </div>
                      </td>
                      <td className="p-3 whitespace-nowrap">
                        {card.class_name}
                        {card.section ? ` ${card.section}` : ""}
                      </td>
                      <td className="p-3">{card.room || "—"}</td>
                      <td className="p-3">
                        {card.subjects.join(", ") || "—"}
                      </td>
                      <td className="p-3">{card.status}</td>
                    </tr>
                  ))}
                  {!admitCards.length && (
                    <tr><td className="p-4" colSpan={6}>
                      No admit cards for this exam term and class yet.
                      Generate them above.
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
