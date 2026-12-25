"use client";
import { useState } from "react";
import { post } from "@/lib/client/api";
import { lineTotal, qty, rupees, unitLabel } from "@/lib/shared/money";
import type { Unit } from "@/lib/shared/types";
import { Form } from "./ui";

export interface PublicItem { id: string; name: string; category: string; unit: Unit; price_paise: number }
export function Storefront({ slug, name, city, items }: { slug: string; name: string; city: string; items: PublicItem[] }) {
  const [id] = useState(() => (typeof crypto !== "undefined" ? crypto.randomUUID() : ""));
  const [cart, setCart] = useState<Record<string, number>>({}), [who, setWho] = useState({ name: "", phone: "", note: "" });
  const change = (i: PublicItem, by: number) => setCart((c) => ({ ...c, [i.id]: Math.max(0, (c[i.id] ?? 0) + by * (i.unit === "pc" ? 1000 : 500)) }));
  const chosen = items.filter((i) => cart[i.id]);
  const total = chosen.reduce((s, i) => s + lineTotal(cart[i.id], i.price_paise), 0);
  return (
    <main><header className="cover"><div className="wrap" style={{ paddingBlock: 24 }}><h1>{name}</h1><p>{city && `${city}. `}Order here and collect from the shop.</p></div></header>
      <div className="page till">
        <ul className="list">{items.map((i) => <li key={i.id} className="row between" style={{ padding: "8px 0" }}><span className="grow">{i.name}<br /><small>{rupees(i.price_paise)}/{unitLabel[i.unit]}</small></span>
          {cart[i.id] ? <span className="row"><button className="btn" aria-label={`Less ${i.name}`} onClick={() => change(i, -1)}>−</button><b className="num">{qty(cart[i.id], i.unit)}</b><button className="btn" aria-label={`More ${i.name}`} onClick={() => change(i, 1)}>+</button></span> : <button className="btn" aria-label={`Add ${i.name}`} onClick={() => change(i, i.unit === "pc" ? 1 : 2)}>Add</button>}</li>)}
          {!items.length && <li>Nothing is available right now. Please check later.</li>}</ul>
        <aside className="slip"><h2>Your order</h2>
          {chosen.length ? <ul className="lines">{chosen.map((i) => <li key={i.id} className="row between"><span>{i.name}, {qty(cart[i.id], i.unit)}</span><span className="num">{rupees(lineTotal(cart[i.id], i.price_paise))}</span></li>)}</ul> : <p className="soft">Add items to begin.</p>}
          <div className="row between"><span>Total</span><span className="big num">{rupees(total)}</span></div>
          <Form label="Send order" submit={async () => { if (!chosen.length) throw new Error("Add at least one item."); const { token } = await post<{ token: string }>("/api/public/order", { slug, id, ...who, items: chosen.map((i) => ({ productId: i.id, qtyMilli: cart[i.id] })) }); location.href = `/o/${token}`; }}>
            <label>Your name<input required maxLength={60} autoComplete="name" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} /></label>
            <label>Phone<input required type="tel" autoComplete="tel" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} /></label>
            <label>Note (optional)<input maxLength={200} value={who.note} onChange={(e) => setWho({ ...who, note: e.target.value })} /></label>
            <p className="soft">Pay at the shop. {name} will see your name and number.</p>
          </Form></aside>
      </div></main>
  );
}
