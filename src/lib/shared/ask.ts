/** Questions the shop can answer. The AI only picks one of these; the numbers always come from SQL. */
export const TOOLS = ["sales_total", "profit", "top_selling", "top_profit", "who_owes", "low_stock", "slow_moving", "payment_modes"] as const;
export const PERIODS = ["today", "yesterday", "week", "month", "last_month", "all"] as const;
export type Tool = (typeof TOOLS)[number];
export type Period = (typeof PERIODS)[number];
export interface Question { tool: Tool; period: Period; limit: number }

const has = (q: string, re: RegExp) => re.test(q);

/** Used when no AI key is set, or the AI fails. */
export function readQuestion(text: string): Question | null {
  const q = text.toLowerCase();
  const period: Period =
    has(q, /yesterday|\bkal\b|कल|ninna|నిన్న|nenne|ನಿನ್ನೆ/) ? "yesterday"
    : has(q, /last month|pichhle mah|पिछले मह/) ? "last_month"
    : has(q, /today|\baaj\b|आज|ee ?roju|ఈ ?రోజు|ivattu|ಇವತ್ತು|ಇಂದು/) ? "today"
    : has(q, /week|hafte|हफ्ते|vaaram|వారం|vaara|ವಾರ/) ? "week"
    : has(q, /ever|all time|overall|total till/) ? "all"
    : "month";
  const n = Number(q.match(/\b(\d{1,2})\b/)?.[1] ?? 5);
  const limit = Math.min(20, Math.max(1, n));
  const pick = (tool: Tool) => ({ tool, period, limit });
  if (has(q, /owe|udha+r|credit|baaki|baki|khata|pending|उधार|बाकी|अप्पु|appu|అప్పు|బాకీ|ಸಾಲ|ಬಾಕಿ/)) return pick("who_owes");
  if (has(q, /slow|not sell|dead|nahi bik|नहीं बिक/)) return pick("slow_moving");
  if (has(q, /stock|finish|running out|reorder|khatam|खत्म|स्टॉक|స్టాక్|ಸ್ಟಾಕ್/)) return pick("low_stock");
  if (has(q, /upi|cash|payment/)) return pick("payment_modes");
  const profit = has(q, /profit|margin|munafa|fayda|मुनाफा|फायदा|labham|లాభం|laabha|ಲಾಭ/);
  const top = has(q, /which|top|best|most|item|product|sabse|kaunsa|सबसे|कौन|ఎక్కువ|ಹೆಚ್ಚು/);
  if (profit) return pick(top ? "top_profit" : "profit");
  if (top) return pick("top_selling");
  if (has(q, /sale|sold|earn|revenue|bikri|kamai|बिक्री|कमाई|అమ్మకాలు|ಮಾರಾಟ|how much|kitna|कितना/)) return pick("sales_total");
  return null;
}
