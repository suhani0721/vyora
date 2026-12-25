import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderStatus } from "@/components/OrderStatus";
import { systemTx } from "@/lib/server/db";
import { qty, rupees } from "@/lib/shared/money";
import type { Unit } from "@/lib/shared/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your order", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await systemTx(async (tx) => {
    const [o] = await tx.q<{ id: string; status: string; total_paise: number; shop: string }>("select o.id, o.status, o.total_paise, s.name shop from orders o join shops s on s.id = o.shop_id where o.token = $1", [token]);
    return o && { ...o, items: await tx.q<{ id: string; name: string; unit: Unit; qty_milli: number; line_paise: number }>("select id, name, unit, qty_milli, line_paise from order_items where order_id = $1 order by name", [o.id]) };
  });
  if (!data) notFound();
  return <main className="narrow stack"><p>{data.shop}</p><OrderStatus token={token} first={data.status} />
    <ul className="list">{data.items.map((i) => <li key={i.id} className="row between" style={{ padding: "10px 0" }}><span>{i.name}, {qty(i.qty_milli, i.unit)}</span><span className="num">{rupees(i.line_paise)}</span></li>)}</ul>
    <div className="row between"><span>Pay at the shop</span><span className="big num">{rupees(data.total_paise)}</span></div></main>;
}
