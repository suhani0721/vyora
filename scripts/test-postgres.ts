/** Runs the server tests over a real Postgres connection, the way production talks to Supabase. */
import { spawn } from "node:child_process";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
const db = await PGlite.create();
const server = new PGLiteSocketServer({ db, port: 54329, host: "127.0.0.1" });
await server.start();
const env = { ...process.env, DATABASE_URL: "postgres://postgres:postgres@127.0.0.1:54329/postgres?sslmode=disable", DB_POOL: "1" };
const run = (cmd: string[]) => new Promise<number>((ok) => spawn("npx", cmd, { env, stdio: "inherit" }).on("exit", (c) => ok(c ?? 1)));
const code = (await run(["tsx", "scripts/migrate.ts"])) || (await run(["tsx", "scripts/migrate.ts"])) || (await run(["vitest", "run", "tests/server.test.ts"]));
await server.stop();
process.exit(code);
