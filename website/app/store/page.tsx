"use client";
/** Phase 7D: School store products + POS sale (cash / Easypaisa record). */
import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getProducts, createProduct, getSales, createSale, getStoreSummary } from "@/lib/phase7d-api";
import { useLanguage } from "@/lib/i18n-context";

const inputCls = "block mt-1 border rounded px-3 py-2 min-h-[44px] w-full";
const rs = (v: any) => `Rs ${Number(v || 0).toLocaleString()}`;

export default function StorePage() {
  const { tl , tlf } = useLanguage();
  const { success, error } = useToast();
  const [products, setProducts] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [product, setProduct] = useState({ name: "", sku: "", category: "Stationery",
    price: 0, cost_price: 0, stock_quantity: 0 });
  const [cart, setCart] = useState<Record<number, number>>({});
  const [sale, setSale] = useState({ buyer_name: "", payment_method: "cash",
    payment_reference: "", amount_paid: "" });

  const load = useCallback(async () => {
    try {
      const [p, s, sum] = await Promise.all([getProducts(), getSales(), getStoreSummary()]);
      setProducts(p); setSales(s); setSummary(sum);
    } catch { error(tl("Could not load store")); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, msg: string) => {
    setBusy(true);
    try { await fn(); success(msg); load(); }
    catch (e: any) { error(e?.message || tl("Action failed")); }
    setBusy(false);
  };

  const cartItems = Object.entries(cart).filter(([, q]) => q > 0)
    .map(([id, quantity]) => ({ product_id: Number(id), quantity }));
  const cartTotal = cartItems.reduce((sum, i) => {
    const p = products.find((x) => x.id === i.product_id);
    return sum + (p ? p.price * i.quantity : 0);
  }, 0);

  return (
    <AppShell>
      <div className="p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold">{tl("School Store / POS")}</h1>
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[["Sales total", rs(summary.total_sales_amount)],
              ["Cash", rs(summary.by_payment_method?.cash?.total)],
              ["Easypaisa", rs(summary.by_payment_method?.easypaisa?.total)],
              ["Out of stock", summary.out_of_stock]].map(([k, v]) => (
              <div key={k as string} className="border rounded p-3 bg-white">
                <div className="text-sm text-gray-500">{k}</div>
                <div className="text-xl font-semibold">{v as any}</div>
              </div>))}
          </div>)}

        <div className="grid md:grid-cols-2 gap-4">
          <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
            e.preventDefault(); run(() => createProduct(product), tl("Product added")); }}>
            <h2 className="font-semibold">{tl("Add product")}</h2>
            <label className="text-sm">{tl("Name")}<input required className={inputCls} value={product.name}
              onChange={(e) => setProduct({ ...product, name: e.target.value })}
              placeholder={tl("Notebook / Uniform shirt")} /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm">{tl("SKU")}<input className={inputCls} value={product.sku}
                onChange={(e) => setProduct({ ...product, sku: e.target.value })} /></label>
              <label className="text-sm">{tl("Category")}<input className={inputCls} value={product.category}
                onChange={(e) => setProduct({ ...product, category: e.target.value })} /></label>
              <label className="text-sm">{tl("Price (Rs)")}<input type="number" min="0" className={inputCls}
                value={product.price} onChange={(e) => setProduct({ ...product, price: Number(e.target.value) })} /></label>
              <label className="text-sm">{tl("Cost (Rs)")}<input type="number" min="0" className={inputCls}
                value={product.cost_price} onChange={(e) => setProduct({ ...product, cost_price: Number(e.target.value) })} /></label>
              <label className="text-sm">{tl("Stock")}<input type="number" min="0" className={inputCls}
                value={product.stock_quantity}
                onChange={(e) => setProduct({ ...product, stock_quantity: Number(e.target.value) })} /></label>
            </div>
            <Button type="submit" disabled={busy}>{tl("Add Product")}</Button>
          </form>

          <form className="border rounded bg-white p-4 space-y-2" onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await createSale({ buyer_name: sale.buyer_name || undefined,
                payment_method: sale.payment_method,
                payment_reference: sale.payment_reference || undefined,
                amount_paid: sale.amount_paid ? Number(sale.amount_paid) : undefined,
                items: cartItems });
              setCart({});
            }, tl("Sale recorded")); }}>
            <h2 className="font-semibold">{tl("POS sale — total")}{' '}{rs(cartTotal)}</h2>
            <p className="text-sm text-gray-500">{tl("Set quantities in the product list below, then sell. Easypaisa/JazzCash are recorded with their transaction reference (no gateway charge).")}</p>
            <label className="text-sm">{tl("Buyer name")}<input className={inputCls} value={sale.buyer_name}
              onChange={(e) => setSale({ ...sale, buyer_name: e.target.value })} /></label>
            <label className="text-sm">{tl("Payment method")}<select className={inputCls} value={sale.payment_method}
              onChange={(e) => setSale({ ...sale, payment_method: e.target.value })}>
              <option value="cash">{tl("Cash")}</option><option value="easypaisa">{tl("Easypaisa")}</option>
              <option value="jazzcash">{tl("JazzCash")}</option><option value="bank">{tl("Bank")}</option></select></label>
            <label className="text-sm">{tl("Reference (Easypaisa txn id)")}<input className={inputCls}
              value={sale.payment_reference}
              onChange={(e) => setSale({ ...sale, payment_reference: e.target.value })} /></label>
            <label className="text-sm">{tl("Amount paid (Rs, blank = exact)")}<input type="number" min="0"
              className={inputCls} value={sale.amount_paid}
              onChange={(e) => setSale({ ...sale, amount_paid: e.target.value })} /></label>
            <Button type="submit" disabled={busy || !cartItems.length}>{tl("Complete Sale")}</Button>
          </form>
        </div>

        <div className="overflow-x-auto border rounded bg-white">
          <h2 className="font-semibold p-4 pb-0">{tl("Products")}</h2>
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b">
              <th className="p-3">{tl("Name")}</th><th className="p-3">{tl("Category")}</th>
              <th className="p-3">{tl("Price")}</th><th className="p-3">{tl("Stock")}</th><th className="p-3">{tl("Qty to sell")}</th>
            </tr></thead>
            <tbody>{products.map((p) => (
              <tr key={p.id} className="border-b">
                <td className="p-3">{p.name}</td><td className="p-3">{p.category}</td>
                <td className="p-3">{rs(p.price)}</td><td className="p-3">{p.stock_quantity}</td>
                <td className="p-3"><input type="number" min="0" max={p.stock_quantity}
                  className="border rounded px-2 py-1 w-20 min-h-[44px]"
                  value={cart[p.id] || 0}
                  onChange={(e) => setCart({ ...cart, [p.id]: Number(e.target.value) })} /></td>
              </tr>))}</tbody>
          </table>
          {!products.length && <p className="p-4 text-sm text-gray-500">{tl("No products yet.")}</p>}
        </div>

        <div className="border rounded bg-white p-4 space-y-2">
          <h2 className="font-semibold">{tl("Recent sales")}</h2>
          {sales.slice(0, 20).map((s) => (
            <div key={s.id} className="flex flex-wrap justify-between gap-2 border-b py-2 text-sm">
              <span>{s.sale_date} — {s.buyer_name || tl("Walk-in")} ({tl(String(s.payment_method ?? ""))}
                {s.payment_reference ? ` ${s.payment_reference}` : ""})<br />
                <span className="text-gray-500">{s.items.map((i: any) =>
                  `${i.product_name} ×${i.quantity}`).join(", ")}</span></span>
              <span>{rs(s.total_amount)}{s.change_given ? tlf(" · change {0}", rs(s.change_given)) : ""}</span>
            </div>))}
          {!sales.length && <p className="text-sm text-gray-500">{tl("No sales yet.")}</p>}
        </div>
      </div>
    </AppShell>
  );
}
