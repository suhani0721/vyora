import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set() {}, delete() {} }) }));
if (!process.env.DATABASE_URL) process.env.VYORA_DATA_DIR = "memory";
delete process.env.GROQ_API_KEY;

import { actions } from "@/lib/server/actions";
import { checkPassword, hashPassword, limit, shopContext, type Ctx, type User } from "@/lib/server/auth";
import { shopTx, systemTx } from "@/lib/server/db";
import { createDemoShop } from "@/lib/server/demo";
import type { Op, Snapshot } from "@/lib/shared/types";

async function person(name: string): Promise<User> {
  const [u] = await systemTx((tx) => tx.q<User>("insert into users (name, email, pass_hash) values ($1, $2, 'x:y') returning id, name, email, is_demo", [name, `${randomUUID()}@t.test`]));
  return u;
}
async function shop(owner: User): Promise<Ctx> {
  const [s] = await systemTx((tx) => tx.q<{ id: string }>("insert into shops (name, slug) values ('T', $1) returning id", [randomUUID()]));
  await systemTx((tx) => tx.q("insert into members values ($1, $2, 'owner')", [s.id, owner.id]));
  return shopContext(s.id, owner);
}
const run = <T = Record<string, never>>(ctx: Ctx, name: string, body: unknown = {}) => actions[name].run(ctx, body) as Promise<T>;
const item = (over = {}) => ({ id: null, name: `Item ${randomUUID().slice(0, 6)}`, aliases: "", category: "", unit: "kg", price_paise: 5000, cost_paise: 4000, low_milli: 0, lead_days: 2, cover_days: 7, expires_on: null, online: true, opening_milli: 10000, ...over });
const sale = (productId: string, qtyMilli: number, over = {}): Op => ({ type: "sale", id: randomUUID(), at: new Date().toISOString(), customerId: null, mode: "cash", source: "manual", items: [{ productId, qtyMilli, pricePaise: 5000 }], ...over }) as Op;
const sync = async (ctx: Ctx, ...ops: unknown[]) => (await run<{ results: { status: string; reason?: string }[] }>(ctx, "sync", { ops })).results;
const stock = async (ctx: Ctx, id: string) => (await run<Snapshot>(ctx, "snapshot")).products.find((p) => p.id === id)?.stock_milli;

async function totalsMatch(ctx: Ctx) {
  const bad = await ctx.db((tx) => tx.q(`
    select 'stock' k from products p where stock_milli <> (select coalesce(sum(delta_milli),0) from stock_moves m where m.product_id=p.id)
    union all select 'ledger' from customers c where balance_paise <> (select coalesce(sum(delta_paise),0) from ledger l where l.customer_id=c.id)
    union all select 'bill' from sales s where total_paise <> (select sum(line_paise) from sale_items i where i.sale_id=s.id)`));
  expect(bad).toEqual([]);
}

let a: Ctx, b: Ctx, rice: string;
beforeAll(async () => {
  a = await shop(await person("A"));
  b = await shop(await person("B"));
  rice = (await run<{ id: string }>(a, "saveProduct", item({ name: "Rice" }))).id;
});

