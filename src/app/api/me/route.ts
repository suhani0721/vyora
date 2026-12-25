import { currentUser } from "@/lib/server/auth";
import { systemTx } from "@/lib/server/db";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ user: null, shops: [] });
  const shops = await systemTx((tx) => tx.q("select s.id, s.name, m.role from members m join shops s on s.id = m.shop_id where m.user_id = $1 order by s.created_at", [user.id]));
  return Response.json({ user, shops });
}
