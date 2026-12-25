import type { Metadata, Viewport } from "next";
import { Hind, Hind_Guntur, Hind_Mysuru } from "next/font/google";
import "./globals.css";

const latin = Hind({ variable: "--f1", weight: ["400", "500", "600", "700"], subsets: ["latin", "devanagari"] });
const telugu = Hind_Guntur({ variable: "--f2", weight: ["400", "600"], subsets: ["telugu"], preload: false });
const kannada = Hind_Mysuru({ variable: "--f3", weight: ["400", "600"], subsets: ["kannada"], preload: false });

export const metadata: Metadata = {
  title: { default: "Vyora", template: "%s | Vyora" },
  description: "Speak a bill in Telugu, Hindi, Kannada or English. Vyora keeps the stock and the khata, even without internet.",
};
export const viewport: Viewport = { themeColor: "#a30f2d", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${latin.variable} ${telugu.variable} ${kannada.variable}`}><body>{children}</body></html>;
}
