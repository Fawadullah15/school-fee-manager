"use client";
/** Transport — premium design (Phase 2): stat cards, white rounded
 * cards, pill actions, pastel badges, searchable student picker.
 * Same API and payloads as before. */
import React, { useCallback, useEffect, useState } from "react";
import { Bus, MapPin, Plus, UserCheck } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { StudentPicker, PickedStudent } from "@/components/ui/StudentPicker";
import { fetchFromApi } from "@/lib/api";
import { formatCurrency } from "@/lib/formatters";
import { useLanguage } from "@/lib/i18n-context";

type Vehicle = { id: number; registration_number: string; vehicle_type: string; capacity: number; driver_name?: string };
type Route = { id: number; name: string; start_point?: string; end_point?: string; monthly_fee: number; assigned_students: number };
type Assignment = { id: number; student_name: string; route_name: string; pickup_stop?: string; monthly_fee: number; is_active: boolean };

export default function TransportPage() {
  const { t, language , tl} = useLanguage();
  const ur = language === "ur";
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [msg, setMsg] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [vehicle, setVehicle] = useState({ registration_number: "", vehicle_type: "Van", capacity: 15, driver_name: "" });
  const [route, setRoute] = useState({ name: "", start_point: "", end_point: "", monthly_fee: 2000 });
  const [picked, setPicked] = useState<PickedStudent | null>(null);
  const [assign, setAssign] = useState({ student_id: 0, route_id: 0, pickup_stop: "" });

  const load = useCallback(async () => {
    try {
      setVehicles(await fetchFromApi<Vehicle[]>("/transport/vehicles"));
      setRoutes(await fetchFromApi<Route[]>("/transport/routes"));
      setAssignments(await fetchFromApi<Assignment[]>("/transport/assignments"));
      setLoadError(false);
    } catch { setLoadError(true); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const post = async (url: string, body: unknown, ok: string) => {
    try { await fetchFromApi(url, { method: "POST", body: body ? JSON.stringify(body) : undefined }); setMsg(ok); load(); }
    catch (e) { setMsg(e instanceof Error ? e.message : tl("Something went wrong.")); }
  };

  return (
    <AppShell>
      <div className="page-stack">
        <div>
          <h1>{t("transport")}</h1>
          <p>{ur
            ? "روٹس، گاڑیاں اور طلبہ کی تقرری۔ مقرر شدہ طلبہ سے فیس کی تیاری کے دوران ماہانہ ٹرانسپورٹ فیس خودکار طور پر وصول کی جاتی ہے۔"
            : tl("Routes, vehicles and student assignments. Assigned students are charged the monthly transport fee automatically during fee generation.")}</p>
        </div>

        <div className="stat-grid">
          <MetricCard title={t("vehiclesWord")} value={String(vehicles.length)}
            icon={<Bus size={20} />} iconBg="var(--pastel-blue-bg)" iconColor="var(--pastel-blue-text)"
            isLoading={loading} />
          <MetricCard title={t("routesWord")} value={String(routes.length)}
            icon={<MapPin size={20} />} iconBg="var(--pastel-amber-bg)" iconColor="var(--pastel-amber-text)"
            isLoading={loading} />
          <MetricCard title={t("assignedStudentsWord")} value={String(assignments.length)}
            icon={<UserCheck size={20} />} iconBg="var(--pastel-green-bg)" iconColor="var(--pastel-green-text)"
            isLoading={loading} />
        </div>

        {msg && <p role="status" className="badge badge-info" style={{ alignSelf: "flex-start", padding: "0.6rem 1rem" }}>{msg}</p>}
        {loadError && (
          <Card><CardBody>
            <p role="alert" style={{ color: "var(--color-error)" }}>{t("couldNotLoad")}</p>
            <Button variant="secondary" onClick={load} style={{ marginTop: 10 }}>{t("retry")}</Button>
          </CardBody></Card>
        )}

        <Card>
          <CardHeader title={t("addVehicle")} />
          <CardBody>
            <div className="form-grid">
              <label>
                <span className="field-label">{ur ? "رجسٹریشن نمبر" : tl("Registration number")}</span>
                <input className="form-input" value={vehicle.registration_number}
                  onChange={(e) => setVehicle({ ...vehicle, registration_number: e.target.value })} />
              </label>
              <label>
                <span className="field-label">{ur ? "ڈرائیور کا نام" : tl("Driver name")}</span>
                <input className="form-input" value={vehicle.driver_name}
                  onChange={(e) => setVehicle({ ...vehicle, driver_name: e.target.value })} />
              </label>
              <label>
                <span className="field-label">{ur ? "گنجائش (نشستیں)" : tl("Capacity (seats)")}</span>
                <input className="form-input" type="number" min={1} value={vehicle.capacity}
                  onChange={(e) => setVehicle({ ...vehicle, capacity: Number(e.target.value) })} />
              </label>
              <Button variant="primary" icon={<Plus size={16} />}
                onClick={() => post("/transport/vehicles", vehicle, "Vehicle added.")}>
                {t("addVehicle")}
              </Button>
            </div>
            {vehicles.length ? (
              <div className="table-wrap" style={{ marginTop: "1.25rem" }}>
                <table className="data-table">
                  <thead><tr>
                    <th>{ur ? "رجسٹریشن" : tl("Registration")}</th><th>{ur ? "قسم" : tl("Type")}</th>
                    <th>{ur ? "نشستیں" : tl("Seats")}</th><th>{ur ? "ڈرائیور" : tl("Driver")}</th>
                  </tr></thead>
                  <tbody>
                    {vehicles.map((v) => (
                      <tr key={v.id}>
                        <td><strong>{v.registration_number}</strong></td>
                        <td><span className="badge badge-info">{v.vehicle_type}</span></td>
                        <td>{v.capacity}</td>
                        <td>{v.driver_name || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !loading && !loadError && <p style={{ marginTop: "1rem" }}>{t("noRecordsYet")}</p>}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t("addRoute")} />
          <CardBody>
            <div className="form-grid">
              <label>
                <span className="field-label">{ur ? "روٹ کا نام" : tl("Route name")}</span>
                <input className="form-input" value={route.name}
                  onChange={(e) => setRoute({ ...route, name: e.target.value })} />
              </label>
              <label>
                <span className="field-label">{ur ? "کہاں سے" : tl("From")}</span>
                <input className="form-input" value={route.start_point}
                  onChange={(e) => setRoute({ ...route, start_point: e.target.value })} />
              </label>
              <label>
                <span className="field-label">{ur ? "کہاں تک" : tl("To")}</span>
                <input className="form-input" value={route.end_point}
                  onChange={(e) => setRoute({ ...route, end_point: e.target.value })} />
              </label>
              <label>
                <span className="field-label">{t("monthlyFee")}</span>
                <input className="form-input" type="number" min={0} value={route.monthly_fee}
                  onChange={(e) => setRoute({ ...route, monthly_fee: Number(e.target.value) })} />
              </label>
              <Button variant="primary" icon={<Plus size={16} />}
                onClick={() => post("/transport/routes", route, "Route added.")}>
                {t("addRoute")}
              </Button>
            </div>
            {routes.length ? (
              <div className="table-wrap" style={{ marginTop: "1.25rem" }}>
                <table className="data-table">
                  <thead><tr>
                    <th>{ur ? "روٹ" : tl("Route")}</th><th>{ur ? "سفر" : tl("Journey")}</th>
                    <th>{t("monthlyFee")}</th><th>{t("students")}</th>
                  </tr></thead>
                  <tbody>
                    {routes.map((r) => (
                      <tr key={r.id}>
                        <td><strong>{r.name}</strong></td>
                        <td>{r.start_point || "—"} → {r.end_point || "—"}</td>
                        <td>{formatCurrency(r.monthly_fee)}/{ur ? "مہینہ" : tl("month")}</td>
                        <td><Badge variant="info">{r.assigned_students}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !loading && !loadError && <p style={{ marginTop: "1rem" }}>{t("noRecordsYet")}</p>}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t("assignStudent")} />
          <CardBody>
            <div className="form-grid">
              <div>
                <span className="field-label">{t("student")}</span>
                <StudentPicker value={picked}
                  onPick={(s) => { setPicked(s); setAssign({ ...assign, student_id: s?.id || 0 }); }} />
              </div>
              <label>
                <span className="field-label">{ur ? "روٹ" : tl("Route")}</span>
                <select className="form-select" value={assign.route_id}
                  onChange={(e) => setAssign({ ...assign, route_id: Number(e.target.value) })}>
                  <option value={0}>{ur ? "روٹ منتخب کریں" : tl("Select route")}</option>
                  {routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </label>
              <label>
                <span className="field-label">{ur ? "پک اپ اسٹاپ" : tl("Pickup stop")}</span>
                <input className="form-input" value={assign.pickup_stop}
                  onChange={(e) => setAssign({ ...assign, pickup_stop: e.target.value })} />
              </label>
              <Button variant="primary" icon={<UserCheck size={16} />}
                onClick={() => post("/transport/assignments", assign, "Student assigned.")}>
                {t("assignStudent")}
              </Button>
            </div>
            {assignments.length ? (
              <div className="table-wrap" style={{ marginTop: "1.25rem" }}>
                <table className="data-table">
                  <thead><tr>
                    <th>{t("student")}</th><th>{ur ? "روٹ" : tl("Route")}</th>
                    <th>{ur ? "پک اپ اسٹاپ" : tl("Pickup stop")}</th><th>{t("monthlyFee")}</th>
                  </tr></thead>
                  <tbody>
                    {assignments.map((a) => (
                      <tr key={a.id}>
                        <td><strong>{a.student_name}</strong></td>
                        <td><span className="badge badge-neutral">{a.route_name}</span></td>
                        <td>{a.pickup_stop || "—"}</td>
                        <td>{formatCurrency(a.monthly_fee)}/{ur ? "مہینہ" : tl("month")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : !loading && !loadError && <p style={{ marginTop: "1rem" }}>{t("noRecordsYet")}</p>}
          </CardBody>
        </Card>
      </div>
    </AppShell>
  );
}
