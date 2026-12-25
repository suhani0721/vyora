"use client";
import { useCallback, useEffect, useState } from "react";
import { messageOf } from "@/lib/client/api";
import { act, syncNow } from "@/lib/client/store";
import { qty, rupees } from "@/lib/shared/money";
import type { Unit } from "@/lib/shared/types";
import { when } from "./KhataView";
import { Dialog, Form } from "./ui";

interface Reorder { id: string; name: string; unit: Unit; stock_milli: number; cost_paise: number; perDay: number; daysLeft: number | null; orderMilli: number; orderInDays: number | null; miss: number | null }
interface Report { days: { day: string; sales: number; profit: number; bills: number }[]; owedPaise: number; stockPaise: number; reorder: Reorder[] }
interface Answer { headline: string; rows: { label: string; value: string }[]; note?: string }
interface Sale { id: string; total_paise: number; mode: string; source: string; sold_at: string; voided_at: string | null; customer: string | null; items: string }
const EXAMPLES = ["Which items made the most profit this month?", "Who owes me money?", "What is selling slowly?", "Is hafte kitni bikri hui?"];

export function ReportView({ demo }: { demo: boolean }) {
  const [r, setR] = useState<Report | null>(null), [sales, setSales] = useState<Sale[]>([]), [error, setError] = useState("");
  const [question, setQuestion] = useState(""), [answer, setAnswer] = useState<Answer | null>(null), [cancel, setCancel] = useState<Sale | null>(null), [all, setAll] = useState(false);
  const load = useCallback(() => Promise.all([act<Report>("report"), act<{ sales: Sale[] }>("sales")]).then(([a, b]) => { setR(a); setSales(b.sales); setError(""); }, (e) => setError(messageOf(e))), []);
  useEffect(() => { void load(); }, [load]);
  if (!r) return <p className="soft">{error || "Adding up your numbers"}</p>;
  const today = r.days.at(-1)!, week = r.days.slice(-7), top = Math.max(1, ...r.days.map((d) => d.sales));
  const sum = (k: "sales" | "profit" | "bills") => week.reduce((s, d) => s + d[k], 0);
  const urgent = r.reorder.filter((x) => x.orderMilli > 0 && (x.orderInDays ?? 99) <= 1);
  const shown = all ? r.reorder.filter((x) => x.orderMilli > 0) : urgent;
  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="stack">
        <h1>{rupees(sum("sales"))} sold in the last 7 days</h1>
        {demo && <p className="soft">This is a demo shop. Its sales are invented sample data.</p>}
        <div className="facts">
          <div><b className="num">{rupees(today.sales)}</b><small>sold today, {today.bills} bills</small></div>
          <div><b className="num">{rupees(Math.round(sum("profit")))}</b><small>profit on goods, 7 days</small></div>
          <div><b className="num">{rupees(r.owedPaise)}</b><small>customers owe you</small></div>
          <div><b className="num">{rupees(r.stockPaise)}</b><small>stock at cost price</small></div>
        </div>
        <div className="bars" role="img" aria-label={`Sales for 14 days. ${r.days.map((d) => `${d.day}: ${rupees(d.sales)}`).join(", ")}`}>{r.days.map((d, i) => <div key={d.day} title={`${rupees(d.sales)}, ${d.bills} bills`}><i className={i === 13 ? "now" : ""} style={{ height: `${(100 * d.sales) / top}%` }} /><small>{new Date(`${d.day}T12:00`).toLocaleDateString("en-IN", { day: "numeric" })}</small></div>)}</div>
        <small>Daily sales for the last 14 days. The highest day was {rupees(top)}. Today is in yellow.</small>
      </section>

      <section className="stack">
        <h2>Ask your shop</h2>
        <Form label="Ask" className="row" submit={async () => setAnswer(await act<Answer>("ask", { question }))}><input id="ask" className="grow" style={{ width: 200 }} aria-label="Your question" placeholder="Which items made the most profit?" required minLength={2} maxLength={300} value={question} onChange={(e) => setQuestion(e.target.value)} /></Form>
        <div className="chips">{EXAMPLES.map((x) => <button key={x} onClick={() => setQuestion(x)}>{x}</button>)}</div>
        {answer && <div className="stack" data-testid="answer" style={{ gap: 8 }}><p><b>{answer.headline}</b></p>{answer.rows.length > 0 && <table><tbody>{answer.rows.map((x) => <tr key={x.label}><td>{x.label}</td><td className="r">{x.value}</td></tr>)}</tbody></table>}{answer.note && <p className="soft">{answer.note}</p>}</div>}
      </section>

      <section className="stack">
        <div className="row between"><h2>{urgent.length ? `Order these ${urgent.length} items by tomorrow` : "Nothing needs ordering by tomorrow"}</h2><button className="btn plain" onClick={() => setAll(!all)}>{all ? "Show urgent only" : "Show all"}</button></div>
        {shown.length > 0 && <div className="scroll"><table><thead><tr><th>Item</th><th className="r">In stock</th><th className="r">Runs out</th><th className="r">Order</th></tr></thead><tbody>{shown.map((x) => <tr key={x.id}><td>{x.name}<br /><small>sells {qty(Math.round(x.perDay / 10) * 10, x.unit)} a day{x.miss !== null && `, usually off by ${Math.round(x.miss * 100)}%`}</small></td><td className="r num">{qty(x.stock_milli, x.unit)}</td><td className="r num">{x.daysLeft === null ? "Not soon" : x.daysLeft === 0 ? "Today" : `${x.daysLeft} day${x.daysLeft > 1 ? "s" : ""}`}</td><td className="r num"><b>{qty(x.orderMilli, x.unit)}</b><br /><small>{rupees(Math.round((x.orderMilli * x.cost_paise) / 1000))}</small></td></tr>)}</tbody></table></div>}
        <p className="soft">Each order covers the delivery wait plus the days you set for that item, with a little extra for busy days. &ldquo;Usually off by&rdquo; is how wrong the prediction was on your own past weeks.</p>
      </section>

      <section className="stack">
        <h2>Recent bills</h2>
        <ul className="list">{sales.slice(0, 25).map((s) => <li key={s.id} className="row between" style={{ padding: "10px 0", flexWrap: "nowrap" }}><div className="grow"><span style={s.voided_at ? { textDecoration: "line-through" } : undefined}>{s.items}</span><br /><small>{when(s.sold_at)}, {s.mode === "upi" ? "UPI" : s.mode}{s.customer && `, ${s.customer}`}{s.source === "voice" && ", by voice"}{s.source === "order" && ", online order"}</small></div><b className="num">{rupees(s.total_paise)}</b>{s.voided_at ? <small>Cancelled</small> : <button className="btn plain" onClick={() => setCancel(s)}>Cancel</button>}</li>)}</ul>
        {!sales.length && <p className="soft">No bills yet.</p>}
      </section>
      {cancel && <Dialog title="Cancel this bill?" onClose={() => setCancel(null)}><p>{cancel.items}</p><p>The items go back into stock{cancel.mode === "credit" && ` and ${rupees(cancel.total_paise)} comes off ${cancel.customer}'s khata`}. This can&apos;t be undone.</p><Form label={`Cancel the ${rupees(cancel.total_paise)} bill`} submit={async () => { await act("voidSale", { id: cancel.id }); setCancel(null); await Promise.all([load(), syncNow()]); }} /></Dialog>}
    </div>
  );
}
