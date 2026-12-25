"use client";
import { useState } from "react";
import { act, syncNow } from "@/lib/client/store";
import { qty, rupees } from "@/lib/shared/money";
import type { PayMode, Snapshot, Unit } from "@/lib/shared/types";
import { when } from "./KhataView";
import { Dialog, Form, useRun } from "./ui";

export interface Order { id: string; customer_name: string; phone: string; note: string; status: "new" | "accepted" | "ready" | "done" | "cancelled"; total_paise: number; created_at: string; items: { name: string; unit: Unit; qty_milli: number }[] }
const label = { new: "New", accepted: "Packing", ready: "Ready to collect", done: "Finished", cancelled: "Cancelled" };

export function OrdersView({ view, orders, reload }: { view: Snapshot; orders: Order[] | null; reload: () => Promise<void> }) {
  const { run, busy } = useRun();
  const [pay, setPay] = useState<Order | null>(null);
  const move = (id: string, to: string) => run(async () => { try { await act("moveOrder", { id, to }); } finally { await reload(); } });
  if (!orders) return <p className="soft">Loading orders. This needs internet.</p>;
  const open = orders.filter((o) => ["new", "accepted", "ready"].includes(o.status)), past = orders.filter((o) => !open.includes(o));
  return (
    <div className="stack">
      <h1>{open.length ? `${open.length} order${open.length > 1 ? "s" : ""} to handle` : "No orders to handle"}</h1>
      {!view.shop.online_orders && <p className="soft">Online orders are off. The owner can turn them on in Settings.</p>}
      {view.shop.online_orders && <p>Your shop link: <a href={`/s/${view.shop.slug}`} target="_blank" rel="noreferrer">{location.host}/s/{view.shop.slug}</a></p>}
      <ul className="list">{open.map((o) => <li key={o.id} className="stack" style={{ padding: "16px 0", gap: 8 }}>
        <div className="row between"><h2>{o.customer_name} <span className={`tag ${o.status === "new" ? "warn" : "good"}`}>{label[o.status]}</span></h2><b className="num">{rupees(o.total_paise)}</b></div>
        <p>{o.items.map((i) => `${i.name}, ${qty(i.qty_milli, i.unit)}`).join(" · ")}</p>
        {o.note && <p>“{o.note}”</p>}
        <small>{when(o.created_at)}{o.phone && <> · <a href={`tel:${o.phone}`}>{o.phone}</a></>}</small>
        <div className="row">
          {o.status === "new" && <button className="btn main" disabled={busy} onClick={() => void move(o.id, "accepted")}>Accept</button>}
          {o.status === "accepted" && <button className="btn main" disabled={busy} onClick={() => void move(o.id, "ready")}>Mark ready</button>}
          {o.status === "ready" && <button className="btn main" disabled={busy} onClick={() => setPay(o)}>Handed over</button>}
          <button className="btn plain" disabled={busy} onClick={() => void move(o.id, "cancelled")}>{o.status === "new" ? "Refuse" : "Cancel order"}</button>
        </div></li>)}</ul>
      {past.length > 0 && <><h2>Earlier</h2><ul className="list">{past.map((o) => <li key={o.id} className="row between" style={{ padding: "10px 0" }}><span>{o.customer_name}<br /><small>{when(o.created_at)}</small></span><span>{label[o.status]}, <span className="num">{rupees(o.total_paise)}</span></span></li>)}</ul></>}
      {pay && <Finish o={pay} view={view} onClose={() => setPay(null)} done={async () => { await reload(); await syncNow(); }} />}
    </div>
  );
}

function Finish({ o, view, onClose, done }: { o: Order; view: Snapshot; onClose: () => void; done: () => Promise<void> }) {
  const [mode, setMode] = useState<PayMode>("upi"), [customerId, setCustomer] = useState("");
  return <Dialog title={`${o.customer_name} paid ${rupees(o.total_paise)}?`} onClose={onClose}><Form label="Finish order" submit={async () => {
    if (mode === "credit" && !customerId) throw new Error("Choose whose khata this goes to.");
    await act("finishOrder", { id: o.id, mode, customerId: customerId || null }); await done(); onClose();
  }}>
    <div className="modes">{(["cash", "upi", "credit"] as const).map((m) => <button type="button" key={m} className="btn" aria-pressed={mode === m} onClick={() => setMode(m)}>{{ cash: "Cash", upi: "UPI", credit: "Credit" }[m]}</button>)}</div>
    {mode === "credit" && <label>Customer<select value={customerId} onChange={(e) => setCustomer(e.target.value)}><option value="">Choose</option>{view.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    <p className="soft">This makes a bill and takes the items out of stock.</p>
  </Form></Dialog>;
}
