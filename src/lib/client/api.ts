export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
/** Thrown when the phone has no working connection. */
export class OfflineError extends Error { constructor() { super("No internet right now. Try this again when you are online."); } }

export async function post<T = unknown>(url: string, body: unknown = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
  } catch { throw new OfflineError(); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Please try again.", res.status);
  return data as T;
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");
