import type { Unit } from "./types";

const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function rupees(paise: number): string {
  const p = Math.abs(Math.round(paise));
  return `${paise < 0 ? "−" : ""}₹${(p % 100 ? exact : whole).format(p / 100)}`;
}
export const lineTotal = (qtyMilli: number, pricePaise: number) => Math.round((qtyMilli * pricePaise) / 1000);
export const unitLabel: Record<Unit, string> = { kg: "kg", l: "litre", pc: "pc" };

export function qty(milli: number, unit: Unit): string {
  const abs = Math.abs(milli);
  if (unit !== "pc" && abs > 0 && abs < 1000) return `${milli} ${unit === "kg" ? "g" : "ml"}`;
  return `${+(milli / 1000).toFixed(3)} ${unit === "l" ? "L" : unit}`;
}
/** "12.5" -> 1250. Returns null for anything that is not a plain positive number. */
export function toPaise(text: string): number | null {
  const n = Number(text.replace(/[₹,\s]/g, ""));
  return text.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.round(n * 100) : null;
}
export function toMilli(text: string): number | null {
  const n = Number(text.replace(/[,\s]/g, ""));
  return text.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 1_000_000 ? Math.round(n * 1000) : null;
}
