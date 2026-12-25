import { advise, type Advice } from "../shared/forecast";
import type { Period, Question } from "../shared/ask";
import { qty, rupees } from "../shared/money";
import type { Unit } from "../shared/types";
import type { Tx } from "./db";

const DAY = "(s.sold_at at time zone 'Asia/Kolkata')::date";
const TODAY = "(now() at time zone 'Asia/Kolkata')::date";
const RANGE: Record<Period, string> = {
  today: `${DAY} = ${TODAY}`,
  yesterday: `${DAY} = ${TODAY} - 1`,
  week: `${DAY} > ${TODAY} - 7`,
  month: `${DAY} > ${TODAY} - 30`,
  last_month: `${DAY} >= date_trunc('month', ${TODAY})::date - interval '1 month' and ${DAY} < date_trunc('month', ${TODAY})::date`,
  all: "true",
};
const LABEL: Record<Period, string> = { today: "today", yesterday: "yesterday", week: "in the last 7 days", month: "in the last 30 days", last_month: "last month", all: "so far" };
const live = (p: Period) => `s.voided_at is null and ${RANGE[p]}`;

export interface Answer { headline: string; rows: { label: string; value: string }[]; note?: string }

export async function answer(tx: Tx, { tool, period, limit }: Question): Promise<Answer> {
  const when = LABEL[period];
  switch (tool) {
    case "sales_total": {
      const [r] = await tx.q<{ n: number; t: number; c: number }>(`select count(*)::int n, coalesce(sum(total_paise),0)::float8 t, coalesce(sum(total_paise-paid_paise),0)::float8 c from sales s where ${live(period)}`);
      return { headline: `You sold ${rupees(r.t)} ${when}.`, rows: [{ label: "Bills", value: String(r.n) }, { label: "Average bill", value: rupees(r.n ? r.t / r.n : 0) }, { label: "Given on credit", value: rupees(r.c) }] };
    }
    case "profit": {
      const [r] = await tx.q<{ t: number; c: number }>(`select coalesce(sum(line_paise),0)::float8 t, coalesce(sum(qty_milli::float8*cost_paise/1000),0)::float8 c from sale_items i join sales s on s.id=i.sale_id where ${live(period)}`);
      return { headline: `Your profit on goods was ${rupees(Math.round(r.t - r.c))} ${when}.`, rows: [{ label: "Sales", value: rupees(r.t) }, { label: "Cost of those goods", value: rupees(Math.round(r.c)) }, { label: "Margin", value: r.t ? `${((100 * (r.t - r.c)) / r.t).toFixed(1)}%` : "0%" }], note: "Before rent, salaries and electricity." };
    }
    case "top_profit":
    case "top_selling": {
      const by = tool === "top_profit" ? "p" : "t";
      const rows = await tx.q<{ name: string; unit: Unit; q: number; t: number; p: number }>(
        `select max(i.name) as name, max(i.unit) unit, sum(i.qty_milli)::float8 q, sum(i.line_paise)::float8 t, (sum(i.line_paise)-sum(i.qty_milli::float8*i.cost_paise/1000))::float8 p
         from sale_items i join sales s on s.id=i.sale_id where ${live(period)} group by i.product_id order by ${by} desc limit $1`, [limit]);
      if (!rows.length) return { headline: `No sales ${when}.`, rows: [] };
      return tool === "top_profit"
        ? { headline: `${rows[0].name} made the most profit ${when}: ${rupees(Math.round(rows[0].p))}.`, rows: rows.map((r) => ({ label: r.name, value: `${rupees(Math.round(r.p))} profit on ${rupees(r.t)}` })) }
        : { headline: `${rows[0].name} earned the most ${when}: ${rupees(rows[0].t)}.`, rows: rows.map((r) => ({ label: r.name, value: `${rupees(r.t)} (${qty(r.q, r.unit)})` })) };
    }
    case "who_owes": {
      const rows = await tx.q<{ name: string; balance_paise: number }>("select name, balance_paise from customers where balance_paise > 0 order by balance_paise desc limit $1", [limit]);
      const [all] = await tx.q<{ t: number; n: number }>("select coalesce(sum(balance_paise),0)::float8 t, count(*)::int n from customers where balance_paise > 0");
      return { headline: all.n ? `${all.n} customer${all.n > 1 ? "s owe" : " owes"} you ${rupees(all.t)} in total.` : "Nobody owes you money.", rows: rows.map((r) => ({ label: r.name, value: rupees(r.balance_paise) })) };
    }
    case "low_stock": {
      const rows = await tx.q<{ name: string; unit: Unit; stock_milli: number }>("select name, unit, stock_milli from products where active and stock_milli <= low_milli order by stock_milli::float8 / greatest(low_milli,1) limit $1", [Math.max(limit, 10)]);
      return { headline: rows.length ? `${rows.length} item${rows.length > 1 ? "s are" : " is"} low on stock.` : "Nothing is low on stock.", rows: rows.map((r) => ({ label: r.name, value: `${qty(r.stock_milli, r.unit)} left` })) };
    }
    case "slow_moving": {
      const rows = await tx.q<{ name: string; unit: Unit; stock_milli: number; v: number; q: number }>(
        `select p.name, p.unit, p.stock_milli, (p.stock_milli::float8*p.cost_paise/1000)::float8 v, coalesce(x.q,0)::float8 q from products p
         left join (select i.product_id, sum(i.qty_milli) q from sale_items i join sales s on s.id=i.sale_id where ${live("month")} group by 1) x on x.product_id=p.id
         where p.active and p.stock_milli > 0 order by coalesce(x.q,0)::float8/p.stock_milli, v desc limit $1`, [limit]);
      return { headline: "These items are selling slowest for the stock you hold.", rows: rows.map((r) => ({ label: r.name, value: `${qty(r.stock_milli, r.unit)} in stock (${rupees(Math.round(r.v))}), ${qty(r.q, r.unit)} sold in 30 days` })) };
    }
    case "payment_modes": {
      const rows = await tx.q<{ mode: string; n: number; t: number }>(`select mode, count(*)::int n, sum(total_paise)::float8 t from sales s where ${live(period)} group by mode order by t desc`);
      const names: Record<string, string> = { cash: "Cash", upi: "UPI", credit: "Credit" };
      return { headline: rows.length ? `${names[rows[0].mode]} was used most ${when}.` : `No sales ${when}.`, rows: rows.map((r) => ({ label: names[r.mode], value: `${rupees(r.t)} in ${r.n} bills` })) };
    }
  }
}

