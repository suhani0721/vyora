import { lineTotal } from "../shared/money";
import type { Op, OpResult, PayMode, SaleItemInput } from "../shared/types";
import { token, UserError, type Ctx } from "./auth";
import type { Tx } from "./db";

/** Phone clocks can be wrong. Never record a sale in the future. */
const when = (at: string) => new Date(Math.min(Date.parse(at), Date.now())).toISOString();

export interface NewSale { id: string; at: string; customerId: string | null; mode: PayMode; source: "manual" | "voice" | "order"; items: SaleItemInput[] }

/** Returns false when this sale was already saved. */
export async function recordSale(tx: Tx, ctx: Ctx, s: NewSale): Promise<boolean> {
  if (s.mode === "credit" && !s.customerId) throw new UserError("A credit bill needs a customer.");
  if (s.customerId) {
    const [c] = await tx.q("select 1 from customers where id = $1", [s.customerId]);
    if (!c) throw new UserError("This customer is not in your shop.");
  }
  // Same order every time, so two phones syncing together cannot block each other.
  const items = [...s.items].sort((a, b) => (a.productId < b.productId ? -1 : 1));
  if (new Set(items.map((i) => i.productId)).size !== items.length) throw new UserError("An item is on the bill twice.");
  const total = items.reduce((sum, i) => sum + lineTotal(i.qtyMilli, i.pricePaise), 0);
  if (total > 2_000_000_000) throw new UserError("This bill is too large.");
  const at = when(s.at);

  const [row] = await tx.q(
    `insert into sales (id, shop_id, customer_id, total_paise, paid_paise, mode, source, created_by, sold_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (id) do nothing returning id`,
    [s.id, ctx.shopId, s.customerId, total, s.mode === "credit" ? 0 : total, s.mode, s.source, ctx.user.id, at]);
  if (!row) {
    const [mine] = await tx.q("select 1 from sales where id = $1", [s.id]);
    if (!mine) throw new UserError("This bill number is already used.");
    return false;
  }
  for (const i of items) {
    const [p] = await tx.q<{ name: string; unit: string; cost_paise: number }>("select name, unit, cost_paise from products where id = $1", [i.productId]);
    if (!p) throw new UserError("An item on this bill is not in your shop.");
    await tx.q(
      "insert into sale_items (shop_id, sale_id, product_id, name, unit, qty_milli, price_paise, cost_paise, line_paise) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [ctx.shopId, s.id, i.productId, p.name, p.unit, i.qtyMilli, i.pricePaise, p.cost_paise, lineTotal(i.qtyMilli, i.pricePaise)]);
    // Stock may go below zero. The goods have already left the shop, so the sale
    // is a fact; the app asks for a recount instead of refusing it.
    await tx.q("insert into stock_moves (shop_id, product_id, delta_milli, kind, ref_id, at) values ($1,$2,$3,'sale',$4,$5)", [ctx.shopId, i.productId, -i.qtyMilli, s.id, at]);
  }
  if (s.mode === "credit" && total > 0) {
    await tx.q("insert into ledger (shop_id, customer_id, delta_paise, kind, ref_id, at) values ($1,$2,$3,'sale',$4,$5)", [ctx.shopId, s.customerId, total, s.id, at]);
  }
  return true;
}

async function applyOp(tx: Tx, ctx: Ctx, op: Op): Promise<boolean> {
  if (op.type === "sale") return recordSale(tx, ctx, op);
  if (op.type === "customer") {
    const [row] = await tx.q("insert into customers (id, shop_id, name, phone, token, created_at) values ($1,$2,$3,$4,$5,$6) on conflict (id) do nothing returning id",
      [op.id, ctx.shopId, op.name, op.phone, token(16), when(op.at)]);
    if (row) return true;
    const [mine] = await tx.q("select 1 from customers where id = $1", [op.id]);
    if (!mine) throw new UserError("This customer could not be added.");
    return false;
  }
  const [c] = await tx.q("select 1 from customers where id = $1", [op.customerId]);
  if (!c) throw new UserError("This customer is not in your shop.");
  const [row] = await tx.q(
    `insert into ledger (shop_id, customer_id, delta_paise, kind, ref_id, note, at) values ($1,$2,$3,'payment',$4,$5,$6)
     on conflict (ref_id, kind) where ref_id is not null do nothing returning id`,
    [ctx.shopId, op.customerId, -op.amountPaise, op.id, op.note, when(op.at)]);
  return Boolean(row);
}

/** Each entry is saved on its own, so one bad bill never blocks the rest. */
export async function syncOps(ctx: Ctx, ops: Op[]): Promise<OpResult[]> {
  const results: OpResult[] = [];
  for (const op of ops) {
    try {
      const fresh = await ctx.db((tx) => applyOp(tx, ctx, op));
      results.push({ id: op.id, status: fresh ? "ok" : "duplicate" });
    } catch (e) {
      const code = String((e as { code?: string }).code ?? "");
      if (e instanceof UserError) results.push({ id: op.id, status: "rejected", reason: e.message });
      else if (/^(22|23)/.test(code)) results.push({ id: op.id, status: "rejected", reason: "The details of this entry are not valid." });
      else { console.error("sync", e); results.push({ id: op.id, status: "retry" }); }
    }
  }
  return results;
}

export async function voidSale(tx: Tx, ctx: Ctx, id: string) {
  const [s] = await tx.q<{ customer_id: string | null; total_paise: number; paid_paise: number }>(
    "update sales set voided_at = now() where id = $1 and voided_at is null returning customer_id, total_paise, paid_paise", [id]);
  if (!s) throw new UserError("This bill was already cancelled.");
  await tx.q(`insert into stock_moves (shop_id, product_id, delta_milli, kind, ref_id)
    select shop_id, product_id, qty_milli, 'void', sale_id from sale_items where sale_id = $1 order by product_id`, [id]);
  if (s.customer_id && s.total_paise > s.paid_paise) {
    await tx.q("insert into ledger (shop_id, customer_id, delta_paise, kind, ref_id) values ($1,$2,$3,'void',$4)", [ctx.shopId, s.customer_id, s.paid_paise - s.total_paise, id]);
  }
}
