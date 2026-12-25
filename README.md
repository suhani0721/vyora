# Vyora

Voice-first billing, stock and khata (credit book) for kirana shops. Speak a bill in Telugu, Hindi, Kannada or English, and keep working without internet.

Built with Next.js 16, React 19, TypeScript and Postgres.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000 and choose **Open a demo shop**. No accounts or keys are needed: a real Postgres engine (PGlite) runs inside Node and saves to `.data/`.

Offline mode works only in the production build: `npm run build`, then `npm start`.

## What it does

| Part | How it works |
|---|---|
| Voice billing | A rule-based reader turns speech or typing into a bill on the phone. AI is asked only when the rules are unsure, and may only choose from the shop's own items. The shopkeeper confirms before anything is added. |
| Offline | Bills, payments and new customers go into IndexedDB first, then sync. Each has an ID made on the phone, so sending twice counts once. |
| Two phones, one last item | Both sales are kept, because the goods have left the shop. Stock goes below zero and the item is marked "Needs recount". |
| Shop privacy | Postgres row-level security. App queries run as a role that sees one shop. Foreign keys include the shop ID. |
| Money and stock | Whole paise and whole grams, never decimals. Stock and khata are append-only entries, with totals kept by triggers. |
| Reorder advice | Three simple methods compete on each item's own past weeks, and the most accurate is used. Its past error is shown. |
| Ask your shop | AI picks one of eight reports. The numbers always come from SQL. |
| Online orders | Customers order from a link. Prices are read from the database, not from the customer's phone. |

## Voice accuracy

`npm run eval:voice` scores the rule-based reader, with no AI, on 80 sentences:

| Language | Whole bill exactly right | Items right |
|---|---|---|
| Hindi | 95% | 100% |
| Telugu | 90% | 100% |
| Kannada | 85% | 97.9% |
| English | 90% | 95.8% |
| **All** | **90%** | **98.4%** |

Every wrong bill showed a warning. This is the first and only scoring; the reader was not changed to fit these sentences.

Limits: the sentences were written by an AI agent that had not seen the reader, but had seen the item list. They are text, not recordings, and no native speaker has checked them. Real shop speech will score lower.

## Tests

```bash
npm test                 # reader, forecast, server rules, shop privacy
npm run test:postgres    # server tests over a real Postgres connection
npm run build && npm run e2e   # full flows in Chrome, including offline
```

AI tests use a stand-in server (`e2e/fake-ai.mjs`), so they check the app's handling, not the quality of the real models.

## Put it live (free plans)

1. Create a project at supabase.com. Copy the **Transaction pooler** address.
2. Put it in `.env.local` as `DATABASE_URL`, then run `npm run db:migrate`.
3. Push this folder to GitHub and import it at vercel.com.
4. In Vercel, add `DATABASE_URL` and, for AI, `GROQ_API_KEY`. Deploy.

Vercel's free plan is for non-commercial use.

## Known limits

- With a Groq key, recordings and bill photos go to Groq. Without one, Chrome's own speech service is used, which sends audio to Google.
- Reports, settings and item groups are in English. The Hindi, Telugu and Kannada words need a native check.
- Orders refresh every few seconds instead of instantly.
- There is no password reset yet. It needs an email service.
- Demo sales are generated, so forecast errors in the demo look better than they would in a real shop.
