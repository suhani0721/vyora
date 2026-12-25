"use client";
import { openDB, type IDBPDatabase } from "idb";
import { useSyncExternalStore } from "react";
import type { Op, OpResult, Snapshot } from "../shared/types";
import { ApiError, OfflineError, post } from "./api";
import { applyOp, withPending } from "./view";

/** One entry made on this phone. It stays here until the server confirms it. */
export interface Pending { seq?: number; shopId: string; userId: string; op: Op; problem?: string }
export interface Me { user: { id: string; name: string; is_demo: boolean } | null; shops: { id: string; name: string; role: string }[] }
export interface State {
  phase: "loading" | "ready" | "empty" | "login" | "offline-empty";
  me: Me | null; view: Snapshot | null; waiting: number; problems: Pending[]; online: boolean; needsLogin: boolean;
}

let state: State = { phase: "loading", me: null, view: null, waiting: 0, problems: [], online: true, needsLogin: false };
let base: Snapshot | null = null;
let pending: Pending[] = [];
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
export const useStore = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state, () => state);

let dbPromise: Promise<IDBPDatabase> | null = null;
const db = () => (dbPromise ??= openDB("vyora", 1, {
  upgrade(d) { d.createObjectStore("kv"); d.createObjectStore("outbox", { keyPath: "seq", autoIncrement: true }); },
}));

async function rebuild() {
  if (!base) return;
  const all = (await (await db()).getAll("outbox")) as Pending[];
  pending = all.filter((p) => p.shopId === base!.shop.id && p.userId === base!.userId);
  const good = pending.filter((p) => !p.problem);
  set({ phase: "ready", view: withPending(base, good.map((p) => p.op)), waiting: good.length, problems: pending.filter((p) => p.problem) });
}

// Sync and refresh run one at a time, so an old copy can never overwrite a newer one.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(fn: () => Promise<T>): Promise<T> => {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
};

const failed = (e: unknown) => {
  if (e instanceof OfflineError) set({ online: false });
  else if (e instanceof ApiError && e.status === 401) set({ needsLogin: true });
  else throw e;
};

async function sendAll() {
  if (!base) return;
  const shopId = base.shop.id;
  for (;;) {
    const batch = pending.filter((p) => !p.problem).slice(0, 25);
    if (!batch.length) return;
    const { results } = await post<{ results: OpResult[] }>(`/api/shop/${shopId}/sync`, { ops: batch.map((p) => p.op) });
    const d = await db();
    const tx = d.transaction(["outbox", "kv"], "readwrite");
    let moved = false;
    for (const [i, p] of batch.entries()) {
      const r = results[i];
      if (r.status === "retry") continue;
      moved = true;
      if (r.status === "rejected") await tx.objectStore("outbox").put({ ...p, problem: r.reason ?? "Not accepted" });
      else {
        // Keep its effect in our saved copy until the next refresh.
        base = applyOp(base!, p.op);
        await tx.objectStore("outbox").delete(p.seq!);
      }
    }
    await tx.objectStore("kv").put(base, `snap:${shopId}`);
    await tx.done;
    await rebuild();
    if (!moved) return;
  }
}

async function pull(shopId: string) {
  const snap = await post<Snapshot>(`/api/shop/${shopId}/snapshot`);
  base = snap;
  await (await db()).put("kv", snap, `snap:${shopId}`);
  set({ online: true, needsLogin: false });
  await rebuild();
}

/** Send what is waiting, then fetch the latest copy. */
export function syncNow(): Promise<void> {
  return inTurn(async () => {
    if (!base) return;
    // Two open tabs share one outbox. Only one of them should send at a time.
    const work = async () => { await rebuild(); await sendAll(); await pull(base!.shop.id); };
    try { await (navigator.locks ? navigator.locks.request("vyora-sync", work) : work()); } catch (e) { failed(e); }
  });
}

export async function record(op: Op) {
  if (!base) return;
  await (await db()).add("outbox", { shopId: base.shop.id, userId: base.userId, op } satisfies Pending);
  await rebuild();
  void syncNow().catch(console.error);
}
export async function dropProblem(seq: number) { await (await db()).delete("outbox", seq); await rebuild(); }
export async function retryProblem(p: Pending) {
  await (await db()).put("outbox", { ...p, problem: undefined });
  await rebuild();
  await syncNow();
}

export async function openShop(shopId: string) {
  localStorage.setItem("vyora-shop", shopId);
  await inTurn(async () => {
    base = ((await (await db()).get("kv", `snap:${shopId}`)) as Snapshot | undefined) ?? null;
    if (base && state.me?.user && base.userId !== state.me.user.id) base = null;
    if (base) await rebuild();
    else {
      set({ view: null, phase: "loading" });
      try { await pull(shopId); } catch (e) { failed(e); if (!base) set({ phase: state.needsLogin ? "login" : "offline-empty" }); }
    }
  });
  await syncNow();
}

export async function boot() {
  const d = await db();
  let me: Me;
  try {
    const res = await fetch("/api/me", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new OfflineError();
    me = await res.json();
    if (me.user) await d.put("kv", me, "me");
    set({ online: true });
  } catch {
    const saved = (await d.get("kv", "me")) as Me | undefined;
    set({ online: false });
    if (!saved) return set({ phase: "offline-empty" });
    me = saved;
  }
  set({ me });
  if (!me.user) return set({ phase: "login" });
  if (!me.shops.length) return set({ phase: "empty" });
  const last = localStorage.getItem("vyora-shop");
  await openShop(me.shops.find((s) => s.id === last)?.id ?? me.shops[0].id);
}

/** Removes this person's shop data from the phone. Unsent entries block it. */
export async function logout() {
  if ((await (await db()).count("outbox")) > 0) throw new Error("Some entries are not saved online yet. Connect to the internet and let them sync before logging out.");
  await post("/api/auth/logout");
  await (await db()).clear("kv");
  localStorage.removeItem("vyora-shop");
}

export const act = <T = unknown,>(name: string, body: unknown = {}) => {
  if (!base) throw new OfflineError();
  return post<T>(`/api/shop/${base.shop.id}/${name}`, body);
};
