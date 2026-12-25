import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { shopTx, systemTx, type Tx } from "./db";
import type { Role } from "../shared/types";

/** An error whose message is safe and useful to show on screen. */
export class UserError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const COOKIE = "vyora_session";
const DAYS = 30;
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const token = (bytes = 24) => randomBytes(bytes).toString("base64url");

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt)).toString("hex")}`;
}
const DUMMY = `${"00".repeat(16)}:${"00".repeat(32)}`;
/** Does the same work when the account does not exist, so timing does not reveal emails. */
export async function checkPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [salt, hash] = (stored ?? DUMMY).split(":");
  const same = timingSafeEqual(await derive(password, Buffer.from(salt, "hex")), Buffer.from(hash, "hex"));
  return same && stored !== undefined;
}

export async function startSession(userId: string) {
  const t = token(32);
  await systemTx(async (tx) => {
    await tx.q("delete from sessions where expires_at < now()");
    await tx.q("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))", [sha(t), userId, DAYS]);
  });
  (await cookies()).set(COOKIE, t, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: DAYS * 86400,
    secure: process.env.NODE_ENV === "production" && process.env.VYORA_INSECURE_COOKIE !== "1",
  });
}
export async function endSession() {
  const jar = await cookies();
  const t = jar.get(COOKIE)?.value;
  if (t) await systemTx((tx) => tx.q("delete from sessions where token_hash = $1", [sha(t)]));
  jar.delete(COOKIE);
}

export interface User { id: string; name: string; email: string; is_demo: boolean }
export async function currentUser(): Promise<User | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const [u] = await systemTx((tx) =>
    tx.q<User>("select u.id, u.name, u.email, u.is_demo from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()", [sha(t)]));
  return u ?? null;
}
export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new UserError("Please log in again.", 401);
  return u;
}

export interface Ctx { shopId: string; user: User; role: Role; isDemo: boolean; db: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> }
export async function shopContext(shopId: string, user: User): Promise<Ctx> {
  const [m] = await systemTx((tx) =>
    tx.q<{ role: Role; is_demo: boolean }>("select m.role, s.is_demo from members m join shops s on s.id = m.shop_id where m.shop_id = $1 and m.user_id = $2", [shopId, user.id]));
  // Same answer for "no such shop" and "not yours".
  if (!m) throw new UserError("You don't have access to this shop.", 403);
  return { shopId, user, role: m.role, isDemo: m.is_demo, db: (fn) => shopTx(shopId, fn) };
}

/** Counts attempts in the database, so it works across many servers. */
export async function limit(key: string, max: number, seconds: number, message = "Too many tries. Please wait a little and try again.") {
  const [r] = await systemTx(async (tx) => {
    return tx.q<{ hits: number }>(
      `insert into rate_hits as r (key, window_start, hits) values ($1, now(), 1)
       on conflict (key) do update set
         hits = case when r.window_start < now() - make_interval(secs => $2) then 1 else r.hits + 1 end,
         window_start = case when r.window_start < now() - make_interval(secs => $2) then now() else r.window_start end
       returning hits`, [sha(key), seconds]);
  });
  if (r.hits > max) throw new UserError(message, 429);
}
