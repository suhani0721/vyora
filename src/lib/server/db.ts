import { SCHEMA } from "./schema";

export type Row = Record<string, unknown>;
export interface Tx {
  q<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
}
interface Driver {
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  migrate(): Promise<void>;
  close(): Promise<void>;
}

/** Real Postgres (Supabase or any other). */
async function postgresDriver(url: string): Promise<Driver> {
  const { default: postgres } = await import("postgres");
  // prepare:false is needed for Supabase's transaction pooler.
  const sql = postgres(url, { prepare: false, max: Number(process.env.DB_POOL ?? 3), idle_timeout: 20, onnotice: () => {} });
  return {
    tx: (fn) =>
      sql.begin((t) =>
        fn({ q: async (text, params = []) => [...(await t.unsafe(text, params as never[]))] as never }),
      ) as never,
    migrate: async () => void (await sql.begin((t) => t.unsafe(SCHEMA))),
    close: () => sql.end(),
  };
}

/** Postgres inside Node. Used on a laptop and in tests, so nothing to install. */
async function embeddedDriver(dir?: string): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const db = await PGlite.create(dir ?? "memory://");
  const driver: Driver = {
    tx: (fn) =>
      db.transaction((t) =>
        fn({ q: async (text, params = []) => (await t.query(text, params)).rows as never }),
      ) as never,
    migrate: async () => void (await db.transaction((t) => t.exec(SCHEMA))),
    close: () => db.close(),
  };
  await driver.migrate();
  return driver;
}

export function openDriver(opts: { url?: string; dir?: string } = {}): Promise<Driver> {
  return opts.url ? postgresDriver(opts.url) : embeddedDriver(opts.dir);
}

const g = globalThis as unknown as { __vyoraDb?: Promise<Driver> };
function driver(): Promise<Driver> {
  if (!g.__vyoraDb) {
    const url = process.env.DATABASE_URL;
    if (!url && process.env.VERCEL) throw new Error("DATABASE_URL is not set");
    const dir = process.env.VYORA_DATA_DIR ?? ".data/db";
    g.__vyoraDb = openDriver(url ? { url } : dir === "memory" ? {} : { dir });
    g.__vyoraDb.catch(() => (g.__vyoraDb = undefined));
  }
  return g.__vyoraDb;
}

/** Full-access transaction. Only for login, membership checks and public lookups. */
export async function systemTx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await driver()).tx(async (tx) => {
    await tx.q("set local search_path = vyora");
    return fn(tx);
  });
}

/** Transaction that can only see one shop. The database enforces it. */
export async function shopTx<T>(shopId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return (await driver()).tx(async (tx) => {
    await tx.q("set local search_path = vyora");
    await tx.q("select set_config('app.shop_id', $1, true)", [shopId]);
    await tx.q("set local role vyora_app");
    return fn(tx);
  });
}
