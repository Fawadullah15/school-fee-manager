"use client";
/** Phase 6C: Inventory — items, categories, suppliers, stock movements, sales. */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import { ListSkeleton, PageSkeleton } from "@/components/ui/LoadingState";
import {
  getItems, createItem, getInvCategories, createInvCategory, getSuppliers,
  createSupplier, recordMovement, getMovements, getSales, getInventorySummary,
} from "@/lib/phase6c-api";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";

export default function InventoryPage() {
  const { success, error } = useToast();
  const [items, setItems] = useState<any[]>([]);
  const [cats, setCats] = useState<any[]>([]);
  const [sups, setSups] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [sales, setSales] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [itemForm, setItemForm] = useState({ name: "", sku: "", category_id: "", supplier_id: "",
    unit: "pcs", unit_price: 0, sale_price: 0, opening_stock: 0, reorder_level: 5 });
  const [movForm, setMovForm] = useState({ item_id: "", movement_type: "receive", quantity: 1, reference: "" });
  const [catName, setCatName] = useState("");
  const [supName, setSupName] = useState("");

  const load = useCallback(async () => {
    try {
      const [i, c, s, m, sa, su] = await Promise.all([
        getItems(), getInvCategories(), getSuppliers(),
        getMovements(), getSales(), getInventorySummary(),
      ]);
      setItems(i); setCats(c); setSups(s); setMovements(m); setSales(sa); setSummary(su);
    } catch { error("Could not load inventory"); }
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
  const num = (v: string) => Number(v) || 0;

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">Inventory</h1>
        {loading && !summary && <PageSkeleton cards={4} rows={4} label="Loading inventory" />}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[["Items", summary.total_items], ["Stock units", summary.total_stock_units],
              ["Stock value", summary.stock_value], ["Low stock", summary.low_stock_count],
              ["Sales total", summary.sales_total_amount], ["Sales", summary.sales_count]]
              .map(([k, v]) => (
                <div key={k as string} className="border rounded p-3 bg-white">
                  <div className="text-sm text-gray-500">{k}</div>
                  <div className="text-xl font-semibold">{v as any}</div>
                </div>))}
          </div>
        )}

        <form className="border rounded p-4 space-y-3 bg-white" onSubmit={(e) => {
          e.preventDefault();
          run(() => createItem({ ...itemForm, sku: itemForm.sku || null,
            category_id: itemForm.category_id ? Number(itemForm.category_id) : null,
            supplier_id: itemForm.supplier_id ? Number(itemForm.supplier_id) : null }), "Item added");
        }}>
          <h2 className="text-lg font-semibold">Add Item</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-sm">Name<input required className={inputCls} value={itemForm.name}
              onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} /></label>
            <label className="text-sm">SKU<input className={inputCls} value={itemForm.sku}
              onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })} /></label>
            <label className="text-sm">Category<select className={inputCls} value={itemForm.category_id}
              onChange={(e) => setItemForm({ ...itemForm, category_id: e.target.value })}>
              <option value="">None</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="text-sm">Supplier<select className={inputCls} value={itemForm.supplier_id}
              onChange={(e) => setItemForm({ ...itemForm, supplier_id: e.target.value })}>
              <option value="">None</option>
              {sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className="text-sm">Unit<input className={inputCls} value={itemForm.unit}
              onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} /></label>
            <label className="text-sm">Cost price<input type="number" min={0} className={inputCls}
              value={itemForm.unit_price}
              onChange={(e) => setItemForm({ ...itemForm, unit_price: num(e.target.value) })} /></label>
            <label className="text-sm">Sale price<input type="number" min={0} className={inputCls}
              value={itemForm.sale_price}
              onChange={(e) => setItemForm({ ...itemForm, sale_price: num(e.target.value) })} /></label>
            <label className="text-sm">Opening stock<input type="number" min={0} className={inputCls}
              value={itemForm.opening_stock}
              onChange={(e) => setItemForm({ ...itemForm, opening_stock: num(e.target.value) })} /></label>
            <label className="text-sm">Reorder level<input type="number" min={0} className={inputCls}
              value={itemForm.reorder_level}
              onChange={(e) => setItemForm({ ...itemForm, reorder_level: num(e.target.value) })} /></label>
          </div>
          <Button type="submit" disabled={busy}>Add Item</Button>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form className="border rounded p-4 space-y-3 bg-white" onSubmit={(e) => {
            e.preventDefault(); run(() => createInvCategory({ name: catName }), "Category added");
          }}>
            <h2 className="text-lg font-semibold">Add Category</h2>
            <label className="text-sm">Name<input required className={inputCls} value={catName}
              onChange={(e) => setCatName(e.target.value)} /></label>
            <Button type="submit" disabled={busy}>Add</Button>
          </form>
          <form className="border rounded p-4 space-y-3 bg-white" onSubmit={(e) => {
            e.preventDefault(); run(() => createSupplier({ name: supName }), "Supplier added");
          }}>
            <h2 className="text-lg font-semibold">Add Supplier</h2>
            <label className="text-sm">Name<input required className={inputCls} value={supName}
              onChange={(e) => setSupName(e.target.value)} /></label>
            <Button type="submit" disabled={busy}>Add</Button>
          </form>
          <form className="border rounded p-4 space-y-3 bg-white" onSubmit={(e) => {
            e.preventDefault();
            run(() => recordMovement(Number(movForm.item_id), {
              movement_type: movForm.movement_type, quantity: movForm.quantity,
              reference: movForm.reference || null }), "Movement recorded");
          }}>
            <h2 className="text-lg font-semibold">Stock Movement</h2>
            <label className="text-sm">Item<select required className={inputCls} value={movForm.item_id}
              onChange={(e) => setMovForm({ ...movForm, item_id: e.target.value })}>
              <option value="">Select item</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name} (stock {i.stock_quantity})</option>)}
            </select></label>
            <label className="text-sm">Type<select className={inputCls} value={movForm.movement_type}
              onChange={(e) => setMovForm({ ...movForm, movement_type: e.target.value })}>
              <option value="receive">Receive</option><option value="issue">Issue</option>
              <option value="sell">Sell</option></select></label>
            <label className="text-sm">Quantity<input type="number" min={1} className={inputCls}
              value={movForm.quantity}
              onChange={(e) => setMovForm({ ...movForm, quantity: num(e.target.value) })} /></label>
            <label className="text-sm">Reference<input className={inputCls} value={movForm.reference}
              onChange={(e) => setMovForm({ ...movForm, reference: e.target.value })}
              placeholder="Invoice / issued to / buyer" /></label>
            <Button type="submit" disabled={busy}>Record</Button>
          </form>
        </div>

        <div className="flex justify-between items-center">
          <h2 className="text-lg font-semibold">Items</h2>
          <Button variant="outline" onClick={load}>Refresh</Button>
        </div>
        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left">
              <th className="p-3">Name</th><th className="p-3">Category</th>
              <th className="p-3">Supplier</th><th className="p-3">Stock</th>
              <th className="p-3">Cost</th><th className="p-3">Sale</th>
              <th className="p-3">Value</th></tr></thead>
            <tbody>{items.map((i) => (
              <tr key={i.id} className={`border-b ${i.is_low_stock ? "bg-amber-50" : ""}`}>
                <td className="p-3">{i.name}{i.is_low_stock && " (low stock)"}</td>
                <td className="p-3">{i.category_name || "-"}</td>
                <td className="p-3">{i.supplier_name || "-"}</td>
                <td className="p-3">{i.stock_quantity} {i.unit}</td>
                <td className="p-3">{i.unit_price}</td><td className="p-3">{i.sale_price}</td>
                <td className="p-3">{i.stock_value}</td></tr>))}
              {!loading && items.length === 0 && <tr><td className="p-3" colSpan={7}><EmptyState title="No items yet" description="Add your first item using the Add Item form above." /></td></tr>}
            </tbody>
          </table>
        </div>

        <h2 className="text-lg font-semibold">Movement History
          {sales && <span className="text-sm font-normal"> — sales total {sales.total_amount} ({sales.count} sales)</span>}</h2>
        <div className="overflow-x-auto border rounded bg-white">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left">
              <th className="p-3">Date</th><th className="p-3">Item</th>
              <th className="p-3">Type</th><th className="p-3">Qty</th>
              <th className="p-3">Amount</th><th className="p-3">Stock after</th>
              <th className="p-3">Reference</th></tr></thead>
            <tbody>{movements.map((m) => (
              <tr key={m.id} className="border-b">
                <td className="p-3">{m.movement_date}</td><td className="p-3">{m.item_name}</td>
                <td className="p-3">{m.movement_type}</td><td className="p-3">{m.quantity}</td>
                <td className="p-3">{m.total_amount}</td><td className="p-3">{m.resulting_stock}</td>
                <td className="p-3">{m.reference || "-"}</td></tr>))}
              {!loading && movements.length === 0 && <tr><td className="p-3" colSpan={7}><EmptyState title="No movements yet" description="Record a stock movement above once you have items." /></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
