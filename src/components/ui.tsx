"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { messageOf } from "@/lib/client/api";

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <div className="stack">
        <div className="row between"><h2>{title}</h2><button className="x" type="button" aria-label="Close" onClick={() => ref.current?.close()}>×</button></div>
        {children}
      </div>
    </dialog>
  );
}

/** A form that shows its own error and cannot be sent twice. */
export function Form({ submit, label, children, className = "stack" }: { submit: () => Promise<void>; label: string; children?: ReactNode; className?: string }) {
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  async function go(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { await submit(); } catch (err) { setError(messageOf(err)); }
    setBusy(false);
  }
  return <form className={className} onSubmit={go}>{children}{error && <p className="error" role="alert">{error}</p>}<button className="btn main" disabled={busy}>{busy ? "Please wait" : label}</button></form>;
}

const Toast = createContext<(m: ReactNode) => void>(() => {});
export const useToast = () => useContext(Toast);
export function ToastHost({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ReactNode>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((m: ReactNode) => { clearTimeout(timer.current); setMsg(m); timer.current = setTimeout(() => setMsg(null), 7000); }, []);
  return <Toast value={show}>{children}<div role="status">{msg && <div className="toast">{msg}</div>}</div></Toast>;
}

/** Runs a button action and shows any problem as a message. */
export function useRun() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } catch (e) { toast(messageOf(e)); } setBusy(false); };
  return { run, busy };
}
