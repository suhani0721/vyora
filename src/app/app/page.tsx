import type { Metadata } from "next";
import { ShopApp } from "@/components/ShopApp";
export const metadata: Metadata = { title: "My shop" };
export default function Page() { return <ShopApp />; }