describe("shop privacy", () => {
  it("another shop sees nothing, even with raw SQL", async () => {
    for (const t of ["products", "stock_moves"]) expect(await b.db((tx) => tx.q(`select * from ${t}`))).toEqual([]);
    expect(await a.db((tx) => tx.q("select * from products"))).not.toEqual([]);
  });
  it("cannot change or insert into another shop", async () => {
    expect(await b.db((tx) => tx.q("update products set price_paise = 1 where id = $1 returning id", [rice]))).toEqual([]);
    await expect(b.db((tx) => tx.q("insert into products (shop_id, name, unit, price_paise) values ($1,'x','kg',1)", [a.shopId]))).rejects.toThrow(/row-level security/);
  });
  it("cannot sell another shop's item or use its customer", async () => {
    expect((await sync(b, sale(rice, 1000)))[0].status).toBe("rejected");
    const cid = randomUUID();
    await sync(a, { type: "customer", id: cid, at: new Date().toISOString(), name: "R", phone: "" });
    const own = (await run<{ id: string }>(b, "saveProduct", item())).id;
    expect((await sync(b, sale(own, 1000, { customerId: cid, mode: "credit" })))[0].status).toBe("rejected");
  });
  it("shop code cannot read users or sessions, or rewrite history", async () => {
    await expect(a.db((tx) => tx.q("select * from users"))).rejects.toThrow(/permission denied/);
    await expect(a.db((tx) => tx.q("update stock_moves set delta_milli = 0"))).rejects.toThrow(/permission denied/);
    await expect(a.db((tx) => tx.q("delete from ledger"))).rejects.toThrow(/permission denied/);
  });
  it("no shop set means no rows", async () => {
    await systemTx(async (tx) => { await tx.q("set local role vyora_app"); expect(await tx.q("select * from products")).toEqual([]); });
  });
  it("strangers are refused and staff never see cost", async () => {
    const s = await person("S");
    await expect(shopContext(a.shopId, s)).rejects.toThrow(/access/);
    await systemTx((tx) => tx.q("insert into members values ($1,$2,'staff')", [a.shopId, s.id]));
    const snap = await run<Snapshot>(await shopContext(a.shopId, s), "snapshot");
    expect(snap.role).toBe("staff");
    expect(JSON.stringify(snap)).not.toContain("cost_paise");
  });
});

describe("sync", () => {
  it("sending a bill twice counts once", async () => {
    const p = (await run<{ id: string }>(a, "saveProduct", item())).id;
    const s = sale(p, 1500);
    expect((await sync(a, s, s)).map((r) => r.status)).toEqual(["ok", "duplicate"]);
    expect(await stock(a, p)).toBe(8500);
  });
  it("two offline phones selling the last item: both kept, stock goes negative for a recount", async () => {
    const p = (await run<{ id: string }>(a, "saveProduct", item({ unit: "pc", opening_milli: 1000 }))).id;
    const r = await Promise.all([sync(a, sale(p, 1000)), sync(a, sale(p, 1000))]);
    expect(r.flat().map((x) => x.status)).toEqual(["ok", "ok"]);
    expect(await stock(a, p)).toBe(-1000);
    await run(a, "countStock", { productId: p, countedMilli: 0 });
    expect(await stock(a, p)).toBe(0);
  });
  it("one bad entry does not block the others", async () => {
    const r = await sync(a, { type: "sale", id: randomUUID() }, sale(randomUUID(), 1000), sale(rice, 1000));
    expect(r.map((x) => x.status)).toEqual(["rejected", "rejected", "ok"]);
  });
  it("a refused bill leaves nothing behind", async () => {
    const s = sale(rice, 1000) as Extract<Op, { type: "sale" }>;
    s.items.push({ productId: "ffffffff-ffff-4fff-bfff-ffffffffffff", qtyMilli: 1000, pricePaise: 1 });
    const was = await stock(a, rice);
    expect((await sync(a, s))[0].status).toBe("rejected");
    expect(await stock(a, rice)).toBe(was);
    expect(await a.db((tx) => tx.q("select 1 from sales where id=$1", [s.id]))).toEqual([]);
  });
  it("a wrong phone clock cannot create future sales", async () => {
    const s = sale(rice, 1000, { at: "2099-01-01T00:00:00.000Z" });
    await sync(a, s);
    const [r] = await a.db((tx) => tx.q<{ ok: boolean }>("select sold_at <= now() + interval '1 minute' ok from sales where id=$1", [s.id]));
    expect(r.ok).toBe(true);
  });
});

