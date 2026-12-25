/**
 * Reorder advice from daily sales.
 * Three simple methods compete on the product's own recent past and the most
 * accurate one is used. With little history that beats one fixed method.
 */
export type Method = "average_7" | "average_28" | "weekday";
export const METHODS: Method[] = ["average_7", "average_28", "weekday"];

const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

/** Predict `days` days after the history. history[last] is yesterday. */
export function predict(history: number[], days: number, method: Method): number[] {
  if (method === "average_7") return Array(days).fill(mean(history.slice(-7)));
  const recent = history.slice(-28);
  if (method === "average_28") return Array(days).fill(mean(recent));
  const level = mean(recent);
  const n = recent.length;
  return Array.from({ length: days }, (_, d) => {
    const same = recent.filter((_, i) => (n - i + d) % 7 === 0);
    // Half weight to the weekday pattern: four samples per weekday are noisy.
    return same.length ? 0.5 * level + 0.5 * mean(same) : level;
  });
}

/** Weighted absolute error over 7-day totals, using only data before each window. */
export function backtest(history: number[], method: Method, windows = 4): { error: number; actual: number } {
  let error = 0, actual = 0;
  for (let w = windows; w >= 1; w--) {
    const cut = history.length - w * 7;
    if (cut < 14) continue;
    const real = history.slice(cut, cut + 7).reduce((a, b) => a + b, 0);
    const guess = predict(history.slice(0, cut), 7, method).reduce((a, b) => a + b, 0);
    error += Math.abs(real - guess);
    actual += real;
  }
  return { error, actual };
}

export interface Advice {
  method: Method; perDay: number; daysLeft: number | null; orderMilli: number; orderInDays: number | null;
  /** Average miss on past weeks, 0.2 = 20%. Null when there is not enough history. */
  miss: number | null;
}

export function advise(history: number[], stockMilli: number, leadDays: number, cover = 7): Advice {
  const scored = METHODS.map((m) => ({ m, ...backtest(history, m) }));
  const usable = scored.filter((s) => s.actual > 0);
  const best = usable.length ? usable.reduce((a, b) => (b.error < a.error ? b : a)) : null;
  const method = best?.m ?? "average_28";
  const horizon = leadDays + cover;
  const next = predict(history, 60, method);
  const perDay = mean(next.slice(0, 7));

  const recent = history.slice(-28);
  const avg = mean(recent);
  const spread = Math.sqrt(mean(recent.map((x) => (x - avg) ** 2)));
  const safety = 1.28 * spread * Math.sqrt(Math.max(1, leadDays)); // about 90% of delivery waits
  const stock = Math.max(0, stockMilli);

  let left = stock;
  let daysLeft: number | null = null;
  for (let d = 0; d < next.length && perDay > 0; d++) {
    if (left < next[d]) { daysLeft = d; break; }
    left -= next[d];
  }
  const need = next.slice(0, horizon).reduce((a, b) => a + b, 0) + safety;
  const reorderAt = next.slice(0, leadDays).reduce((a, b) => a + b, 0) + safety;
  let orderInDays: number | null = null;
  if (perDay > 0) orderInDays = Math.max(0, Math.floor((stock - reorderAt) / perDay));
  return {
    method, perDay, daysLeft,
    orderMilli: perDay > 0 ? Math.max(0, Math.ceil((need - stock) / 1000) * 1000) : 0,
    orderInDays, miss: best ? best.error / best.actual : null,
  };
}
