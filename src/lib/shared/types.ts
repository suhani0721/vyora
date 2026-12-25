export type Unit = "kg" | "l" | "pc";
export type PayMode = "cash" | "upi" | "credit";
export type Role = "owner" | "staff";

export interface Product {
  id: string; name: string; aliases: string; category: string; unit: Unit;
  price_paise: number; cost_paise?: number; low_milli: number; lead_days: number; cover_days: number;
  expires_on: string | null; stock_milli: number; online: boolean;
}
export interface Customer { id: string; name: string; phone: string; balance_paise: number; token?: string }
export interface Snapshot {
  shop: { id: string; name: string; slug: string; phone: string; city: string; online_orders: boolean; is_demo: boolean };
  role: Role; userId: string; userName: string; ai: boolean;
  products: Product[]; customers: Customer[]; at: string;
}

export interface SaleItemInput { productId: string; qtyMilli: number; pricePaise: number }
/** Things a phone can record with no internet. `id` is made on the phone, so sending twice is safe. */
export type Op =
  | { type: "customer"; id: string; at: string; name: string; phone: string }
  | { type: "sale"; id: string; at: string; customerId: string | null; mode: PayMode; source: "manual" | "voice"; items: SaleItemInput[] }
  | { type: "payment"; id: string; at: string; customerId: string; amountPaise: number; note: string };
export interface OpResult { id: string; status: "ok" | "duplicate" | "rejected" | "retry"; reason?: string }
