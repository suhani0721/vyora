import { z } from "zod";
import type { Customer, Product, Role, Snapshot } from "../shared/types";
import { hasAi, scanBill, spendAi, transcribe, understandBill, understandQuestion } from "./ai";
import { sha, token, UserError, type Ctx } from "./auth";
import { systemTx } from "./db";
import { answer, dashboard, reorderPlan } from "./reports";
import { recordSale, syncOps, voidSale } from "./sales";

const id = z.uuid();
const milli = z.number().int().min(1).max(1_000_000_000);
const paise = z.number().int().min(0).max(1_000_000_000);
const text = (max: number) => z.string().trim().max(max);
const at = z.iso.datetime();
const day = z.iso.date().nullable();
const unit = z.enum(["kg", "l", "pc"]);
const mode = z.enum(["cash", "upi", "credit"]);

const op = z.discriminatedUnion("type", [
  z.object({ type: z.literal("customer"), id, at, name: text(80).min(1), phone: text(20) }),
  z.object({ type: z.literal("sale"), id, at, customerId: id.nullable(), mode, source: z.enum(["manual", "voice"]), items: z.array(z.object({ productId: id, qtyMilli: milli, pricePaise: paise })).min(1).max(100) }),
  z.object({ type: z.literal("payment"), id, at, customerId: id, amountPaise: paise.min(1), note: text(120) }),
]);

function action<S extends z.ZodType>(role: Role, input: S, run: (ctx: Ctx, body: z.infer<S>) => Promise<unknown>) {
  return { role, run: (ctx: Ctx, body: unknown) => run(ctx, input.parse(body)) };
}
const none = z.object({});
const voiceProducts = (ctx: Ctx) => ctx.db((tx) => tx.q<{ id: string; name: string; aliases: string; unit: Product["unit"]; price_paise: number }>("select id, name, aliases, unit, price_paise from products where active order by name"));

