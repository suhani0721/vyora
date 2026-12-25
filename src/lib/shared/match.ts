/** Name matching that forgives spelling: "chaawal" finds "chawal". */

const LATIN: [RegExp, string][] = [
  [/([a-z])\1+/g, "$1"], [/ph/g, "f"], [/([bdgkt])h/g, "$1"], [/ch+h?/g, "c"], [/sh/g, "s"],
  [/w/g, "v"], [/z/g, "j"], [/q/g, "k"], [/ei|ey/g, "e"], [/ou/g, "o"],
];

export function clean(text: string): string {
  return text
    .toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/\u093c/g, "").replace(/\u0901/g, "\u0902");
}
/** Rough sound of a word, so different romanised spellings meet. */
export function sound(text: string): string {
  let s = clean(text).replace(/ee/g, "i").replace(/oo/g, "u");
  for (const [re, to] of LATIN) s = s.replace(re, to);
  return s;
}

// Indian scripts share one layout in Unicode, so one table reads them all.
const CONS = "k kh g gh n c ch j jh n t th d dh n t th d dh n n p ph b bh m y r r l l l v s s s h".split(" ");
const VOWEL: Record<number, string> = {
  5: "a", 6: "a", 7: "i", 8: "i", 9: "u", 10: "u", 11: "ri", 14: "e", 15: "e", 16: "ai", 18: "o", 19: "o", 20: "au",
  0x3e: "a", 0x3f: "i", 0x40: "i", 0x41: "u", 0x42: "u", 0x43: "ri", 0x46: "e", 0x47: "e", 0x48: "ai", 0x4a: "o", 0x4b: "o", 0x4c: "au",
};
/** "రమేష్" -> "ramesh", so names typed in English match speech in any script. */
export function toLatin(text: string): string {
  let out = "", pending = false;
  for (const ch of clean(text)) {
    const code = ch.charCodeAt(0);
    if (code < 0x900 || code > 0xd7f) { out += ch; pending = false; continue; }
    const o = code & 0x7f;
    if (o >= 0x15 && o <= 0x39) { if (pending) out += "a"; out += CONS[o - 0x15]; pending = true; }
    else if (o === 0x4d) pending = false;
    else if (o === 2) { out += (pending ? "a" : "") + "n"; pending = false; }
    else if (VOWEL[o]) { out += (pending && o < 0x3e ? "a" : "") + VOWEL[o]; pending = false; }
  }
  return out;
}

export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const longest = Math.max(a.length, b.length);
  if (longest === 0 || Math.abs(a.length - b.length) > longest * 0.4) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return 1 - prev[b.length] / longest;
}

const GENERIC = new Set(["biscuit", "soap", "packet", "powder", "seeds", "sachet", "tata", "plus", "good", "chips", "clinic", "excel"]);
const squash = (s: string) => sound(s).replace(/[^\p{L}\p{M}\p{N}]/gu, "");

export interface Named { id: string; name: string; aliases?: string }
export interface NameIndex { keys: { id: string; key: string; weight: number }[] }

export function buildIndex(things: Named[]): NameIndex {
  const keys: NameIndex["keys"] = [];
  const wordOwners = new Map<string, Set<string>>();
  for (const t of things) {
    for (const phrase of [t.name, ...(t.aliases ?? "").split(",")]) {
      const key = squash(phrase);
      if (key) keys.push({ id: t.id, key, weight: 1 });
    }
    for (const w of clean(t.name).split(/[^\p{L}\p{M}\p{N}]+/u)) {
      if (w.length < 4 || GENERIC.has(w)) continue;
      const k = squash(w);
      if (!wordOwners.has(k)) wordOwners.set(k, new Set());
      wordOwners.get(k)!.add(t.id);
    }
  }
  // One word of a longer name is enough when only one product uses it.
  for (const [key, ids] of wordOwners) if (ids.size === 1) keys.push({ id: [...ids][0], key, weight: 0.95 });
  return { keys };
}

export function lookup(index: NameIndex, phrase: string, min = 0.8): { id: string; score: number } | null {
  const q = squash(phrase);
  if (q.length < 2) return null;
  const latin = /[\u0900-\u0d7f]/.test(q) ? squash(toLatin(phrase)) : null;
  let best: { id: string; score: number } | null = null;
  for (const k of index.keys) {
    let s = 0;
    if (k.key === q) s = 1;
    else if (q.length >= 4 && k.key.length >= 4) {
      s = similarity(q, k.key);
      // Case endings are glued on: "rameshki", "లక్ష్మికి", "ರಮೇಶ್ಗೆ".
      if (q.startsWith(k.key) && q.length - k.key.length <= 4) s = Math.max(s, 0.9);
    }
    if (s < 0.9 && latin && latin.length >= 4 && /^[a-z]/.test(k.key) && k.key.length >= 4) {
      const heard = latin.startsWith(k.key) && latin.length - k.key.length <= 3 ? 0.9 : similarity(latin, k.key);
      if (heard >= 0.8) s = Math.max(s, heard);
    }
    s *= k.weight;
    if (s >= min && (!best || s > best.score)) best = { id: k.id, score: s };
  }
  return best;
}
