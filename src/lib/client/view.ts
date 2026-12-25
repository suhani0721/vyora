import { lineTotal } from "../shared/money";
import type { Op, Snapshot } from "../shared/types";

/** The shop as this phone should show it: last copy from the server plus entries still waiting to sync. */
export function applyOp(s: Snapshot, op: Op): Snapshot {
  if (op.type === "customer") {
    if (s.customers.some((c) => c.id === op.id)) return s;
    return { ...s, customers: [...s.customers, { id: op.id, name: op.name, phone: op.phone, balance_paise: 0 }].sort((a, b) => a.name.localeCompare(b.name)) };
  }
  const owe = (id: string | null, delta: number) => s.customers.map((c) => (c.id === id ? { ...c, balance_paise: c.balance_paise + delta } : c));
  if (op.type === "payment") return { ...s, customers: owe(op.customerId, -op.amountPaise) };
  const sold = new Map(op.items.map((i) => [i.productId, i.qtyMilli]));
  const total = op.items.reduce((n, i) => n + lineTotal(i.qtyMilli, i.pricePaise), 0);
  return {
    ...s,
    products: s.products.map((p) => (sold.has(p.id) ? { ...p, stock_milli: p.stock_milli - sold.get(p.id)! } : p)),
    customers: op.mode === "credit" ? owe(op.customerId, total) : s.customers,
  };
}
export const withPending = (s: Snapshot, ops: Op[]) => ops.reduce(applyOp, s);
