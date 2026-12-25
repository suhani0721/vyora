import { CATALOGUE, SAMPLE_CUSTOMERS } from "../shared/catalogue";
import { lineTotal } from "../shared/money";
import { token } from "./auth";
import { shopTx, systemTx, type Tx } from "./db";
import { randomUUID } from "node:crypto";

/** Repeatable random numbers, so every demo shop looks alike. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rows = (tx: Tx, table: string, cols: Record<string, string>, data: object[]) => {
  const names = Object.keys(cols).join(", ");
  const types = Object.entries(cols).map(([c, t]) => `${c} ${t}`).join(", ");
  return tx.q(`insert into ${table} (${names}) select ${names} from jsonb_to_recordset($1::text::jsonb) as x(${types})`, [JSON.stringify(data)]);
};

export const DEMO_DAYS = 56;

/** Creates a shop with 8 weeks of invented sales. Marked as sample data in the app. */
export async function createDemoShop(userId: string): Promise<string> {
  const shopId = randomUUID();
  await systemTx(async (tx) => {
    await tx.q("insert into shops (id, name, slug, city, phone, online_orders, is_demo) values ($1, 'Sri Sai Kirana', $2, 'Hyderabad', '', true, true)", [shopId, `demo-${token(6).toLowerCase().replace(/[^a-z0-9]/g, "x")}`]);
    await tx.q("insert into members (shop_id, user_id, role) values ($1, $2, 'owner')", [shopId, userId]);
  });
  const rnd = random(7);
  const now = Date.now();
  const IST = 5.5 * 3600_000;
  const midnight = Math.floor((now + IST) / 86400_000) * 86400_000 - IST;

  const products = CATALOGUE.map((c) => ({ ...c, id: randomUUID(), sold: 0 }));
  const customers = SAMPLE_CUSTOMERS.map((name) => ({ id: randomUUID(), shop_id: shopId, name, phone: "", token: token(16) }));
  const sales: object[] = [], items: object[] = [], moves: object[] = [], ledger: object[] = [];
  const owed = new Map<string, number>();

  for (let ago = DEMO_DAYS; ago >= 0; ago--) {
    const start = midnight - ago * 86400_000;
    const weekday = new Date(start + IST).getUTCDay();
    const busy = [1.45, 0.9, 0.85, 0.9, 1, 1.1, 1.35][weekday];
    const lines = products.flatMap((p) => {
      // A few items trend up or down so the forecast has something to find.
      const trend = p.name === "Bru Coffee" ? 1 + (DEMO_DAYS - ago) / 60 : p.name === "Lays Chips" ? 1.3 - (DEMO_DAYS - ago) / 90 : 1;
      const want = p.daily * busy * trend * (0.6 + 0.8 * rnd());
      const step = p.unit === "pc" ? 1000 : 250;
      const total = Math.floor((want * 1000) / step + rnd()) * step;
      return total > 0 ? [{ p, total }] : [];
    });
    const bills = Math.max(4, Math.round(lines.length / 2.4));
    const groups: { p: (typeof products)[number]; total: number }[][] = Array.from({ length: bills }, () => []);
    for (const l of lines) groups[Math.floor(rnd() * bills)].push(l);
    for (const g of groups) {
      const at = start + (7 + rnd() * 14) * 3600_000;
      const roll = rnd();
      if (!g.length || at > now) continue;
      const saleId = randomUUID();
      const mode = roll < 0.12 ? "credit" : roll < 0.6 ? "upi" : "cash";
      const customer = mode === "credit" ? customers[Math.floor(rnd() * customers.length)] : null;
      const iso = new Date(at).toISOString();
      let total = 0;
      for (const { p, total: q } of g) {
        const line = lineTotal(q, p.price * 100);
        total += line;
        p.sold += q;
        items.push({ shop_id: shopId, sale_id: saleId, product_id: p.id, name: p.name, unit: p.unit, qty_milli: q, price_paise: p.price * 100, cost_paise: Math.round(p.cost * 100), line_paise: line });
        moves.push({ shop_id: shopId, product_id: p.id, delta_milli: -q, kind: "sale", ref_id: saleId, at: iso });
      }
      sales.push({ id: saleId, shop_id: shopId, customer_id: customer?.id ?? null, total_paise: total, paid_paise: customer ? 0 : total, mode, source: rnd() < 0.4 ? "voice" : "manual", created_by: userId, sold_at: iso });
      if (customer) {
        ledger.push({ shop_id: shopId, customer_id: customer.id, delta_paise: total, kind: "sale", ref_id: saleId, note: "", at: iso });
        owed.set(customer.id, (owed.get(customer.id) ?? 0) + total);
      }
    }
    if (ago % 14 === 5) for (const c of customers) {
      const due = owed.get(c.id) ?? 0;
      if (due < 10000 || rnd() < 0.3) continue;
      const pay = Math.floor((due * (0.5 + rnd() * 0.5)) / 1000) * 1000;
      owed.set(c.id, due - pay);
      ledger.push({ shop_id: shopId, customer_id: c.id, delta_paise: -pay, kind: "payment", ref_id: randomUUID(), note: "Cash", at: new Date(start + 20 * 3600_000).toISOString() });
    }
  }
  const opened = new Date(midnight - (DEMO_DAYS + 1) * 86400_000).toISOString();
  for (const p of products) {
    // One delivery covers the period and leaves one to twelve days of stock, or up to two for dairy.
    const left = Math.ceil(p.daily * (p.category === "Dairy" ? 1 + rnd() : 1 + rnd() * 11)) * 1000;
    moves.push({ shop_id: shopId, product_id: p.id, delta_milli: p.sold + left, kind: "opening", ref_id: null, at: opened });
  }
  const expiring: Record<string, number> = { "Curd Packet": 2, Bread: 1, "Milk Packet": 1, Maggi: 120 };

  await shopTx(shopId, async (tx) => {
    await rows(tx, "products", { id: "uuid", shop_id: "uuid", name: "text", aliases: "text", category: "text", unit: "text", price_paise: "int", cost_paise: "int", low_milli: "int", lead_days: "int", cover_days: "int", expires_on: "date" },
      products.map((p) => ({ id: p.id, shop_id: shopId, name: p.name, aliases: p.aliases, category: p.category, unit: p.unit, price_paise: p.price * 100, cost_paise: Math.round(p.cost * 100), low_milli: p.low * 1000, lead_days: p.category === "Dairy" ? 1 : 2, cover_days: p.category === "Dairy" && p.name !== "Eggs" ? 2 : p.category === "Vegetables" ? 3 : 7, expires_on: expiring[p.name] ? new Date(midnight + IST + expiring[p.name] * 86400_000).toISOString().slice(0, 10) : null })));
    await rows(tx, "customers", { id: "uuid", shop_id: "uuid", name: "text", phone: "text", token: "text" }, customers);
    await rows(tx, "sales", { id: "uuid", shop_id: "uuid", customer_id: "uuid", total_paise: "int", paid_paise: "int", mode: "text", source: "text", created_by: "uuid", sold_at: "timestamptz" }, sales);
    await rows(tx, "sale_items", { shop_id: "uuid", sale_id: "uuid", product_id: "uuid", name: "text", unit: "text", qty_milli: "int", price_paise: "int", cost_paise: "int", line_paise: "int" }, items);
    await rows(tx, "stock_moves", { shop_id: "uuid", product_id: "uuid", delta_milli: "int", kind: "text", ref_id: "uuid", at: "timestamptz" }, moves);
    await rows(tx, "ledger", { shop_id: "uuid", customer_id: "uuid", delta_paise: "int", kind: "text", ref_id: "uuid", note: "text", at: "timestamptz" }, ledger);
    const by = (n: string) => products.find((p) => p.name === n)!;
    await placeOrder(tx, shopId, { id: randomUUID(), name: "Kavya", phone: "", note: "Will collect after 6", items: [{ productId: by("Wheat Atta").id, qtyMilli: 2000 }, { productId: by("Milk Packet").id, qtyMilli: 2000 }, { productId: by("Eggs").id, qtyMilli: 6000 }] });
  });
  return shopId;
}

