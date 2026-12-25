"use client";
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { fetchFromApi } from "@/lib/api";
import { formatCurrency } from "@/lib/formatters";

type Vehicle = { id: number; registration_number: string; vehicle_type: string; capacity: number; driver_name?: string };
type Route = { id: number; name: string; start_point?: string; end_point?: string; monthly_fee: number; assigned_students: number };
type Assignment = { id: number; student_name: string; route_name: string; pickup_stop?: string; monthly_fee: number; is_active: boolean };
type Student = { id: number; first_name: string; last_name?: string; class_name: string };

const input = { padding: "10px 12px", border: "1px solid var(--color-border, #ccc)", borderRadius: 8, minHeight: 44 } as React.CSSProperties;
const btn = { padding: "10px 16px", borderRadius: 8, minHeight: 44, cursor: "pointer" } as React.CSSProperties;

export default function TransportPage() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [msg, setMsg] = useState("");
  const [vehicle, setVehicle] = useState({ registration_number: "", vehicle_type: "Van", capacity: 15, driver_name: "" });
  const [route, setRoute] = useState({ name: "", start_point: "", end_point: "", monthly_fee: 2000 });
  const [assign, setAssign] = useState({ student_id: 0, route_id: 0, pickup_stop: "" });

  const load = useCallback(async () => {
    try {
      setVehicles(await fetchFromApi<Vehicle[]>("/transport/vehicles"));
      setRoutes(await fetchFromApi<Route[]>("/transport/routes"));
      setAssignments(await fetchFromApi<Assignment[]>("/transport/assignments"));
      const s = await fetchFromApi<{ students?: Student[] } | Student[]>("/students?page_size=200");
      setStudents(Array.isArray(s) ? s : s.students || []);
    } catch { setMsg("Could not load transport data."); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const post = async (url: string, body: unknown, ok: string) => {
    try { await fetchFromApi(url, { method: "POST", body: JSON.stringify(body) }); setMsg(ok); load(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong."); }
  };

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
      <h1 className="text-2xl font-bold">Transport</h1>
      <p>Routes, vehicles and student assignments. Assigned students are charged the monthly transport fee automatically during fee generation.</p>
      {msg && <p role="status">{msg}</p>}
      <section className="border rounded bg-white p-4 space-y-3"><h2>Add Vehicle</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input style={input} placeholder="Registration number" value={vehicle.registration_number} onChange={(e) => setVehicle({ ...vehicle, registration_number: e.target.value })} />
        <input style={input} placeholder="Driver name" value={vehicle.driver_name} onChange={(e) => setVehicle({ ...vehicle, driver_name: e.target.value })} />
        <input style={input} type="number" aria-label="Capacity" value={vehicle.capacity} onChange={(e) => setVehicle({ ...vehicle, capacity: Number(e.target.value) })} />
        <button style={btn} onClick={() => post("/transport/vehicles", vehicle, "Vehicle added.")}>Add Vehicle</button>
      </div>
      <ul>{vehicles.map((v) => <li key={v.id}>{v.registration_number} · {v.vehicle_type} · {v.capacity} seats{v.driver_name ? ` · ${v.driver_name}` : ""}</li>)}</ul>
      </section>
      <section className="border rounded bg-white p-4 space-y-3"><h2>Add Route</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input style={input} placeholder="Route name" value={route.name} onChange={(e) => setRoute({ ...route, name: e.target.value })} />
        <input style={input} placeholder="From" value={route.start_point} onChange={(e) => setRoute({ ...route, start_point: e.target.value })} />
        <input style={input} placeholder="To" value={route.end_point} onChange={(e) => setRoute({ ...route, end_point: e.target.value })} />
        <input style={input} type="number" aria-label="Monthly fee" value={route.monthly_fee} onChange={(e) => setRoute({ ...route, monthly_fee: Number(e.target.value) })} />
        <button style={btn} onClick={() => post("/transport/routes", route, "Route added.")}>Add Route</button>
      </div>
      <ul>{routes.map((r) => <li key={r.id}><b>{r.name}</b> {r.start_point} → {r.end_point} · {formatCurrency(r.monthly_fee)}/month · {r.assigned_students} students</li>)}</ul>
      </section>
      <section className="border rounded bg-white p-4 space-y-3"><h2>Assign Student</h2>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <select style={input} aria-label="Student" value={assign.student_id} onChange={(e) => setAssign({ ...assign, student_id: Number(e.target.value) })}>
          <option value={0}>Select student</option>
          {students.map((s) => <option key={s.id} value={s.id}>{s.first_name} {s.last_name} ({s.class_name})</option>)}
        </select>
        <select style={input} aria-label="Route" value={assign.route_id} onChange={(e) => setAssign({ ...assign, route_id: Number(e.target.value) })}>
          <option value={0}>Select route</option>
          {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <input style={input} placeholder="Pickup stop" value={assign.pickup_stop} onChange={(e) => setAssign({ ...assign, pickup_stop: e.target.value })} />
        <button style={btn} onClick={() => post("/transport/assignments", assign, "Student assigned.")}>Assign</button>
      </div>
      <ul>{assignments.map((a) => <li key={a.id}>{a.student_name} · {a.route_name}{a.pickup_stop ? ` · ${a.pickup_stop}` : ""} · {formatCurrency(a.monthly_fee)}/month</li>)}</ul>
      </section>
      </div>
    </AppShell>
  );
}
