"use client";
import { useMemo, useRef, useState } from "react";
import { useLang } from "@/lib/client/i18n";
import { record } from "@/lib/client/store";
import { clean, sound } from "@/lib/shared/match";
import { lineTotal, qty, rupees, toMilli, unitLabel } from "@/lib/shared/money";
import type { PayMode, Product, Snapshot } from "@/lib/shared/types";
import { useRun, useToast } from "./ui";
import { VoiceBar } from "./VoiceBar";

export interface Cart { lines: { id: string; text: string }[]; customerId: string; mode: PayMode; voice: boolean }
export const emptyCart: Cart = { lines: [], customerId: "", mode: "cash", voice: false };
const amount = (milli: number) => String(+(milli / 1000).toFixed(3));

export function BillView({ view, online, cart, setCart }: { view: Snapshot; online: boolean; cart: Cart; setCart: (c: Cart) => void }) {
  const { t } = useLang();
  const toast = useToast();
  const { run, busy } = useRun();
  const [find, setFind] = useState(""), [group, setGroup] = useState("");
  const slip = useRef<HTMLElement>(null);

  const byId = useMemo(() => new Map(view.products.map((p) => [p.id, p])), [view.products]);
  const groups = [...new Set(view.products.map((p) => p.category).filter(Boolean))];
  const shown = useMemo(() => {
    const q = clean(find.trim()), qs = sound(find.trim());
    return view.products.filter((p) => (!group || p.category === group) && (!q || clean(`${p.name},${p.aliases}`).includes(q) || sound(`${p.name},${p.aliases}`).includes(qs)));
  }, [view.products, find, group]);

  const lines = cart.lines.flatMap((l) => { const p = byId.get(l.id); return p ? [{ ...l, p, milli: toMilli(l.text) ?? 0 }] : []; });
  const total = lines.reduce((s, l) => s + lineTotal(l.milli, l.p.price_paise), 0);
  const bad = lines.some((l) => l.milli <= 0 || (l.p.unit === "pc" && l.milli % 1000 !== 0));

  const plus = (lines: Cart["lines"], id: string, milli: number) => {
    const old = lines.find((l) => l.id === id);
    return old ? lines.map((l) => (l.id === id ? { id, text: amount((toMilli(l.text) ?? 0) + milli) } : l)) : [...lines, { id, text: amount(milli) }];
  };
  const tap = (p: Product) => setCart({ ...cart, lines: plus(cart.lines, p.id, 1000) });

  const save = () => run(async () => {
    const items = lines.map((l) => ({ productId: l.id, qtyMilli: l.milli, pricePaise: l.p.price_paise }));
    await record({ type: "sale", id: crypto.randomUUID(), at: new Date().toISOString(), customerId: cart.customerId || null, mode: cart.mode, source: cart.voice ? "voice" : "manual", items });
    const who = view.customers.find((c) => c.id === cart.customerId);
    const text = [view.shop.name, ...lines.map((l) => `${l.p.name}, ${qty(l.milli, l.p.unit)}: ${rupees(lineTotal(l.milli, l.p.price_paise))}`), `Total: ${rupees(total)}`,
      ...(cart.mode === "credit" && who ? [`Added to khata. Balance: ${rupees(who.balance_paise + total)}`] : [])].join("\n");
    const phone = who?.phone.replace(/\D/g, "") ?? "";
    const to = phone.length === 10 ? `91${phone}` : phone;
    toast(<><span>{t("saved")}, {rupees(total)}</span><a href={`https://wa.me/${to}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">{t("share")}</a></>);
    setCart(emptyCart);
  });

  return (
    <div className="till">
      <div className="stack">
        <VoiceBar view={view} online={online} onUse={(b) => setCart({ lines: b.items.reduce((ls, i) => plus(ls, i.productId, i.qtyMilli), cart.lines), customerId: b.customerId ?? cart.customerId, mode: b.mode ?? cart.mode, voice: true })} />
        <input id="find" type="search" aria-label={t("search")} placeholder={t("search")} value={find} onChange={(e) => setFind(e.target.value)} />
        {groups.length > 1 && <div className="chips">{["", ...groups].map((g) => <button key={g} aria-pressed={group === g} onClick={() => setGroup(g)}>{g || "All"}</button>)}</div>}
        <div className="grid">{shown.map((p) => (
          <button key={p.id} className={`item ${cart.lines.some((l) => l.id === p.id) ? "on" : ""}`} onClick={() => tap(p)}>
            <b>{p.name}</b><span><span className="num">{rupees(p.price_paise)}/{unitLabel[p.unit]}</span><span className={p.stock_milli <= p.low_milli ? "tag warn" : "soft"}>{qty(p.stock_milli, p.unit)} {t("left")}</span></span>
          </button>))}</div>
        {!shown.length && <p className="soft">{view.products.length ? "No item matches that." : "Add your first item in the Stock tab, then come back to make a bill."}</p>}
        {lines.length > 0 && <button className="btn main gobar" onClick={() => slip.current?.scrollIntoView({ behavior: "smooth" })}><span>{lines.length} items</span><span className="num">{rupees(total)}</span></button>}
      </div>

      <aside className="slip" ref={slip} aria-label={t("bill")}>
        <div className="row between"><h2>{t("bill")}</h2>{lines.length > 0 && <button className="btn plain" onClick={() => setCart(emptyCart)}>{t("clear")}</button>}</div>
        {!lines.length ? <p className="soft">{t("emptyBill")}</p> : (
          <ul className="lines">{lines.map((l) => (
            <li key={l.id}>
              <div className="cartline">
                <div>{l.p.name}</div>
                <div className="qty"><input inputMode="decimal" aria-label={`${l.p.name} quantity`} value={l.text} onChange={(e) => setCart({ ...cart, lines: cart.lines.map((x) => (x.id === l.id ? { ...x, text: e.target.value } : x)) })} /><small>{l.p.unit === "l" ? "L" : l.p.unit}</small></div>
                <span className="num">{rupees(lineTotal(l.milli, l.p.price_paise))}</span>
                <button className="x" aria-label={`Remove ${l.p.name}`} onClick={() => setCart({ ...cart, lines: cart.lines.filter((x) => x.id !== l.id) })}>×</button>
              </div>
              {l.milli > Math.max(0, l.p.stock_milli) && <small>Only {qty(Math.max(0, l.p.stock_milli), l.p.unit)} in your records. You can still sell it.</small>}
            </li>))}</ul>
        )}
        <div className="row between"><span>{t("total")}</span><span className="big num" data-testid="total">{rupees(total)}</span></div>
        <div className="modes">{(["cash", "upi", "credit"] as const).map((m) => <button key={m} className="btn" aria-pressed={cart.mode === m} onClick={() => setCart({ ...cart, mode: m })}>{t(m)}</button>)}</div>
        <label>{t("customer")}<select value={cart.customerId} onChange={(e) => setCart({ ...cart, customerId: e.target.value })}><option value="">{t("noCustomer")}</option>{view.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {cart.mode === "credit" && !cart.customerId && lines.length > 0 && <p className="soft">Choose a customer to give credit. Add new ones in the Khata tab.</p>}
        <button className="btn main" style={{ minHeight: 52 }} disabled={busy || !lines.length || bad || (cart.mode === "credit" && !cart.customerId)} onClick={() => void save()}>{t("save")}</button>
      </aside>
    </div>
  );
}
