import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/LoginForm";
export const metadata: Metadata = { title: "Log in" };
export default function Page() { return <main className="narrow stack"><Link href="/">Vyora</Link><LoginForm /></main>; }
