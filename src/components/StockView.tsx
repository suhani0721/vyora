"use client";
import { useState } from "react";
import { messageOf } from "@/lib/client/api";
import { act, syncNow } from "@/lib/client/store";
import { qty, rupees, toMilli, toPaise, unitLabel } from "@/lib/shared/money";
import type { Product, Snapshot, Unit } from "@/lib/shared/types";
import { Dialog, Form, useToast } from "./ui";

const daysTo = (d: string) => Math.round((Date.parse(d) - Date.parse(new Date().toLocaleDateString("en-CA"))) / 86400_000);
type Filter = "all" | "recount" | "low" | "expiring";

export function StockView({ view }: { view: Snapshot }) {
  const owner = view.role === "owner";
  const [edit, setEdit] = useState<Product | "new" | null>(null), [receive, setReceive] = useState(false), [count, setCount] = useState<Product | null>(null);
  const [filter, setFilter] = useState<Filter>("all"), [find, setFind] = useState("");
  const tests: Record<Filter, (p: Product) => boolean> = {
    all: () => true, recount: (p) => p.stock_milli < 0, low: (p) => p.stock_milli >= 0 && p.stock_milli <= p.low_milli,
    expiring: (p) => p.expires_on !== null && p.stock_milli > 0 && daysTo(p.expires_on) <= 7,
  };
  const names: Record<Filter, string> = { all: "All", recount: "Needs recount", low: "Low stock", expiring: "Expiring in 7 days" };
  const list = view.products.filter((p) => tests[filter](p) && `${p.name} ${p.aliases}`.toLowerCase().includes(find.toLowerCase()));
  return (
    <div className="stack">
      <div className="row between"><h1>Stock</h1>{owner && <div className="row"><button className="btn" onClick={() => setEdit("new")}>Add item</button><button className="btn main" onClick={() => setReceive(true)}>Receive stock</button></div>}</div>
      <input type="search" aria-label="Search stock" placeholder="Search stock" value={find} onChange={(e) => setFind(e.target.value)} />
      <div className="chips">{(Object.keys(names) as Filter[]).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{names[f]} ({view.products.filter(tests[f]).length})</button>)}</div>
      {filter === "recount" && <p className="soft">These show less than zero, usually because two phones sold the same item offline or a delivery was not entered. Count what is on the shelf and enter it.</p>}
      <ul className="list">{list.map((p) => {
        const d = p.expires_on ? daysTo(p.expires_on) : null;
        return <li key={p.id} className="row between" style={{ padding: "10px 0" }}>
          <div className="grow"><b>{p.name}</b> {p.stock_milli < 0 ? <span className="tag warn">Recount</span> : p.stock_milli <= p.low_milli && <span className="tag warn">Low</span>} {d !== null && d <= 7 && p.stock_milli > 0 && <span className="tag warn">{d < 0 ? "Expired" : d === 0 ? "Expires today" : `Expires in ${d} day${d > 1 ? "s" : ""}`}</span>}
            <br /><small>{rupees(p.price_paise)}/{unitLabel[p.unit]}{p.cost_paise !== undefined && `, costs you ${rupees(p.cost_paise)}`}</small></div>
          <span className="num">{qty(p.stock_milli, p.unit)}</span>
          {owner && <div className="row"><button className="btn" onClick={() => setCount(p)} aria-label={`Count ${p.name}`}>Count</button><button className="btn" onClick={() => setEdit(p)} aria-label={`Edit ${p.name}`}>Edit</button></div>}
        </li>; })}</ul>
      {!list.length && <p className="soft">{view.products.length ? "Nothing here." : owner ? "Add your first item to begin." : "The owner has not added items yet."}</p>}
      {edit && <EditItem p={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
      {count && <Count p={count} onClose={() => setCount(null)} />}
      {receive && <Receive view={view} onClose={() => setReceive(false)} />}
    </div>
  );
}

function Count({ p, onClose }: { p: Product; onClose: () => void }) {
  const [n, setN] = useState("");
  return <Dialog title={`Count ${p.name}`} onClose={onClose}><p>Your records say {qty(p.stock_milli, p.unit)}.</p><Form label="Save count" submit={async () => {
    const countedMilli = toMilli(n);
    if (countedMilli === null) throw new Error("Enter how much you counted.");
    // Send waiting bills first, or they would be subtracted from the new count.
    await syncNow(); await act("countStock", { productId: p.id, countedMilli }); await syncNow(); onClose();
  }}><label>What you counted ({unitLabel[p.unit]})<input inputMode="decimal" required value={n} onChange={(e) => setN(e.target.value)} /></label></Form></Dialog>;
}

function EditItem({ p, onClose }: { p: Product | null; onClose: () => void }) {
  const [f, setF] = useState({ name: p?.name ?? "", aliases: p?.aliases ?? "", category: p?.category ?? "", unit: (p?.unit ?? "pc") as Unit, price: p ? String(p.price_paise / 100) : "", cost: p ? String((p.cost_paise ?? 0) / 100) : "", low: p ? String(p.low_milli / 1000) : "0", lead: String(p?.lead_days ?? 2), cover: String(p?.cover_days ?? 7), expires: p?.expires_on ?? "", online: p?.online ?? true, opening: "0" });
  const put = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const [sureRemove, setSureRemove] = useState(false);
  const need = <T,>(v: T | null, what: string): T => { if (v === null) throw new Error(`Enter a valid ${what}.`); return v; };
  return <Dialog title={p ? `Edit ${p.name}` : "Add item"} onClose={onClose}><Form label={p ? "Save changes" : "Add item"} submit={async () => {
    await act("saveProduct", { id: p?.id ?? null, name: f.name, aliases: f.aliases, category: f.category, unit: f.unit, price_paise: need(toPaise(f.price), "selling price"), cost_paise: need(toPaise(f.cost || "0"), "cost price"), low_milli: need(toMilli(f.low || "0"), "low stock level"), lead_days: Number(f.lead) || 0, cover_days: Number(f.cover) || 7, expires_on: f.expires || null, online: f.online, opening_milli: p ? 0 : need(toMilli(f.opening || "0"), "stock") });
    await syncNow(); onClose();
  }}>
    <label>Name<input required maxLength={80} value={f.name} onChange={put("name")} /></label>
    <label>Other names people say, separated by commas<input maxLength={400} placeholder="chawal, biyyam, akki" value={f.aliases} onChange={put("aliases")} /></label>
    <div className="two">
      <label>Sold by<select value={f.unit} disabled={!!p} onChange={put("unit")}><option value="pc">Piece or packet</option><option value="kg">Kilo</option><option value="l">Litre</option></select></label>
      <label>Group<input maxLength={40} placeholder="Staples" value={f.category} onChange={put("category")} /></label>
      <label>Selling price (₹)<input required inputMode="decimal" value={f.price} onChange={put("price")} /></label>
      <label>Cost price (₹)<input inputMode="decimal" value={f.cost} onChange={put("cost")} /></label>
      {!p && <label>Stock now<input inputMode="decimal" value={f.opening} onChange={put("opening")} /></label>}
      <label>Warn me at<input inputMode="decimal" value={f.low} onChange={put("low")} /></label>
      <label>Days for delivery<input type="number" min={0} max={60} value={f.lead} onChange={put("lead")} /></label>
      <label>Days one order should last<input type="number" min={1} max={60} value={f.cover} onChange={put("cover")} /></label>
      <label>Nearest expiry date<input type="date" value={f.expires} onChange={put("expires")} /></label>
    </div>
    <label className="check"><input type="checkbox" checked={f.online} onChange={(e) => setF({ ...f, online: e.target.checked })} />Show in online shop</label>
  </Form>
  {p && (sureRemove ? <Form label={`Yes, remove ${p.name}`} submit={async () => { await act("removeProduct", { id: p.id }); await syncNow(); onClose(); }}><p>Old bills keep this item. It will no longer appear for new bills.</p></Form> : <button className="btn plain" onClick={() => setSureRemove(true)}>Remove item</button>)}
  </Dialog>;
}

interface Line { key: string; text: string; productId: string; qty: string; cost: string }
const blank = (): Line => ({ key: crypto.randomUUID(), text: "", productId: "", qty: "", cost: "" });

/** Shrinks a phone photo so it uploads quickly and stays under the server limit. */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.82);
}

