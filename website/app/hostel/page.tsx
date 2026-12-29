"use client";
/** Phase 7D: Hostel dorms, rooms and bed allocations. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import { ListSkeleton, PageSkeleton } from "@/components/ui/LoadingState";
import { StudentPicker, PickedStudent } from "@/components/ui/StudentPicker";
import {
  getDorms, createDorm, getRooms, createRoom, getAllocations,
  createAllocation, checkoutAllocation, getHostelSummary,
} from "@/lib/phase7d-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const rs = (v: any) => `Rs ${Number(v || 0).toLocaleString()}`;

export default function HostelPage() {
  const { tl } = useLanguage();
  const { success, error } = useToast();
  const [dorms, setDorms] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [allocs, setAllocs] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dorm, setDorm] = useState({ name: "", gender: "boys", warden_name: "", warden_phone: "" });
  const [room, setRoom] = useState({ dorm_id: "", room_number: "", capacity: 4, monthly_fee: 0 });
  const [alloc, setAlloc] = useState({ room_id: "", student_name: "", bed_number: "" });
  const [pickedStudent, setPickedStudent] = useState<PickedStudent | null>(null);

  const load = useCallback(async () => {
    try {
      const [d, r, a, s] = await Promise.all([
        getDorms(), getRooms(), getAllocations(), getHostelSummary()]);
      setDorms(d); setRooms(r); setAllocs(a); setSummary(s);
    } catch { error(tl("Could not load hostel")); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
        <h1 className="text-2xl font-bold">{tl("Hostel")}</h1>
        {loading && !summary && <PageSkeleton cards={4} rows={4} label={tl("Loading hostel")} />}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[["Dorms / Rooms", `${summary.dorms} / ${summary.rooms}`],
              ["Beds occupied", `${summary.occupied_beds} / ${summary.total_beds}`],
              ["Free beds", summary.free_beds],
              ["Monthly fee income", rs(summary.monthly_fee_income)]].map(([k, v]) => (
              <div key={k as string} className="border rounded p-3 bg-white">
                <div className="text-sm text-gray-500">{k}</div>
                <div className="text-xl font-semibold">{v as any}</div>
              </div>))}
          </div>)}

        <div className="grid md:grid-cols-3 gap-4">
          <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
            e.preventDefault(); run(() => createDorm(dorm), tl("Dorm added")); }}>
            <h2 className="font-semibold">{tl("Add dorm")}</h2>
            <label className="text-sm">{tl("Name")}<input required className={inputCls} value={dorm.name}
              onChange={(e) => setDorm({ ...dorm, name: e.target.value })} /></label>
            <label className="text-sm">{tl("For")}<select className={inputCls} value={dorm.gender}
              onChange={(e) => setDorm({ ...dorm, gender: e.target.value })}>
              <option value="boys">{tl("Boys")}</option><option value="girls">{tl("Girls")}</option>
              <option value="mixed">{tl("Mixed")}</option></select></label>
            <label className="text-sm">{tl("Warden")}<input className={inputCls} value={dorm.warden_name}
              onChange={(e) => setDorm({ ...dorm, warden_name: e.target.value })} /></label>
            <label className="text-sm">{tl("Warden phone")}<input className={inputCls} value={dorm.warden_phone}
              onChange={(e) => setDorm({ ...dorm, warden_phone: e.target.value })} /></label>
            <Button type="submit" disabled={busy}>{tl("Add Dorm")}</Button>
          </form>

          <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
            e.preventDefault();
            run(() => createRoom({ ...room, dorm_id: Number(room.dorm_id) }), tl("Room added")); }}>
            <h2 className="font-semibold">{tl("Add room")}</h2>
            <label className="text-sm">{tl("Dorm")}<select required className={inputCls} value={room.dorm_id}
              onChange={(e) => setRoom({ ...room, dorm_id: e.target.value })}>
              <option value="">{tl("Select…")}</option>
              {dorms.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label className="text-sm">{tl("Room number")}<input required className={inputCls} value={room.room_number}
              onChange={(e) => setRoom({ ...room, room_number: e.target.value })} /></label>
            <label className="text-sm">{tl("Beds (capacity)")}<input type="number" min="1" className={inputCls}
              value={room.capacity} onChange={(e) => setRoom({ ...room, capacity: Number(e.target.value) })} /></label>
            <label className="text-sm">{tl("Monthly fee (Rs)")}<input type="number" min="0" className={inputCls}
              value={room.monthly_fee} onChange={(e) => setRoom({ ...room, monthly_fee: Number(e.target.value) })} /></label>
            <Button type="submit" disabled={busy}>{tl("Add Room")}</Button>
          </form>

          <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
            e.preventDefault();
            run(() => createAllocation({ room_id: Number(alloc.room_id),
              student_name: alloc.student_name, bed_number: alloc.bed_number || undefined }),
              tl("Bed allocated")); }}>
            <h2 className="font-semibold">{tl("Allocate bed")}</h2>
            <label className="text-sm">{tl("Room")}<select required className={inputCls} value={alloc.room_id}
              onChange={(e) => setAlloc({ ...alloc, room_id: e.target.value })}>
              <option value="">{tl("Select…")}</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>
                {tl("Room")} {r.room_number} — {r.free_beds}{' '}{tl("free /")}{' '}{r.capacity}</option>)}</select></label>
            <label className="text-sm">{tl("Student")} <StudentPicker value={pickedStudent} onPick={(s) => { setPickedStudent(s);
                setAlloc({ ...alloc, student_name: s ? s.full_name : "" }); }} /></label>
            <label className="text-sm">{tl("Bed number")}<input className={inputCls} value={alloc.bed_number}
              onChange={(e) => setAlloc({ ...alloc, bed_number: e.target.value })} /></label>
            <Button type="submit" disabled={busy}>{tl("Allocate")}</Button>
          </form>
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <h2 className="font-semibold p-4 pb-0">{tl("Rooms")}</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">{tl("Room")}</th><th className="p-3">{tl("Capacity")}</th>
              <th className="p-3">{tl("Occupied")}</th><th className="p-3">{tl("Free")}</th><th className="p-3">{tl("Monthly fee")}</th>
            </tr></thead>
            <tbody>{rooms.map((r) => (
              <tr key={r.id} className="border-b">
                <td className="p-3">{r.room_number}</td><td className="p-3">{r.capacity}</td>
                <td className="p-3">{r.occupied}</td><td className="p-3">{r.free_beds}</td>
                <td className="p-3">{rs(r.monthly_fee)}</td>
              </tr>))}</tbody>
          </table>
          {!loading && !rooms.length && <div className="p-4"><EmptyState title={tl("No rooms yet")} description={tl("Add a dorm first, then add rooms to it using the forms above.")} /></div>}
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <h2 className="font-semibold p-4 pb-0">{tl("Allocations")}</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">{tl("Student")}</th><th className="p-3">{tl("Bed")}</th>
              <th className="p-3">{tl("From")}</th><th className="p-3">{tl("Fee")}</th>
              <th className="p-3">{tl("Status")}</th><th className="p-3">{tl("Action")}</th>
            </tr></thead>
            <tbody>{allocs.map((a) => (
              <tr key={a.id} className="border-b">
                <td className="p-3">{a.student_name}</td><td className="p-3">{a.bed_number}</td>
                <td className="p-3">{a.allocation_date}</td><td className="p-3">{rs(a.monthly_fee)}</td>
                <td className="p-3">{a.status}</td>
                <td className="p-3">{a.status === "active" && (
                  <Button variant="outline" disabled={busy}
                    onClick={() => run(() => checkoutAllocation(a.id), tl("Checked out"))}>{tl("Checkout")}</Button>)}</td>
              </tr>))}</tbody>
          </table>
          {!loading && !allocs.length && <div className="p-4"><EmptyState title={tl("No allocations yet")} description={tl("Allocate a bed to a student using the Allocate form above.")} /></div>}
        </div>
      </div>
    </AppShell>
  );
}
