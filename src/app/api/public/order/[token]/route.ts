import { systemTx } from "@/lib/server/db";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [o] = await systemTx((tx) => tx.q("select status from orders where token = $1", [token]));
  return o ? Response.json(o, { headers: { "Cache-Control": "no-store" } }) : Response.json({ error: "Not found" }, { status: 404 });
}