function Receive({ view, onClose }: { view: Snapshot; onClose: () => void }) {
  const toast = useToast();
  const [id] = useState(() => crypto.randomUUID());
  const [lines, setLines] = useState<Line[]>([blank()]), [note, setNote] = useState(""), [scan, setScan] = useState<"" | "busy" | string>("");
  const put = (key: string, patch: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  async function photo(file?: File) {
    if (!file) return;
    setScan("busy");
    try {
      const { lines: found } = await act<{ lines: { text: string; productId: string | null; qtyMilli: number; costPaise: number | null }[] }>("scan", { image: await shrink(file) });
      if (!found.length) return setScan("I couldn't read any items in that photo. Try a clearer one, or add them below.");
      setLines(found.map((l) => ({ key: crypto.randomUUID(), text: l.text, productId: l.productId ?? "", qty: String(l.qtyMilli / 1000), cost: l.costPaise === null ? "" : String(l.costPaise / 100) })));
      setScan("Check every line against the paper bill before saving.");
    } catch (e) { setScan(messageOf(e)); }
  }
  return <Dialog title="Receive stock" onClose={onClose}>
    {view.ai && <label className="btn gold" style={{ color: "#24121a", fontSize: 16 }}>{scan === "busy" ? "Reading the bill" : "Read a photo of the supplier bill"}<input className="sr" type="file" accept="image/*" disabled={scan === "busy"} onChange={(e) => void photo(e.target.files?.[0])} /></label>}
    {scan && scan !== "busy" && <p className="error" role="status">{scan}</p>}
    <Form label="Add to stock" submit={async () => {
      const used = lines.filter((l) => l.productId || l.qty || l.text);
      const out = used.map((l) => {
        const qtyMilli = toMilli(l.qty), costPaise = l.cost.trim() ? toPaise(l.cost) : null;
        if (!l.productId) throw new Error(`Choose which item ${l.text ? `"${l.text}"` : "this"} is, or remove the line.`);
        if (!qtyMilli) throw new Error("Enter how much arrived for each item.");
        if (l.cost.trim() && costPaise === null) throw new Error("Enter a valid cost.");
        return { productId: l.productId, qtyMilli, costPaise };
      });
      if (!out.length) throw new Error("Add at least one item.");
      await act("receiveStock", { id, note, lines: out }); await syncNow(); toast("Stock added"); onClose();
    }}>
      {lines.map((l) => { const p = view.products.find((x) => x.id === l.productId); return (
        <div key={l.key} className="stack" style={{ gap: 6, borderBottom: "1px solid var(--line)", paddingBottom: 12 }}>
          {l.text && <small>On the bill: {l.text}</small>}
          <div className="row" style={{ flexWrap: "nowrap" }}><select aria-label="Item" value={l.productId} onChange={(e) => put(l.key, { productId: e.target.value })}><option value="">Choose item</option>{view.products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><button type="button" className="x" aria-label="Remove line" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>×</button></div>
          <div className="two"><label>How much{p && ` (${unitLabel[p.unit]})`}<input inputMode="decimal" value={l.qty} onChange={(e) => put(l.key, { qty: e.target.value })} /></label><label>Cost for one{p && ` ${unitLabel[p.unit]}`} (₹)<input inputMode="decimal" placeholder={p ? String((p.cost_paise ?? 0) / 100) : ""} value={l.cost} onChange={(e) => put(l.key, { cost: e.target.value })} /></label></div>
        </div>); })}
      <button type="button" className="btn" onClick={() => setLines([...lines, blank()])}>Add another line</button>
      <label>Note (optional)<input maxLength={120} placeholder="Supplier or bill number" value={note} onChange={(e) => setNote(e.target.value)} /></label>
    </Form>
  </Dialog>;
}
