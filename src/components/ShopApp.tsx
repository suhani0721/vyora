"use client";
import { useCallback, useEffect, useState } from "react";
import { post } from "@/lib/client/api";
import { useLang, type Word } from "@/lib/client/i18n";
import { act, boot, dropProblem, retryProblem, syncNow, useStore } from "@/lib/client/store";
import { BillView, emptyCart, type Cart } from "./BillView";
import { KhataView } from "./KhataView";
import { OrdersView, type Order } from "./OrdersView";
import { ReportView } from "./ReportView";
import { SettingsView } from "./SettingsView";
import { StockView } from "./StockView";
import { Dialog, Form, ToastHost } from "./ui";

type Tab = Extract<Word, "bill" | "khata" | "stock" | "orders" | "report" | "settings">;

export function ShopApp() {
  const s = useStore();
  useEffect(() => {
    void boot().catch(console.error);
    const again = () => { if (document.visibilityState === "visible") void syncNow().catch(console.error); };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    const timer = setInterval(again, 20_000);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      void navigator.serviceWorker.register("/sw.js").then(async () => {
        const reg = await navigator.serviceWorker.ready;
        const files = performance.getEntriesByType("resource").map((r) => r.name).filter((u) => u.includes("/_next/static/"));
        reg.active?.postMessage({ keep: ["/app", ...files] });
      });
    }
    return () => { window.removeEventListener("online", again); document.removeEventListener("visibilitychange", again); clearInterval(timer); };
  }, []);
  useEffect(() => { if (s.phase === "login") location.replace("/login"); }, [s.phase]);

  if (s.phase === "empty") return <FirstShop />;
  if (s.phase === "offline-empty") return <main className="narrow stack"><h1>No internet</h1><p>Open your shop once while connected. After that it works without internet.</p><button className="btn main" onClick={() => location.reload()}>Try again</button></main>;
  if (!s.view || !s.me) return <main className="narrow"><p className="soft">Opening your shop</p></main>;
  return <ToastHost><Frame key={s.view.shop.id} /></ToastHost>;
}

function Frame() {
  const s = useStore();
  const view = s.view!;
  const { lang, t } = useLang();
  const [tab, setTab] = useState<Tab>("bill"), [cart, setCart] = useState<Cart>(emptyCart), [orders, setOrders] = useState<Order[] | null>(null), [fix, setFix] = useState(false);
  const reload = useCallback(() => act<{ orders: Order[] }>("orders").then((r) => setOrders(r.orders), () => {}), []);
  useEffect(() => {
    // Fast while looking at orders, slow otherwise.
    const go = () => { if (document.visibilityState === "visible" && navigator.onLine) void reload(); };
    go();
    const timer = setInterval(go, tab === "orders" ? 4000 : 20_000);
    return () => clearInterval(timer);
  }, [reload, tab]);
  const fresh = orders?.filter((o) => o.status === "new").length ?? 0;
  const tabs: Tab[] = ["bill", "khata", "stock", "orders", ...(view.role === "owner" ? (["report"] as const) : []), "settings"];
  return (
    <div className="app" lang={lang}>
      <header className="top">
        <div className="row between"><h1>{view.shop.name}</h1><button className="sync" onClick={() => void syncNow().catch(console.error)} data-testid="sync">{s.waiting ? `${s.waiting} waiting to sync` : s.online ? "All saved" : "Offline"}</button></div>
        <nav className="tabs" aria-label="Main">{tabs.map((x) => <button key={x} aria-current={tab === x ? "page" : undefined} onClick={() => setTab(x)}>{t(x)}{x === "orders" && fresh > 0 && ` (${fresh})`}</button>)}</nav>
      </header>
      <div>
        {!s.online && <p className="bar" role="status">No internet. Keep billing: everything is saved on this phone and will sync later.</p>}
        {s.needsLogin && <p className="bar">You were logged out. Your entries are safe on this phone. <a href="/login">Log in to sync them</a></p>}
        {s.problems.length > 0 && <p className="bar">{s.problems.length} {s.problems.length > 1 ? "entries were" : "entry was"} not accepted. <button onClick={() => setFix(true)}>See what happened</button></p>}
      </div>
      <main className="page">
        {tab === "bill" && <BillView view={view} online={s.online} cart={cart} setCart={setCart} />}
        {tab === "khata" && <KhataView view={view} waiting={s.waiting} />}
        {tab === "stock" && <StockView view={view} />}
        {tab === "orders" && <OrdersView view={view} orders={orders} reload={reload} />}
        {tab === "report" && <ReportView demo={view.shop.is_demo} />}
        {tab === "settings" && <SettingsView view={view} me={s.me!} />}
      </main>
      {fix && s.problems.length > 0 && <Dialog title="Entries that need you" onClose={() => setFix(false)}><ul className="list">{s.problems.map((p) => <li key={p.seq} className="stack" style={{ padding: "12px 0", gap: 6 }}><b>{p.op.type === "sale" ? `Bill with ${p.op.items.length} items` : p.op.type === "payment" ? "Payment" : `New customer: ${p.op.name}`}</b><span>{p.problem}</span><div className="row"><button className="btn" onClick={() => void retryProblem(p).catch(console.error)}>Try again</button><button className="btn plain" onClick={() => void dropProblem(p.seq!)}>Delete this entry</button></div></li>)}</ul></Dialog>}
    </div>
  );
}

function FirstShop() {
  const [name, setName] = useState(""), [city, setCity] = useState(""), [code, setCode] = useState("");
  const go = (id: string) => { localStorage.setItem("vyora-shop", id); location.reload(); };
  return (
    <main className="narrow stack" style={{ gap: 32 }}>
      <section className="stack"><h1>Open your shop</h1><Form label="Create shop" submit={async () => go((await post<{ id: string }>("/api/auth/shop", { name, city })).id)}><label>Shop name<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label><label>City<input maxLength={60} value={city} onChange={(e) => setCity(e.target.value)} /></label></Form></section>
      <section className="stack"><h2>Or join a shop as staff</h2><Form label="Join shop" submit={async () => go((await post<{ id: string }>("/api/auth/join", { code })).id)}><label>Code from the owner<input required value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" /></label></Form></section>
    </main>
  );
}
