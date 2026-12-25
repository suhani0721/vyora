import { buildIndex, clean, lookup, sound, type Named } from "./match";
import type { PayMode, Unit } from "./types";
import { BEFORE, CASH, CREDIT, FILLER, HUNDREDS, JOIN, NUMBERS, UNITS, UPI, WHOLE_HUNDREDS, type SpokenUnit } from "./voice-words";

export interface VoiceProduct extends Named { unit: Unit; price_paise: number }
export interface VoiceItem { productId: string; qtyMilli: number; sure: boolean }
export interface VoiceBill { items: VoiceItem[]; customerId: string | null; mode: PayMode | null; unknown: string[] }

/** Exact words first, then the same words by sound (Latin letters only). */
function dictionary<T>(source: Record<string, T>) {
  const exact = new Map(Object.entries(source).map(([k, v]) => [clean(k), v]));
  const bySound = new Map<string, T>();
  for (const [k, v] of exact) if (/^[a-z]{4,}$/.test(k) && !bySound.has(sound(k))) bySound.set(sound(k), v);
  return (w: string) => exact.get(w) ?? (/^[a-z]{4,}$/.test(w) ? bySound.get(sound(w)) : undefined);
}
const number = dictionary(NUMBERS);
const whole = dictionary(WHOLE_HUNDREDS);
const unitOf = dictionary(UNITS);
const before = dictionary(BEFORE);
const set = (s: Set<string>) => {
  const d = dictionary(Object.fromEntries([...s].map((w) => [w, true])));
  return (w: string) => d(w) === true;
};
const isHundred = set(HUNDREDS), isCredit = set(CREDIT), isUpi = set(UPI), isCash = set(CASH), isJoin = set(JOIN);
const fillers = new Set([...FILLER].map(clean));
const isFiller = (w: string) => fillers.has(w);

