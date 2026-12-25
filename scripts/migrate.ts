/** Creates or updates the tables in DATABASE_URL. Safe to run again. */
import { openDriver } from "../src/lib/server/db";
if (!process.env.DATABASE_URL) { console.error("Set DATABASE_URL first (see .env.example)."); process.exit(1); }
const db = await openDriver({ url: process.env.DATABASE_URL });
await db.migrate();
await db.close();
console.log("Database is ready.");
