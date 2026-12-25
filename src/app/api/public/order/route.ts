import { z } from "zod";
import { limit, UserError } from "@/lib/server/auth";
import { shopTx, systemTx } from "@/lib/server/db";
import { placeOrder } from "@/lib/server/demo";
import { clientIp, handle } from "@/lib/server/http";

const Order = z.object({
  slug: z.string().max(60), id: z.uuid(), name: z.string().trim().min(1).max(60),
  phone: z.string().trim().regex(/^[+\d][\d\s-]{8,15}$/, "enter a valid number"), note: z.string().trim().max(200),
  items: z.array(z.object({ productId: z.uuid(), qtyMilli: z.number().int().min(1).max(100_000) })).min(1).max(40),
});

export function POST(req: Request) {
  return handle(req, async (body) => {
    const o = Order.parse(body);
    await limit(`order:${clientIp(req)}`, 10, 3600);
    const [shop] = await systemTx((tx) => tx.q<{ id: string }>("select id from shops where slug = $1 and online_orders", [o.slug]));
    if (!shop) throw new UserError("This shop is not taking online orders now.", 404);
    const token = await shopTx(shop.id, (tx) => placeOrder(tx, shop.id, o));
    if (!token) throw new UserError("An item in your order just went out of stock. Please refresh the page.", 409);
    return { token };
  });
}
