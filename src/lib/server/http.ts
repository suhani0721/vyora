import { ZodError } from "zod";
import { UserError } from "./auth";

export const clientIp = (req: Request) => req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";

function sameSite(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try { return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host")); } catch { return false; }
}

/** JSON POST wrapper: blocks other websites, limits size, and never leaks internal errors. */
export async function handle(req: Request, fn: (body: unknown) => Promise<unknown>, maxBytes = 300_000): Promise<Response> {
  try {
    if (!sameSite(req)) throw new UserError("Request blocked.", 403);
    if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new UserError("That file or request is too large.", 413);
    const text = await req.text();
    if (text.length > maxBytes) throw new UserError("That file or request is too large.", 413);
    let body: unknown = {};
    if (text) { try { body = JSON.parse(text); } catch { throw new UserError("Bad request."); } }
    return Response.json((await fn(body)) ?? { ok: true });
  } catch (e) {
    if (e instanceof UserError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) {
      const i = e.issues[0];
      return Response.json({ error: `Please check ${i.path.length ? i.path.join(" ") : "the form"}: ${i.message}` }, { status: 400 });
    }
    console.error(e);
    return Response.json({ error: "Something went wrong on our side. Please try again." }, { status: 500 });
  }
}