export function tokenize(text: string): string[] {
  return clean(text)
    .replace(/½/g, " 0.5 ").replace(/¼/g, " 0.25 ").replace(/¾/g, " 0.75 ")
    .replace(/\b1\/2\b/g, "0.5").replace(/\b1\/4\b/g, "0.25").replace(/\b3\/4\b/g, "0.75")
    .replace(/[०-९౦-౯೦-೯]/g, (d) => String((d.charCodeAt(0) - 0x966) & 0x7f).slice(-1))
    .replace(/phone\s?pe\b/g, "phonepe").replace(/\b(g|google)\s?pay\b/g, "gpay").replace(/फोन पे/g, "फोनपे")
    .replace(/(\d),(\d)/g, "$1$2")
    .replace(/₹\s*(\d+(?:\.\d+)?)/g, "$1 ₹ ")
    .replace(/(\d)([^\d.\s])/g, "$1 $2").replace(/([^\d.\s])(\d)/g, "$1 $2")
    .replace(/\.(?!\d)/g, " | ").replace(/[,;!?।\n]/g, " | ").replace(/[-_/"'()]/g, " ")
    .split(/\s+/).filter(Boolean);
}

type Found =
  | { kind: "qty"; at: number; end: number; n: number; unit: SpokenUnit | null }
  | { kind: "product"; at: number; end: number; id: string; score: number };

function readNumber(t: string[], i: number): { n: number; end: number } | null {
  const plain = (j: number): number | undefined =>
    j >= t.length ? undefined : /^\d+(\.\d+)?$/.test(t[j]) ? Number(t[j]) : (whole(t[j]) ?? number(t[j]));
  const shift = before(t[i]);
  if (shift !== undefined) {
    const next = plain(i + 1);
    if (next !== undefined && next >= 1) {
      return isHundred(t[i + 2] ?? "") ? { n: (next + shift) * 100, end: i + 3 } : { n: next + shift, end: i + 2 };
    }
  }
  let n = plain(i);
  let end = i + 1;
  if (n === undefined) {
    if (!isHundred(t[i])) return null;
    n = 100;
  } else if (isHundred(t[end] ?? "")) {
    n *= 100;
    end++;
  }
  if (n >= 20) {
    const small = plain(end);
    if (small !== undefined && Number.isInteger(small) && ((n % 100 === 0 && small < 100) || (n % 10 === 0 && n < 100 && small < 10))) {
      n += small;
      end++;
    }
  }
  // "one and a half", "two and half"
  if (n >= 1 && t[end] === "and") {
    const j = t[end + 1] === "a" ? end + 2 : end + 1;
    if (t[j] === "half" || t[j] === "quarter") return { n: n + (t[j] === "half" ? 0.5 : 0.25), end: j + 1 };
  }
  return { n, end };
}

/** "కిలోన్నర" and "kilonnara" mean one and a half kilos. */
const HALF_MORE: Record<string, SpokenUnit> = {
  kilonnara: "kg", kilonnar: "kg", "కిలోన్నర": "kg", "కిలోనర": "kg", litrunnara: "l", leetarunnara: "l", "లీటరున్నర": "l", "లీటర్నర": "l",
  arakilo: "kg", "అరకిలో": "kg", "అరకేజీ": "kg", ardhakilo: "kg", "ಅರ್ಧಕಿಲೋ": "kg", "ಅರ್ಧಕೆಜಿ": "kg", "పావుకిలో": "kg", paavukilo: "kg", pavukilo: "kg", "ಕಾಲುಕಿಲೋ": "kg",
  aralitre: "l", "అరలీటరు": "l", "అరలీటర్": "l", "ಅರ್ಧಲೀಟರ್": "l",
};
const joinedAmount = (w: string) => (/^(p|పా|ಕಾ)/.test(w) ? 0.25 : /^(ar|అర|ಅರ)/.test(w) ? 0.5 : 1.5);

function toMilli(n: number, unit: SpokenUnit | null, p: VoiceProduct): { milli: number; sure: boolean } {
  if (unit === "rupee") {
    return { milli: p.price_paise ? Math.round((n * 100 * 1000) / p.price_paise) : 1000, sure: p.unit !== "pc" };
  }
  if (unit === "dozen") return { milli: Math.round(n * 12000), sure: p.unit === "pc" };
  if (unit === "g" || unit === "ml") return { milli: Math.round(n), sure: p.unit !== "pc" };
  // "250 sugar" at a counter means grams, not 250 kilos.
  if (unit === null && p.unit !== "pc" && n >= 50) return { milli: Math.round(n), sure: false };
  const wrong = (unit === "kg" && p.unit !== "kg") || (unit === "l" && p.unit !== "l");
  return { milli: Math.round(n * 1000), sure: !wrong && !(p.unit === "pc" && !Number.isInteger(n)) };
}

export function parseVoiceBill(text: string, products: VoiceProduct[], customers: Named[]): VoiceBill {
  const t = tokenize(text);
  const index = buildIndex(products);
  const people = buildIndex(customers);
  const byId = new Map(products.map((p) => [p.id, p]));
  const found: Found[] = [];
  const unknown: string[] = [];
  let customerId: string | null = null;
  let customerScore = 0;
  let mode: PayMode | null = null;

  const isKnown = (w: string) =>
    /^\d/.test(w) || [number(w), whole(w), unitOf(w), before(w)].some((v) => v !== undefined) ||
    isHundred(w) || isJoin(w) || isCredit(w) || isUpi(w) || isCash(w);

  for (let i = 0; i < t.length; ) {
    // Longest product name that fits, so "moong dal" beats "dal".
    let product: { id: string; score: number; end: number } | null = null;
    for (let len = Math.min(3, t.length - i); len >= 1; len--) {
      const words = t.slice(i, i + len);
      if (words.includes("|") || (len > 1 && words.some((w) => isJoin(w)))) continue;
      const allKnown = words.every((w) => isKnown(w) || isFiller(w));
      const hit = lookup(index, words.join(""), allKnown ? 1 : len > 1 ? 0.84 : 0.8);
      if (!hit) continue;
      // A longer phrase must not swallow a number: "do doodh".
      if (len > 1 && hit.score < 1 && words.some((w) => isKnown(w) || isFiller(w))) continue;
      if (!product || hit.score > product.score + 0.02) product = { ...hit, end: i + len };
      if (hit.score === 1) break;
    }
    const w = t[i];
    // "dal do" can mean "add it" in Hindi, so a bare "dal" after a payment word is not lentils.
    if (product && product.end === i + 1 && /^(dal|daal|डाल)$/.test(w) && i > 0 && (isCredit(t[i - 1]) || /^(mein|me|main|में|pe|par)$/.test(t[i - 1]))) product = null;

    const person = isKnown(w) || isFiller(w) ? null : lookup(people, w, 0.8);
    if (person && (!product || person.score > product.score)) {
      if (person.score > customerScore) [customerId, customerScore] = [person.id, person.score];
      i++;
      continue;
    }
    if (product) {
      found.push({ kind: "product", at: i, end: product.end, id: product.id, score: product.score });
      i = product.end;
      continue;
    }
    const half = HALF_MORE[w];
    if (half) {
      found.push({ kind: "qty", at: i, end: i + 1, n: joinedAmount(w), unit: half });
      i++;
      continue;
    }
    const num = readNumber(t, i);
    // Hindi "do" is both "two" and "give". At the end of a phrase it means give.
    const isGive = (w === "do" || w === "दो") && (i === t.length - 1 || t[i + 1] === "|" || /^(de|dal|daal|likh|kar|दे|डाल|लिख|कर)$/.test(t[i - 1] ?? ""));
    if (num && !isGive) {
      let u = unitOf(t[num.end] ?? "") ?? null;
      let end = u ? num.end + 1 : num.end;
      // "2 packets of 500 g" is left alone, but "half a kilo" is one amount.
      if (!u && t[num.end] === "a" && unitOf(t[num.end + 1] ?? "")) [u, end] = [unitOf(t[num.end + 1])!, num.end + 2];
      found.push({ kind: "qty", at: i, end, n: num.n, unit: u });
      i = end;
      continue;
    }
    const u = unitOf(w);
    if (u && u !== "rupee" && u !== "pc") found.push({ kind: "qty", at: i, end: i + 1, n: 1, unit: u });
    else if (isCredit(w)) mode = "credit";
    else if (isUpi(w)) mode = "upi";
    else if (isCash(w)) mode = "cash";
    else if (!u && !isJoin(w) && !isFiller(w) && !isGive) unknown.push(w);
    i++;
  }

  return { items: pair(found, t, byId), customerId, mode, unknown };
}

/** Give each product the nearest quantity, in order, without crossing pairs. */
function pair(found: Found[], t: string[], byId: Map<string, VoiceProduct>): VoiceItem[] {
  const ps = found.filter((f) => f.kind === "product");
  const qs = found.filter((f) => f.kind === "qty");
  // Speakers keep one order, so count which side quantities usually sit on.
  let left = 0;
  found.forEach((f, i) => {
    if (f.kind !== "product") return;
    if (found[i - 1]?.kind === "qty" && found[i - 1].end === f.at) left++;
    if (found[i + 1]?.kind === "qty" && found[i + 1].at === f.end) left--;
  });
  const cost = (p: Found, q: Found) => {
    const isBefore = q.end <= p.at;
    const gap = isBefore ? t.slice(q.end, p.at) : t.slice(p.end, q.at);
    const joins = gap.filter((w) => isJoin(w)).length;
    return gap.length - joins + joins * 4 + (isBefore === left >= 0 ? 0 : 0.6);
  };
  const SKIP_P = 5, SKIP_Q = 5;
  const best: { c: number; from: "p" | "q" | "m" | "" }[][] = [];
  for (let i = 0; i <= ps.length; i++) {
    best[i] = [];
    for (let j = 0; j <= qs.length; j++) {
      const options: { c: number; from: "p" | "q" | "m" | "" }[] = i + j === 0 ? [{ c: 0, from: "" }] : [];
      if (i && j) options.push({ c: best[i - 1][j - 1].c + cost(ps[i - 1], qs[j - 1]), from: "m" });
      if (i) options.push({ c: best[i - 1][j].c + SKIP_P, from: "p" });
      if (j) options.push({ c: best[i][j - 1].c + SKIP_Q, from: "q" });
      best[i][j] = options.reduce((a, b) => (b.c < a.c ? b : a));
    }
  }
  const items: VoiceItem[] = [];
  let i = ps.length, j = qs.length;
  while (i || j) {
    const { from } = best[i][j];
    if (from === "q") { j--; continue; }
    const p = ps[i - 1] as Extract<Found, { kind: "product" }>;
    const product = byId.get(p.id)!;
    if (from === "m") {
      const q = qs[j - 1] as Extract<Found, { kind: "qty" }>;
      const { milli, sure } = toMilli(q.n, q.unit, product);
      items.unshift({ productId: p.id, qtyMilli: Math.max(1, milli), sure: sure && p.score >= 0.88 });
      j--;
    } else items.unshift({ productId: p.id, qtyMilli: 1000, sure: product.unit === "pc" && p.score >= 0.88 });
    i--;
  }
  // Same product said twice becomes one line.
  const merged = new Map<string, VoiceItem>();
  for (const it of items) {
    const old = merged.get(it.productId);
    if (old) { old.qtyMilli += it.qtyMilli; old.sure = false; } else merged.set(it.productId, it);
  }
  return [...merged.values()];
}
