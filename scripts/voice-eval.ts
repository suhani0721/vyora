/** Scores the offline voice parser on sentences written without seeing it. Run: npm run eval:voice */
import { readFileSync } from "node:fs";
import { CATALOGUE, SAMPLE_CUSTOMERS } from "../src/lib/shared/catalogue";
import { parseVoiceBill } from "../src/lib/shared/voice";

interface Row { lang: string; text: string; items: { name: string; qtyMilli: number }[]; customer: string | null; mode: string | null }
const rows: Row[] = JSON.parse(readFileSync(new URL("../tests/voice-heldout.json", import.meta.url), "utf8"));
const products = CATALOGUE.map((p) => ({ id: p.name, name: p.name, aliases: p.aliases, unit: p.unit, price_paise: p.price * 100 }));
const customers = SAMPLE_CUSTOMERS.map((n) => ({ id: n, name: n }));
const key = (i: { name: string; qtyMilli: number }) => `${i.name}=${i.qtyMilli}`;

const stats: Record<string, { n: number; whole: number; items: number; hit: number; extra: number; customer: number; mode: number; silent: number }> = {};
for (const r of rows) {
  const out = parseVoiceBill(r.text, products, customers);
  const got = out.items.map((i) => key({ name: i.productId, qtyMilli: i.qtyMilli }));
  const want = r.items.map(key);
  const hit = want.filter((w) => got.includes(w)).length;
  const c = out.customerId === r.customer, m = out.mode === r.mode;
  const whole = hit === want.length && got.length === want.length && c && m;
  for (const k of [r.lang, "all"]) {
    const s = (stats[k] ??= { n: 0, whole: 0, items: 0, hit: 0, extra: 0, customer: 0, mode: 0, silent: 0 });
    s.n++; s.whole += +whole; s.items += want.length; s.hit += hit; s.extra += got.length - hit; s.customer += +c; s.mode += +m;
    // Wrong with no warning on screen: the kind of mistake that costs a shop money.
    s.silent += +(!whole && out.unknown.length === 0 && out.items.every((i) => i.sure));
  }
  if (process.argv.includes("--show") && !whole) console.log(`[${r.lang}] ${r.text}\n   want ${want} ${r.customer} ${r.mode}\n   got  ${got} ${out.customerId} ${out.mode} unknown=${out.unknown}`);
}
const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(1)}%`;
console.table(Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, {
  bills: s.n, "whole bill right": pct(s.whole, s.n), "items right": pct(s.hit, s.items), "extra items": s.extra,
  customer: pct(s.customer, s.n), payment: pct(s.mode, s.n), "wrong without warning": s.silent,
}])));
