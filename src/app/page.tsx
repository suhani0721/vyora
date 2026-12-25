import Link from "next/link";
import { DemoButton } from "@/components/LoginForm";
import { TryVoice } from "@/components/TryVoice";

const PARTS = [
  ["Bills without internet", "Every bill is saved on the phone first and sent when the connection returns. Sending twice never counts twice."],
  ["A khata that adds up", "Each credit and payment is a separate entry that can't be edited later. Customers can open their own balance from a private link."],
  ["Stock that warns you", "Selling takes items out of stock. You see what is low, what expires soon and what needs a recount."],
  ["What to order, and when", "It learns how fast each item sells and shows how wrong it has been, so you know how far to trust it."],
  ["Questions in plain words", "Ask which items made the most profit. The figures come from your own bills, never from the AI."],
  ["Orders from home", "Customers order from a link. You accept, pack and hand over, and the bill makes itself."],
];
export default function Page() {
  return (
    <main>
      <div className="cover"><div className="wrap">
        <div className="row between" style={{ paddingTop: 16 }}><b style={{ fontSize: 22 }}>Vyora</b><Link href="/login">Log in</Link></div>
        <section className="hero">
          <div className="stack" style={{ gap: 20 }}><h1>Say the bill. Your shop&apos;s accounts are done.</h1><p style={{ fontSize: 18 }}>For kirana shops. Speak in Telugu, Hindi, Kannada or English, mixed however you like. Vyora makes the bill, takes the items out of stock and updates the khata.</p>
            <div className="demo"><DemoButton /></div><p>The demo needs no sign-up. It opens a private shop with sample sales and is deleted after a day.</p></div>
          <TryVoice />
        </section>
      </div></div>
      <section className="wrap plainlist">{PARTS.map(([h, p]) => <div key={h} className="stack" style={{ gap: 6 }}><h2>{h}</h2><p>{p}</p></div>)}</section>
      <footer className="wrap" style={{ paddingBottom: 40 }}><p className="soft">Vyora comes from byora (ब्योरा), Hindi for a detailed account. Built by Katighara Suhani.</p></footer>
    </main>
  );
}