describe("credit book", () => {
  it("credit, part payment, cancelled bill", async () => {
    const c = randomUUID(), at = new Date().toISOString();
    const s = sale(rice, 2000, { customerId: c, mode: "credit" });
    const pay = { type: "payment", id: randomUUID(), at, customerId: c, amountPaise: 3000, note: "" };
    expect((await sync(a, { type: "customer", id: c, at, name: "Ramesh", phone: "" }, s, pay, pay)).map((r) => r.status)).toEqual(["ok", "ok", "ok", "duplicate"]);
    const bal = async () => (await run<Snapshot>(a, "snapshot")).customers.find((x) => x.id === c)?.balance_paise;
    expect(await bal()).toBe(7000);
    const before = (await stock(a, rice))!;
    await run(a, "voidSale", { id: s.id });
    expect(await bal()).toBe(-3000);
    expect(await stock(a, rice)).toBe(before + 2000);
    await expect(run(a, "voidSale", { id: s.id })).rejects.toThrow(/already/);
  });
  it("credit needs a customer", async () => {
    expect((await sync(a, sale(rice, 1000, { mode: "credit" })))[0].reason).toMatch(/customer/);
  });
});

describe("demo shop", () => {
  it("adds up, answers questions, plans orders, finishes an order once, and can be deleted", async () => {
    const u = await person("D");
    const id = await createDemoShop(u.id);
    const d = await shopContext(id, u);
    await totalsMatch(d);
    for (const question of ["which items made the most profit this month?", "who owes me money", "total sales this week", "what is running out", "slow items", "upi or cash", "profit last month"]) {
      const r = await run<{ headline: string; rows: unknown[] }>(d, "ask", { question });
      expect(r.headline).not.toMatch(/can't answer/);
      expect(r.rows.length).toBeGreaterThan(0);
    }
    expect((await run<{ headline: string }>(d, "ask", { question: "what is the weather" })).headline).toMatch(/can't answer/);
    const rep = await run<{ days: unknown[]; reorder: { orderMilli: number; miss: number | null }[] }>(d, "report");
    expect(rep.days).toHaveLength(14);
    expect(rep.reorder.length).toBeGreaterThan(30);
    const { orders } = await run<{ orders: { id: string; items: unknown[] }[] }>(d, "orders");
    expect(orders[0].items).toHaveLength(3);
    await run(d, "moveOrder", { id: orders[0].id, to: "accepted" });
    await run(d, "moveOrder", { id: orders[0].id, to: "ready" });
    await run(d, "finishOrder", { id: orders[0].id, mode: "upi", customerId: null });
    await expect(run(d, "finishOrder", { id: orders[0].id, mode: "upi", customerId: null })).rejects.toThrow(/already/);
    expect((await run<{ sales: { items: string }[] }>(d, "sales")).sales[0].items).toContain("Eggs × 6 pc");
    await totalsMatch(d);
    await systemTx((tx) => tx.q("delete from shops where id = $1", [id]));
    const [left] = await systemTx((tx) => tx.q<{ n: number }>("select count(*)::int n from sale_items where shop_id = $1", [id]));
    expect(left.n).toBe(0);
  });
});

it("stock deliveries: a retry counts once and the cost is updated", async () => {
  const p = (await run<{ id: string }>(a, "saveProduct", item())).id;
  const d = { id: randomUUID(), note: "", lines: [{ productId: p, qtyMilli: 5000, costPaise: 4200 }] };
  await run(a, "receiveStock", d); await run(a, "receiveStock", d);
  expect(await stock(a, p)).toBe(15000);
  await totalsMatch(a);
});

it("passwords and rate limits", async () => {
  const h = await hashPassword("correct horse");
  expect(await checkPassword("correct horse", h)).toBe(true);
  expect(await checkPassword("wrong", h)).toBe(false);
  expect(await checkPassword("x", undefined)).toBe(false);
  const key = randomUUID();
  await limit(key, 2, 60); await limit(key, 2, 60);
  await expect(limit(key, 2, 60)).rejects.toThrow(/Too many/);
});
void shopTx;
