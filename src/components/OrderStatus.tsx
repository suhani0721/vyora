"use client";
import { useEffect, useState } from "react";
const SAY: Record<string, [string, string]> = {
  new: ["Order sent", "Waiting for the shop to accept it."], accepted: ["The shop is packing your order", "This page updates by itself."],
  ready: ["Your order is ready", "You can collect it now."], done: ["Order finished", "Thank you."], cancelled: ["The shop couldn't take this order", "Please call the shop if you still need these items."],
};
export function OrderStatus({ token, first }: { token: string; first: string }) {
  const [status, setStatus] = useState(first);
  const over = status === "done" || status === "cancelled";
  useEffect(() => {
    if (over) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") fetch(`/api/public/order/${token}`).then((r) => (r.ok ? r.json() : null)).then((d) => d && setStatus(d.status), () => {}); }, 5000);
    return () => clearInterval(timer);
  }, [token, over]);
  return <div role="status"><h1>{SAY[status][0]}</h1><p>{SAY[status][1]}</p></div>;
}
