import { z } from "zod";
import { actions } from "@/lib/server/actions";
import { requireUser, shopContext, UserError } from "@/lib/server/auth";
import { handle } from "@/lib/server/http";

export const maxDuration = 60;

/** Every shop request passes here: logged in, member of this shop, right role, valid input. */
export async function POST(req: Request, { params }: { params: Promise<{ shop: string; action: string }> }) {
  const { shop, action } = await params;
  const big = action === "voice" || action === "scan";
  return handle(req, async (body) => {
    const user = await requireUser();
    if (!Object.hasOwn(actions, action) || !z.uuid().safeParse(shop).success) throw new UserError("Not found.", 404);
    const ctx = await shopContext(shop, user);
    const a = actions[action];
    if (a.role === "owner" && ctx.role !== "owner") throw new UserError("Only the shop owner can do this.", 403);
    const out = await a.run(ctx, body);
    return Array.isArray(out) ? undefined : out;
  }, big ? 4_200_000 : 300_000);
}
