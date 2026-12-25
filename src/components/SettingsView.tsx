"use client";
import { useCallback, useEffect, useState } from "react";
import { LANGS, setLang, useLang, type Lang } from "@/lib/client/i18n";
import { act, logout, openShop, syncNow, type Me } from "@/lib/client/store";
import type { Snapshot } from "@/lib/shared/types";
import { Form, useRun, useToast } from "./ui";

interface Member { id: string; name: string; email: string; role: string }
export function SettingsView({ view, me }: { view: Snapshot; me: Me }) {
  const { lang } = useLang();
  const { run, busy } = useRun();
  return (
    <div className="split">
      <div className="stack">
        <h1>Settings</h1>
        <label>Language for billing<select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {me.shops.length > 1 && <label>Shop<select value={view.shop.id} onChange={(e) => void run(() => openShop(e.target.value))}>{me.shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
        <p className="soft">Logged in as {view.userName}, {view.role}.</p>
        <button className="btn" disabled={busy} onClick={() => void run(async () => { await logout(); location.href = "/"; })}>Log out</button>
      </div>
      {view.role === "owner" && <Owner key={view.shop.id} view={view} />}
    </div>
  );
}

function Owner({ view }: { view: Snapshot }) {
  const toast = useToast();
  const { run, busy } = useRun();
  const [f, setF] = useState({ name: view.shop.name, phone: view.shop.phone, city: view.shop.city, online_orders: view.shop.online_orders });
  const [team, setTeam] = useState<Member[]>([]), [code, setCode] = useState("");
  const load = useCallback(() => act<{ members: Member[] }>("team").then((r) => setTeam(r.members), () => {}), []);
  useEffect(() => { void load(); }, [load]);
  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="stack"><h2>Your shop</h2><Form label="Save shop" submit={async () => { await act("saveShop", f); await syncNow(); toast("Shop saved"); }}>
        <label>Shop name<input required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <div className="two"><label>Phone<input type="tel" maxLength={20} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label><label>City<input maxLength={60} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label></div>
        <label className="check"><input type="checkbox" checked={f.online_orders} onChange={(e) => setF({ ...f, online_orders: e.target.checked })} />Take online orders</label>
      </Form>{view.shop.online_orders && <p>Share this link: <a href={`/s/${view.shop.slug}`} target="_blank" rel="noreferrer">{location.host}/s/{view.shop.slug}</a></p>}</section>
      <section className="stack"><h2>People</h2>
        <ul className="list">{team.map((m) => <li key={m.id} className="row between" style={{ padding: "8px 0" }}><span>{m.name}<br /><small>{m.role === "owner" ? "Owner" : m.email}</small></span>{m.role === "staff" && <button className="btn" disabled={busy} onClick={() => void run(async () => { await act("removeMember", { userId: m.id }); await load(); })}>Remove</button>}</li>)}</ul>
        {code ? <p>Staff code: <b style={{ userSelect: "all" }}>{code}</b><br /><small>They create an account and enter this code. It works once, for 48 hours.</small></p> : <button className="btn" disabled={busy} onClick={() => void run(async () => setCode((await act<{ code: string }>("invite")).code))}>Add staff</button>}
        <p className="soft">Staff can make bills, take payments and handle orders. They can&apos;t see cost, profit or reports.</p>
      </section>
    </div>
  );
}
