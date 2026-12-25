"use client";
import { useEffect, useRef, useState } from "react";
import { messageOf } from "@/lib/client/api";
import { useLang } from "@/lib/client/i18n";
import { act } from "@/lib/client/store";
import { qty } from "@/lib/shared/money";
import type { Snapshot } from "@/lib/shared/types";
import { parseVoiceBill, type VoiceBill } from "@/lib/shared/voice";

interface Speech extends EventTarget {
  lang: string; interimResults: boolean; start(): void; stop(): void;
  onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
}
const speechApi = () => { const w = window as unknown as Record<string, (new () => Speech) | undefined>; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
const toBase64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = no; r.readAsDataURL(b); });

export function VoiceBar({ view, online, onUse }: { view: Snapshot; online: boolean; onUse: (b: VoiceBill) => void }) {
  const { lang, t } = useLang();
  const [phase, setPhase] = useState<"idle" | "on" | "busy">("idle");
  const [text, setText] = useState(""), [error, setError] = useState(""), [bill, setBill] = useState<VoiceBill | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  async function read(said: string) {
    setText(said); setError("");
    const local = parseVoiceBill(said, view.products, view.customers);
    const unsure = !local.items.length || local.unknown.length > 0 || local.items.some((i) => !i.sure);
    if (unsure && view.ai && online) {
      setPhase("busy");
      try { setBill((await act<{ bill: VoiceBill }>("voice", { text: said, lang })).bill); setPhase("idle"); return; } catch { /* the on-phone reading is still good */ }
    }
    setPhase("idle"); setBill(local);
  }

  async function listen() {
    if (phase === "on") return stop.current?.();
    setError(""); setBill(null);
    if (view.ai && online && typeof MediaRecorder !== "undefined") {
      try {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
        const rec = new MediaRecorder(mic, { audioBitsPerSecond: 32000 });
        const parts: Blob[] = [];
        const timer = setTimeout(() => rec.state === "recording" && rec.stop(), 25_000);
        rec.ondataavailable = (e) => parts.push(e.data);
        rec.onstop = async () => {
          clearTimeout(timer); mic.getTracks().forEach((x) => x.stop()); stop.current = null; setPhase("busy");
          try {
            const mime = rec.mimeType.split(";")[0] || "audio/webm";
            const out = await act<{ text: string; bill: VoiceBill }>("voice", { audio: await toBase64(new Blob(parts, { type: mime })), mime, lang });
            setText(out.text); setBill(out.bill);
          } catch (e) { setError(messageOf(e)); }
          setPhase("idle");
        };
        stop.current = () => rec.state === "recording" && rec.stop();
        rec.start(); setPhase("on");
      } catch { setError("The microphone is blocked. Allow it in your browser, or type the bill."); }
      return;
    }
    const Api = speechApi();
    if (!Api) return setError("This browser can't listen. Type the bill here, or use Chrome.");
    const s = new Api();
    s.lang = `${lang}-IN`; s.interimResults = false;
    let heard = "";
    s.onresult = (e) => { heard = e.results[0][0].transcript; };
    s.onerror = (e) => setError(e.error === "network" ? "Listening needs internet in this browser. You can type the bill." : e.error === "not-allowed" ? "The microphone is blocked. Allow it in your browser, or type the bill." : "I couldn't hear that. Please try again.");
    s.onend = () => { stop.current = null; setPhase("idle"); if (heard) void read(heard); };
    stop.current = () => s.stop();
    s.start(); setPhase("on");
  }

  const names = new Map(view.products.map((p) => [p.id, p]));
  const customer = view.customers.find((c) => c.id === bill?.customerId);
  return (
    <section className="voice" aria-label={t("speak")}>
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) void read(text); }}>
        <button type="button" className={`mic ${phase === "on" ? "on" : ""}`} onClick={() => void listen()} disabled={phase === "busy"}>
          <svg width="18" height="22" viewBox="0 0 18 22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><rect x="5.5" y="1.5" width="7" height="11" rx="3.5" fill="currentColor" /><path d="M1.5 9.5a7.5 7.5 0 0 0 15 0M9 17v4" /></svg>
          {phase === "on" ? t("listening") : phase === "busy" ? t("thinking") : t("speak")}
        </button>
        <input id="say" aria-label={t("type")} placeholder={t("type")} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
        <button className="btn" disabled={!text.trim() || phase === "busy"}>OK</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {bill && (
        <div className="stack" data-testid="heard">
          {bill.items.length > 0 ? (
            <div className="row">{bill.items.map((i) => { const p = names.get(i.productId); return p && <span key={i.productId} className={`tag ${i.sure ? "" : "warn"}`}>{p.name}, {qty(i.qtyMilli, p.unit)}{i.sure ? "" : ` · ${t("check")}`}</span>; })}
              {customer && <span className="tag good">{customer.name}</span>}{bill.mode && <span className="tag good">{t(bill.mode)}</span>}</div>
          ) : <p>I didn&apos;t find any of your items in that.</p>}
          {bill.unknown.length > 0 && <p className="soft">Not understood: {bill.unknown.join(", ")}</p>}
          <div className="row">
            {bill.items.length > 0 && <button className="btn main" onClick={() => { onUse(bill); setBill(null); setText(""); }}>{t("add")}</button>}
            <button className="btn plain" onClick={() => { setBill(null); setText(""); }}>{t("clear")}</button>
          </div>
        </div>
      )}
    </section>
  );
}
