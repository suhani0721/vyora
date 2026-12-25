import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Storefront, type PublicItem } from "@/components/Storefront";
import { shopTx, systemTx } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order online" };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [shop] = await systemTx((tx) => tx.q<{ id: string; name: string; city: string; online_orders: boolean }>("select id, name, city, online_orders from shops where slug = $1", [slug]));
  if (!shop) notFound();
  if (!shop.online_orders) return <main className="narrow stack"><h1>{shop.name}</h1><p>This shop is not taking online orders now.</p></main>;
  // Exact stock is the shop's business. Customers only see what is available.
  const items = await shopTx(shop.id, (tx) => tx.q<PublicItem>("select id, name, category, unit, price_paise from products where active and online and stock_milli > 0 order by category, name"));
  return <Storefront slug={slug} name={shop.name} city={shop.city} items={items} />;
}
