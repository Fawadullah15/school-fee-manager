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

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const rs = (v: any) => `Rs ${Number(v || 0).toLocaleString()}`;

export default function HostelPage() {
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
    } catch { error("Could not load hostel"); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { await fn(); success(msg); load(); }
    catch (e: any) { error(e?.message || "Action failed"); }
    setBusy(false);
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">Hostel</h1>
        {loading && !summary && <PageSkeleton cards={4} rows={4} label="Loading hostel" />}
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
            e.preventDefault(); run(() => createDorm(dorm), "Dorm added"); }}>
            <h2 className="font-semibold">Add dorm</h2>
            <label className="text-sm">Name<input required className={inputCls} value={dorm.name}
              onChange={(e) => setDorm({ ...dorm, name: e.target.value })} /></label>
            <label className="text-sm">For<select className={inputCls} value={dorm.gender}
              onChange={(e) => setDorm({ ...dorm, gender: e.target.value })}>
              <option value="boys">Boys</option><option value="girls">Girls</option>
              <option value="mixed">Mixed</option></select></label>
            <label className="text-sm">Warden<input className={inputCls} value={dorm.warden_name}
              onChange={(e) => setDorm({ ...dorm, warden_name: e.target.value })} /></label>
            <label className="text-sm">Warden phone<input className={inputCls} value={dorm.warden_phone}
              onChange={(e) => setDorm({ ...dorm, warden_phone: e.target.value })} /></label>
            <Button type="submit" disabled={busy}>Add Dorm</Button>
          </form>

          <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
            e.preventDefault();
            run(() => createRoom({ ...room, dorm_id: Number(room.dorm_id) }), "Room added"); }}>
            <h2 className="font-semibold">Add room</h2>
            <label className="text-sm">Dorm<select required className={inputCls} value={room.dorm_id}
              onChange={(e) => setRoom({ ...room, dorm_id: e.target.value })}>
              <option value="">Select…</option>
              {dorms.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label className="text-sm">Room number<input required className={inputCls} value={room.room_number}
              onChange={(e) => setRoom({ ...room, room_number: e.target.value })} /></label>
            <label className="text-sm">Beds (capacity)<input type="number" min="1" className={inputCls}
              value={room.capacity} onChange={(e) => setRoom({ ...room, capacity: Number(e.target.value) })} /></label>
            <label className="text-sm">Monthly fee (Rs)<input type="number" min="0" className={inputCls}
              value={room.monthly_fee} onChange={(e) => setRoom({ ...room, monthly_fee: Number(e.target.value) })} /></label>
            <Button type="submit" disabled={busy}>Add Room</Button>
          </form>

          <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
            e.preventDefault();
            run(() => createAllocation({ room_id: Number(alloc.room_id),
              student_name: alloc.student_name, bed_number: alloc.bed_number || undefined }),
              "Bed allocated"); }}>
            <h2 className="font-semibold">Allocate bed</h2>
            <label className="text-sm">Room<select required className={inputCls} value={alloc.room_id}
              onChange={(e) => setAlloc({ ...alloc, room_id: e.target.value })}>
              <option value="">Select…</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>
                Room {r.room_number} — {r.free_beds} free / {r.capacity}</option>)}</select></label>
            <label className="text-sm">Student
              <StudentPicker value={pickedStudent} onPick={(s) => { setPickedStudent(s);
                setAlloc({ ...alloc, student_name: s ? s.full_name : "" }); }} /></label>
            <label className="text-sm">Bed number<input className={inputCls} value={alloc.bed_number}
              onChange={(e) => setAlloc({ ...alloc, bed_number: e.target.value })} /></label>
            <Button type="submit" disabled={busy}>Allocate</Button>
          </form>
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <h2 className="font-semibold p-4 pb-0">Rooms</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">Room</th><th className="p-3">Capacity</th>
              <th className="p-3">Occupied</th><th className="p-3">Free</th><th className="p-3">Monthly fee</th>
            </tr></thead>
            <tbody>{rooms.map((r) => (
              <tr key={r.id} className="border-b">
                <td className="p-3">{r.room_number}</td><td className="p-3">{r.capacity}</td>
                <td className="p-3">{r.occupied}</td><td className="p-3">{r.free_beds}</td>
                <td className="p-3">{rs(r.monthly_fee)}</td>
              </tr>))}</tbody>
          </table>
          {!loading && !rooms.length && <div className="p-4"><EmptyState title="No rooms yet" description="Add a dorm first, then add rooms to it using the forms above." /></div>}
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <h2 className="font-semibold p-4 pb-0">Allocations</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">Student</th><th className="p-3">Bed</th>
              <th className="p-3">From</th><th className="p-3">Fee</th>
              <th className="p-3">Status</th><th className="p-3">Action</th>
            </tr></thead>
            <tbody>{allocs.map((a) => (
              <tr key={a.id} className="border-b">
                <td className="p-3">{a.student_name}</td><td className="p-3">{a.bed_number}</td>
                <td className="p-3">{a.allocation_date}</td><td className="p-3">{rs(a.monthly_fee)}</td>
                <td className="p-3">{a.status}</td>
                <td className="p-3">{a.status === "active" && (
                  <Button variant="outline" disabled={busy}
                    onClick={() => run(() => checkoutAllocation(a.id), "Checked out")}>Checkout</Button>)}</td>
              </tr>))}</tbody>
          </table>
          {!loading && !allocs.length && <div className="p-4"><EmptyState title="No allocations yet" description="Allocate a bed to a student using the Allocate form above." /></div>}
        </div>
      </div>
    </AppShell>
  );
}