export const actions: Record<string, { role: Role; run: (ctx: Ctx, body: unknown) => Promise<unknown> }> = {
  snapshot: action("staff", none, async (ctx) => {
    const [shop] = await systemTx((tx) => tx.q<Snapshot["shop"]>("select id, name, slug, phone, city, online_orders, is_demo from shops where id = $1", [ctx.shopId]));
    const owner = ctx.role === "owner";
    const { products, customers } = await ctx.db(async (tx) => ({
      // Staff never receive cost prices.
      products: await tx.q<Product>(`select id, name, aliases, category, unit, price_paise, ${owner ? "cost_paise," : ""} low_milli, lead_days, cover_days, to_char(expires_on,'YYYY-MM-DD') expires_on, stock_milli, online from products where active order by category, name`),
      customers: await tx.q<Customer>("select id, name, phone, balance_paise, token from customers order by name"),
    }));
    return { shop, role: ctx.role, userId: ctx.user.id, userName: ctx.user.name, ai: hasAi(), products, customers, at: new Date().toISOString() } satisfies Snapshot;
  }),

  sync: action("staff", z.object({ ops: z.array(z.unknown()).max(50) }), async (ctx, { ops }) => {
    // Checked one by one so a damaged entry cannot stop the good ones.
    const results = [];
    for (const raw of ops) {
      const parsed = op.safeParse(raw);
      if (parsed.success) results.push(...(await syncOps(ctx, [parsed.data])));
      else results.push({ id: String((raw as { id?: unknown })?.id), status: "rejected", reason: "The details of this entry are not valid." });
    }
    return { results };
  }),

  saveProduct: action("owner", z.object({
    id: id.nullable(), name: text(80).min(1), aliases: text(400), category: text(40), unit, price_paise: paise, cost_paise: paise,
    low_milli: z.number().int().min(0).max(1_000_000_000), lead_days: z.number().int().min(0).max(60), cover_days: z.number().int().min(1).max(60).default(7), expires_on: day, online: z.boolean(),
    opening_milli: z.number().int().min(0).max(1_000_000_000).default(0),
  }), (ctx, p) => ctx.db(async (tx) => {
    const [same] = await tx.q("select 1 from products where active and lower(name) = lower($1) and ($2::uuid is null or id <> $2::uuid)", [p.name, p.id]);
    if (same) throw new UserError("You already have an item with this name.");
    const fields = [p.name, p.aliases, p.category, p.price_paise, p.cost_paise, p.low_milli, p.lead_days, p.expires_on, p.online, p.cover_days];
    if (p.id) {
      // The unit is fixed after creation: changing it would change the meaning of old sales.
      const [row] = await tx.q("update products set name=$1, aliases=$2, category=$3, price_paise=$4, cost_paise=$5, low_milli=$6, lead_days=$7, expires_on=$8::text::date, online=$9, cover_days=$10 where id=$11 returning id", [...fields, p.id]);
      if (!row) throw new UserError("Item not found.", 404);
      return { id: p.id };
    }
    const [row] = await tx.q<{ id: string }>("insert into products (name, aliases, category, price_paise, cost_paise, low_milli, lead_days, expires_on, online, cover_days, unit, shop_id) values ($1,$2,$3,$4,$5,$6,$7,$8::text::date,$9,$10,$11,$12) returning id", [...fields, p.unit, ctx.shopId]);
    if (p.opening_milli) await tx.q("insert into stock_moves (shop_id, product_id, delta_milli, kind) values ($1,$2,$3,'opening')", [ctx.shopId, row.id, p.opening_milli]);
    return row;
  })),
  removeProduct: action("owner", z.object({ id }), (ctx, b) => ctx.db((tx) => tx.q("update products set active = false where id = $1", [b.id]))),

  receiveStock: action("owner", z.object({ id, note: text(120), lines: z.array(z.object({ productId: id, qtyMilli: milli, costPaise: paise.nullable() })).min(1).max(100) }), (ctx, b) =>
    ctx.db(async (tx) => {
      const lines = [...b.lines].sort((x, y) => (x.productId < y.productId ? -1 : 1));
      if (new Set(lines.map((l) => l.productId)).size !== lines.length) throw new UserError("An item is listed twice. Join those lines first.");
      for (const l of lines) {
        const [m] = await tx.q("insert into stock_moves (shop_id, product_id, delta_milli, kind, ref_id, note) values ($1,$2,$3,'purchase',$4,$5) on conflict (ref_id, product_id, kind) where ref_id is not null do nothing returning id", [ctx.shopId, l.productId, l.qtyMilli, b.id, b.note]);
        if (m && l.costPaise !== null) await tx.q("update products set cost_paise = $1 where id = $2", [l.costPaise, l.productId]);
      }
    })),
  countStock: action("owner", z.object({ productId: id, countedMilli: z.number().int().min(0).max(1_000_000_000) }), (ctx, b) =>
    ctx.db(async (tx) => {
      const [p] = await tx.q<{ stock_milli: number }>("select stock_milli from products where id = $1 for update", [b.productId]);
      if (!p) throw new UserError("Item not found.", 404);
      const delta = b.countedMilli - p.stock_milli;
      if (delta) await tx.q("insert into stock_moves (shop_id, product_id, delta_milli, kind, note) values ($1,$2,$3,'recount','Counted by hand')", [ctx.shopId, b.productId, delta]);
    })),

  customer: action("staff", z.object({ id }), (ctx, b) => ctx.db(async (tx) => ({
    entries: await tx.q("select id, delta_paise, kind, note, at, ref_id from ledger where customer_id = $1 order by at desc, id limit 100", [b.id]),
  }))),

  sales: action("staff", none, (ctx) => ctx.db(async (tx) => ({
    sales: await tx.q(`select s.id, s.total_paise, s.mode, s.source, s.sold_at, s.voided_at, c.name customer, string_agg(i.name || ' × ' || trim(trailing '.' from trim(trailing '0' from (i.qty_milli/1000.0)::numeric(12,3)::text)) || ' ' || case i.unit when 'l' then 'L' else i.unit end, ', ' order by i.name) items
      from sales s join sale_items i on i.sale_id = s.id left join customers c on c.id = s.customer_id group by s.id, c.name order by s.sold_at desc limit 60`),
  }))),
  voidSale: action("owner", z.object({ id }), (ctx, b) => ctx.db((tx) => voidSale(tx, ctx, b.id))),

  orders: action("staff", none, (ctx) => ctx.db(async (tx) => ({
    orders: await tx.q(`select o.id, o.customer_name, o.phone, o.note, o.status, o.total_paise, o.created_at,
        json_agg(json_build_object('name', i.name, 'unit', i.unit, 'qty_milli', i.qty_milli) order by i.name) items
      from orders o join order_items i on i.order_id = o.id where o.created_at > now() - interval '30 days' group by o.id order by o.created_at desc limit 60`),
  }))),
  moveOrder: action("staff", z.object({ id, to: z.enum(["accepted", "ready", "cancelled"]) }), (ctx, b) => ctx.db(async (tx) => {
    const from = { accepted: "'new'", ready: "'accepted'", cancelled: "'new','accepted','ready'" }[b.to];
    const [row] = await tx.q(`update orders set status = $1 where id = $2 and status in (${from}) returning id`, [b.to, b.id]);
    if (!row) throw new UserError("Someone already changed this order.", 409);
  })),
  finishOrder: action("staff", z.object({ id, mode, customerId: id.nullable() }), (ctx, b) => ctx.db(async (tx) => {
    const [o] = await tx.q("update orders set status = 'done' where id = $1 and status = 'ready' returning id", [b.id]);
    if (!o) throw new UserError("Someone already changed this order.", 409);
    const items = await tx.q<{ productId: string; qtyMilli: number; pricePaise: number }>(`select product_id "productId", qty_milli "qtyMilli", price_paise "pricePaise" from order_items where order_id = $1`, [b.id]);
    await recordSale(tx, ctx, { id: b.id, at: new Date().toISOString(), customerId: b.customerId, mode: b.mode, source: "order", items });
  })),

  report: action("owner", none, (ctx) => ctx.db(async (tx) => ({ ...(await dashboard(tx)), reorder: await reorderPlan(tx) }))),
  ask: action("owner", z.object({ question: text(300).min(2) }), async (ctx, b) => {
    const q = await understandQuestion(ctx, b.question);
    if (!q) return { headline: "I can't answer that from your shop's records.", rows: [], note: "Try sales, profit, best items, who owes money, low stock or slow items." };
    return ctx.db((tx) => answer(tx, q));
  }),

  voice: action("staff", z.object({ audio: z.string().max(4_000_000).optional(), mime: text(60).default("audio/webm"), lang: z.enum(["hi", "te", "kn", "en"]), text: text(600).optional() }), async (ctx, b) => {
    let said = b.text ?? "";
    if (hasAi()) await spendAi(ctx);
    if (b.audio) {
      if (!hasAi()) throw new UserError("Voice notes need the AI key. You can type the bill instead.", 503);
      said = await transcribe(b.audio, b.mime, b.lang);
    }
    if (!said) throw new UserError("I couldn't hear anything. Please try again.");
    const customers = await ctx.db((tx) => tx.q<{ id: string; name: string }>("select id, name from customers"));
    return { text: said, bill: await understandBill(ctx, said, await voiceProducts(ctx), customers) };
  }),
  scan: action("owner", z.object({ image: z.string().max(4_000_000).regex(/^data:image\/(jpeg|png|webp);base64,/, "use a JPG or PNG photo") }), async (ctx, b) => ({ lines: await scanBill(ctx, b.image, await voiceProducts(ctx)) })),

  saveShop: action("owner", z.object({ name: text(80).min(1), phone: text(20), city: text(60), online_orders: z.boolean() }), (ctx, b) =>
    systemTx((tx) => tx.q("update shops set name=$1, phone=$2, city=$3, online_orders=$4 where id=$5", [b.name, b.phone, b.city, b.online_orders, ctx.shopId]))),
  team: action("owner", none, (ctx) => systemTx(async (tx) => ({ members: await tx.q("select u.id, u.name, u.email, m.role from members m join users u on u.id = m.user_id where m.shop_id = $1 order by m.role, u.name", [ctx.shopId]) }))),
  invite: action("owner", none, async (ctx) => {
    const code = token(9);
    await systemTx((tx) => tx.q("insert into invites (code_hash, shop_id, expires_at) values ($1, $2, now() + interval '48 hours')", [sha(code), ctx.shopId]));
    return { code };
  }),
  removeMember: action("owner", z.object({ userId: id }), (ctx, b) =>
    systemTx((tx) => tx.q("delete from members where shop_id = $1 and user_id = $2 and role = 'staff'", [ctx.shopId, b.userId]))),
};
