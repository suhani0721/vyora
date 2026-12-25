"use client";
import { useState } from "react";
import { CATALOGUE, SAMPLE_CUSTOMERS } from "@/lib/shared/catalogue";
import { lineTotal, qty, rupees } from "@/lib/shared/money";
import { parseVoiceBill } from "@/lib/shared/voice";

const products = CATALOGUE.map((p) => ({ id: p.name, name: p.name, aliases: p.aliases, unit: p.unit, price_paise: p.price * 100 }));
const byName = new Map(products.map((p) => [p.id, p]));
const customers = SAMPLE_CUSTOMERS.map((n) => ({ id: n, name: n }));
const SAY = {
  Hinglish: "do kilo chawal, ek Parle-G, Ramesh ke khaate mein",
  తెలుగు: "రమేష్ ఖాతాలో రెండు కిలోల బియ్యం, అర కిలో చక్కెర",
  हिन्दी: "दो किलो चावल और आधा किलो चीनी, UPI",
  ಕನ್ನಡ: "ಎರಡು ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ಅರ್ಧ ಕೆಜಿ ಸಕ್ಕರೆ",
  English: "one and a half kg onion, half dozen eggs, cash",
};

/** The app's real bill reader, running in the visitor's browser. */
export function TryVoice() {
  const [text, setText] = useState(SAY.Hinglish);
  const bill = parseVoiceBill(text, products, customers);
  const rows = bill.items.map((i) => { const p = byName.get(i.productId)!; return { p, i, t: lineTotal(i.qtyMilli, p.price_paise) }; });
  return (
    <div className="book">
      <label>What the shopkeeper says<textarea id="try" rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <div className="chips">{Object.entries(SAY).map(([k, v]) => <button key={k} aria-pressed={text === v} onClick={() => setText(v)}>{k}</button>)}</div>
      <table aria-label="Bill"><tbody>
        {rows.map(({ p, i, t }) => <tr key={p.id}><td>{p.name}</td><td className="r num">{qty(i.qtyMilli, p.unit)}</td><td className="r num">{rupees(t)}</td></tr>)}
        {!rows.length && <tr><td>No items found yet. Try rice, sugar, milk or eggs.</td></tr>}
      </tbody></table>
      <div className="row between"><span>{bill.customerId ? `${bill.customerId}${bill.mode === "credit" ? "'s khata" : ""}` : bill.mode ? { cash: "Paid in cash", upi: "Paid by UPI", credit: "On credit" }[bill.mode] : "Total"}</span><span className="big num">{rupees(rows.reduce((s, r) => s + r.t, 0))}</span></div>
      {bill.unknown.length > 0 && <small>Not understood: {bill.unknown.join(", ")}</small>}
    </div>
  );
}
