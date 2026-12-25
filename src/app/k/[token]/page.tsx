import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { systemTx } from "@/lib/server/db";
import { rupees } from "@/lib/shared/money";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your khata", robots: { index: false } };
const NAME: Record<string, string> = { sale: "Bought on credit", payment: "You paid", void: "Bill cancelled" };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await systemTx(async (tx) => {
    const [c] = await tx.q<{ id: string; name: string; balance_paise: number; shop: string }>("select c.id, c.name, c.balance_paise, s.name shop from customers c join shops s on s.id = c.shop_id where c.token = $1", [token]);
    return c && { ...c, entries: await tx.q<{ id: string; delta_paise: number; kind: string; at: Date }>("select id, delta_paise, kind, at from ledger where customer_id = $1 order by at desc, id limit 60", [c.id]) };
  });
  if (!data) notFound();
  const b = data.balance_paise;
  return <main className="narrow stack"><p>{data.shop}</p><h1>{data.name}, {b > 0 ? `you owe ${rupees(b)}` : b < 0 ? `you have paid ${rupees(-b)} ahead` : "you owe nothing"}</h1>
    <ul className="list">{data.entries.map((e) => <li key={e.id} className="row between" style={{ padding: "10px 0" }}><span>{NAME[e.kind]}<br /><small>{new Date(e.at).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" })}</small></span><b className="num">{e.delta_paise > 0 ? "+" : ""}{rupees(e.delta_paise)}</b></li>)}</ul>
    <p className="soft">Anyone with this link can see this page. If something looks wrong, speak to the shop.</p></main>;
}
