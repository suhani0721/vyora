import { expect, it } from "vitest";
import { advise, backtest, predict } from "@/lib/shared/forecast";

it("steady sales give a steady forecast and a clear order", () => {
  const a = advise(Array(56).fill(2000), 6000, 2);
  expect(a.perDay).toBe(2000);
  expect(a.daysLeft).toBe(3);
  expect(a.orderMilli).toBe(12000); // 9 days of need minus 3 in stock
  expect(a.orderInDays).toBe(1);
  expect(a.miss).toBe(0);
});
it("finds a weekend pattern", () => {
  const h = Array.from({ length: 56 }, (_, i) => (i % 7 === 6 ? 7000 : 1000));
  const next = predict(h, 7, "weekday");
  expect(next[6]).toBeGreaterThan(next[0] * 2);
});
it("never looks at the days it is tested on", () => {
  const h = [...Array(28).fill(1000), ...Array(7).fill(9000)];
  expect(backtest(h, "average_7", 1).error).toBe(56000);
});
it("no sales means no order", () => {
  expect(advise(Array(30).fill(0), 0, 2)).toMatchObject({ orderMilli: 0, daysLeft: null, miss: null });
  expect(advise([], 5000, 2).orderMilli).toBe(0);
});
it("milk set to last one day is not ordered for a week", () => {
  expect(advise(Array(56).fill(10000), 0, 1, 1).orderMilli).toBe(20000);
});