export async function dashboard(tx: Tx) {
  const days = await tx.q<{ day: string; sales: number; profit: number; bills: number }>(
    `select to_char(d, 'YYYY-MM-DD') "day", coalesce(x.t,0)::float8 sales, coalesce(x.p,0)::float8 profit, coalesce(x.n,0)::int bills
     from generate_series(${TODAY} - 13, ${TODAY}, interval '1 day') d
     left join (select ${DAY} dd, sum(i.line_paise) t, sum(i.line_paise)-sum(i.qty_milli::float8*i.cost_paise/1000) p, count(distinct s.id) n
       from sales s join sale_items i on i.sale_id=s.id where s.voided_at is null and ${DAY} >= ${TODAY} - 13 group by 1) x on x.dd = d::date order by d`);
  const [owed] = await tx.q<{ t: number }>("select coalesce(sum(balance_paise),0)::float8 t from customers where balance_paise > 0");
  const [stock] = await tx.q<{ v: number }>("select coalesce(sum(greatest(stock_milli,0)::float8*cost_paise/1000),0)::float8 v from products where active");
  return { days, owedPaise: owed.t, stockPaise: Math.round(stock.v) };
}

export interface Reorder extends Advice { id: string; name: string; unit: Unit; stock_milli: number; cost_paise: number }
export async function reorderPlan(tx: Tx): Promise<Reorder[]> {
  const products = await tx.q<{ id: string; name: string; unit: Unit; stock_milli: number; cost_paise: number; lead_days: number; cover_days: number; age: number }>(
    `select p.id, p.name, p.unit, p.stock_milli, p.cost_paise, p.lead_days, p.cover_days,
       least(84, coalesce(${TODAY} - (select min((m.at at time zone 'Asia/Kolkata')::date) from stock_moves m where m.product_id = p.id), 0))::int age
     from products p where p.active`);
  const sold = await tx.q<{ product_id: string; ago: number; q: number }>(
    `select i.product_id, (${TODAY} - ${DAY})::int ago, sum(i.qty_milli)::float8 q from sale_items i join sales s on s.id=i.sale_id
     where s.voided_at is null and ${DAY} between ${TODAY} - 84 and ${TODAY} - 1 group by 1, 2`);
  const byProduct = new Map<string, Map<number, number>>();
  for (const r of sold) {
    if (!byProduct.has(r.product_id)) byProduct.set(r.product_id, new Map());
    byProduct.get(r.product_id)!.set(r.ago, r.q);
  }
  return products.map((p) => {
    const past = byProduct.get(p.id);
    const span = Math.max(p.age, ...(past ? past.keys() : [0]));
    const history = Array.from({ length: span }, (_, i) => past?.get(span - i) ?? 0);
    return { id: p.id, name: p.name, unit: p.unit, stock_milli: p.stock_milli, cost_paise: p.cost_paise, ...advise(history, p.stock_milli, p.lead_days, p.cover_days) };
  }).filter((r) => r.perDay > 0).sort((a, b) => (a.orderInDays ?? 99) - (b.orderInDays ?? 99) || b.perDay * b.cost_paise - a.perDay * a.cost_paise);
}