export interface OrderInput { id: string; name: string; phone: string; note: string; items: { productId: string; qtyMilli: number }[] }
/** Prices come from the database, never from the customer's phone. */
export async function placeOrder(tx: Tx, shopId: string, o: OrderInput): Promise<string | null> {
  const lines = [];
  for (const i of o.items) {
    const [p] = await tx.q<{ id: string; name: string; unit: string; price_paise: number }>("select id, name, unit, price_paise from products where id = $1 and active and online and stock_milli > 0", [i.productId]);
    if (!p) return null;
    lines.push({ ...p, qty: i.qtyMilli, line: lineTotal(i.qtyMilli, p.price_paise) });
  }
  const t = token(16);
  const [row] = await tx.q("insert into orders (id, shop_id, token, customer_name, phone, note, total_paise) values ($1,$2,$3,$4,$5,$6,$7) on conflict (id) do nothing returning id",
    [o.id, shopId, t, o.name, o.phone, o.note, lines.reduce((s, l) => s + l.line, 0)]);
  if (!row) {
    const [old] = await tx.q<{ token: string }>("select token from orders where id = $1", [o.id]);
    return old?.token ?? null;
  }
  for (const l of lines) {
    await tx.q("insert into order_items (shop_id, order_id, product_id, name, unit, qty_milli, price_paise, line_paise) values ($1,$2,$3,$4,$5,$6,$7,$8)", [shopId, o.id, l.id, l.name, l.unit, l.qty, l.price_paise, l.line]);
  }
  return t;
}
