"use client";
import { useEffect, useState } from "react";
import { messageOf } from "@/lib/client/api";
import { useLang } from "@/lib/client/i18n";
import { act, record } from "@/lib/client/store";
import { rupees, toPaise } from "@/lib/shared/money";
import type { Customer, Snapshot } from "@/lib/shared/types";
import { Dialog, Form, useToast } from "./ui";

interface Entry { id: string; delta_paise: number; kind: string; note: string; at: string }
export const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const kindName: Record<string, string> = { sale: "Bill on credit", payment: "Money received", void: "Bill cancelled" };

export function KhataView({ view, waiting }: { view: Snapshot; waiting: number }) {
  const { t } = useLang();
  const [open, setOpen] = useState<string | null>(null), [adding, setAdding] = useState(false), [find, setFind] = useState("");
  const owed = view.customers.reduce((s, c) => s + Math.max(0, c.balance_paise), 0);
  const list = view.customers.filter((c) => c.name.toLowerCase().includes(find.toLowerCase())).sort((a, b) => b.balance_paise - a.balance_paise);
  const chosen = view.customers.find((c) => c.id === open);
  return (
    <div className="split">
      <div className="stack">
        <div className="row between"><div><h1>{rupees(owed)}</h1><p className="soft">Customers owe you this much</p></div><button className="btn main" onClick={() => setAdding(true)}>Add customer</button></div>
        <input type="search" aria-label="Search customers" placeholder="Search customers" value={find} onChange={(e) => setFind(e.target.value)} />
        <ul className="list">{list.map((c) => <li key={c.id}><button className="open" aria-current={open === c.id || undefined} onClick={() => setOpen(c.id)}><b>{c.name}</b><span className="num">{c.balance_paise > 0 ? <>{rupees(c.balance_paise)} <small>{t("owes")}</small></> : c.balance_paise < 0 ? <>{rupees(-c.balance_paise)} <small>paid ahead</small></> : <small>All clear</small>}</span></button></li>)}</ul>
        {!list.length && <p className="soft">{view.customers.length ? "No customer matches that." : "Add a customer to start giving credit."}</p>}
      </div>
      {chosen ? <Account key={`${chosen.id}:${waiting}:${chosen.balance_paise}`} c={chosen} view={view} /> : <p className="soft">Choose a customer to see their account.</p>}
      {adding && <AddCustomer onDone={(id) => { setAdding(false); if (id) setOpen(id); }} />}
    </div>
  );
}

function AddCustomer({ onDone }: { onDone: (id?: string) => void }) {
  const [name, setName] = useState(""), [phone, setPhone] = useState("");
  return <Dialog title="Add customer" onClose={() => onDone()}><Form label="Add customer" submit={async () => { const id = crypto.randomUUID(); await record({ type: "customer", id, at: new Date().toISOString(), name: name.trim(), phone: phone.trim() }); onDone(id); }}>
    <label>Name<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
    <label>Phone (optional)<input type="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
  </Form></Dialog>;
}

function Account({ c, view }: { c: Customer; view: Snapshot }) {
  const { t } = useLang();
  const toast = useToast();
  const [entries, setEntries] = useState<Entry[] | null>(null), [error, setError] = useState(""), [money, setMoney] = useState("");
  useEffect(() => {
    let on = true;
    act<{ entries: Entry[] }>("customer", { id: c.id }).then((r) => on && setEntries(r.entries), (e) => on && setError(messageOf(e)));
    return () => { on = false; };
  }, [c.id]);
  const link = c.token ? `${location.origin}/k/${c.token}` : null;
  const digits = c.phone.replace(/\D/g, "");
  const wa = link && `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(`${view.shop.name}: your khata balance is ${rupees(c.balance_paise)}. See your account: ${link}`)}`;
  return (
    <section className="stack" aria-label={c.name}>
      <div className="row between"><div><h2>{c.name}</h2>{c.phone && <p className="soft">{c.phone}</p>}</div><span className="big num" data-testid="balance">{rupees(c.balance_paise)}</span></div>
      <Form label={t("gotMoney")} className="row" submit={async () => {
        const amountPaise = toPaise(money);
        if (!amountPaise) throw new Error("Enter the amount you received.");
        await record({ type: "payment", id: crypto.randomUUID(), at: new Date().toISOString(), customerId: c.id, amountPaise, note: "" });
        toast(`${rupees(amountPaise)} received from ${c.name}`);
      }}><input className="grow" style={{ width: 120 }} inputMode="decimal" aria-label="Amount received in rupees" placeholder="₹ amount" value={money} onChange={(e) => setMoney(e.target.value)} /></Form>
      {wa && <div className="row"><a className="btn" href={wa} target="_blank" rel="noreferrer">Send balance on WhatsApp</a><a href={link!} target="_blank" rel="noreferrer">See their page</a></div>}
      {error && <p className="soft">{error}</p>}
      {entries && (entries.length ? <ul className="list">{entries.map((e) => <li key={e.id} className="row between" style={{ padding: "10px 0" }}><span>{kindName[e.kind]}<br /><small>{when(e.at)}</small></span><b className="num">{e.delta_paise > 0 ? "+" : ""}{rupees(e.delta_paise)}</b></li>)}</ul> : <p className="soft">No entries yet.</p>)}
    </section>
  );
}
