import { z } from "zod";
import { checkPassword, currentUser, endSession, hashPassword, limit, requireUser, sha, startSession, token, UserError } from "@/lib/server/auth";
import { systemTx } from "@/lib/server/db";
import { createDemoShop } from "@/lib/server/demo";
import { clientIp, handle } from "@/lib/server/http";

const email = z.string().trim().toLowerCase().pipe(z.email("enter a valid email"));
const password = z.string().min(8, "use at least 8 characters").max(200);
const name = z.string().trim().min(1, "cannot be empty").max(80);

const run: Record<string, (body: unknown, ip: string) => Promise<unknown>> = {
  async signup(body, ip) {
    const b = z.object({ name, email, password }).parse(body);
    await limit(`signup:${ip}`, 10, 3600);
    const hash = await hashPassword(b.password);
    const [u] = await systemTx((tx) => tx.q<{ id: string }>("insert into users (name, email, pass_hash) values ($1,$2,$3) on conflict (email) do nothing returning id", [b.name, b.email, hash]));
    if (!u) throw new UserError("This email already has an account. Try logging in.");
    await startSession(u.id);
  },
  async login(body, ip) {
    const b = z.object({ email, password: z.string().max(200) }).parse(body);
    await limit(`login-ip:${ip}`, 30, 900);
    await limit(`login:${b.email}`, 8, 900);
    const [u] = await systemTx((tx) => tx.q<{ id: string; pass_hash: string }>("select id, pass_hash from users where email = $1", [b.email]));
    if (!(await checkPassword(b.password, u?.pass_hash))) throw new UserError("Email or password is wrong.", 401);
    await startSession(u.id);
  },
  async logout() { await endSession(); },
  async demo(_body, ip) {
    await limit(`demo:${ip}`, 6, 3600, "You have opened many demo shops. Please try again in an hour.");
    await systemTx(async (tx) => {
      await tx.q("delete from shops where is_demo and created_at < now() - interval '1 day'");
      await tx.q("delete from users where is_demo and created_at < now() - interval '1 day'");
      const [n] = await tx.q<{ n: number }>("select count(*)::int n from shops where is_demo");
      if (n.n >= 100) throw new UserError("All demo shops are in use right now. Please create a free account instead.", 503);
    });
    const [u] = await systemTx((tx) => tx.q<{ id: string }>("insert into users (name, email, pass_hash, is_demo) values ('Demo owner', $1, 'none:none', true) returning id", [`${token(12)}@demo.invalid`]));
    await createDemoShop(u.id);
    await startSession(u.id);
  },
  async shop(body) {
    const u = await requireUser();
    const b = z.object({ name, city: z.string().trim().max(60).default("") }).parse(body);
    await limit(`shop:${u.id}`, 5, 86400);
    const base = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "shop";
    const slug = `${base}-${sha(token()).slice(0, 5)}`;
    return systemTx(async (tx) => {
      const [s] = await tx.q<{ id: string }>("insert into shops (name, city, slug) values ($1,$2,$3) returning id", [b.name, b.city, slug]);
      await tx.q("insert into members (shop_id, user_id, role) values ($1,$2,'owner')", [s.id, u.id]);
      return s;
    });
  },
  async join(body) {
    const u = await requireUser();
    const { code } = z.object({ code: z.string().trim().min(4).max(60) }).parse(body);
    await limit(`join:${u.id}`, 10, 900);
    return systemTx(async (tx) => {
      const [i] = await tx.q<{ shop_id: string }>("delete from invites where code_hash = $1 and expires_at > now() returning shop_id", [sha(code)]);
      if (!i) throw new UserError("This code is wrong or has expired. Ask the owner for a new one.");
      await tx.q("insert into members (shop_id, user_id, role) values ($1,$2,'staff') on conflict do nothing", [i.shop_id, u.id]);
      return { id: i.shop_id };
    });
  },
};

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  return handle(req, async (body) => {
    if (!Object.hasOwn(run, action)) throw new UserError("Not found.", 404);
    if (action === "demo" && (await currentUser())) throw new UserError("Log out first to open a demo shop.");
    return run[action](body, clientIp(req));
  });
}
