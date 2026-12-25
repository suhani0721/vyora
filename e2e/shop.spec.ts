import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

const shots = process.env.SHOTS;
const shot = async (p: Page, name: string) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png` }); };
const tab = (p: Page, name: string) => p.getByRole("navigation").getByRole("button", { name }).click();
const demo = async (p: Page, base = "") => { await p.goto(`${base}/`); await p.getByRole("button", { name: "Open a demo shop" }).click(); await expect(p.getByRole("heading", { name: "Sri Sai Kirana" })).toBeVisible({ timeout: 20_000 }); };
const saved = (p: Page) => expect(p.getByTestId("sync")).toHaveText("All saved", { timeout: 15_000 });
const say = async (p: Page, text: string) => { await p.locator("#say").fill(text); await p.getByRole("button", { name: "OK" }).click(); };
async function signup(p: Page, name: string) {
  await p.goto("/login"); await p.getByRole("button", { name: "Create a new account" }).click();
  await p.getByLabel("Your name").fill(name); await p.getByLabel("Email").fill(`${randomUUID()}@example.test`); await p.getByLabel(/Password/).fill(randomUUID());
  await p.getByRole("button", { name: "Create account" }).click();
  await expect(p.getByRole("heading", { name: "Open your shop" })).toBeVisible();
}
const money = async (p: Page, id: string) => Number((await p.getByTestId(id).innerText()).replace(/[₹,]/g, ""));

test("typed bill in Hinglish goes to the right khata", async ({ page }) => {
  await demo(page);
  await tab(page, "Khata"); await page.getByRole("button", { name: /^Ramesh/ }).click();
  const before = await money(page, "balance");
  await tab(page, "Bill");
  await say(page, "do kilo chawal, ek Parle-G, Ramesh ke khaate mein");
  await expect(page.getByTestId("heard")).toContainText("Rice Sona Masoori, 2 kg");
  await page.getByRole("button", { name: "Add to bill" }).click();
  await expect(page.getByTestId("total")).toHaveText("₹126");
  await shot(page, "bill");
  await page.getByRole("button", { name: "Save bill" }).click();
  await expect(page.getByText("Bill saved, ₹126")).toBeVisible();
  await saved(page);
  await tab(page, "Khata"); await page.getByRole("button", { name: /^Ramesh/ }).click();
  expect(await money(page, "balance")).toBeCloseTo(before + 126, 2);
  await page.getByLabel("Amount received").fill("100"); await page.getByRole("button", { name: "Got money" }).click();
  await expect.poll(() => money(page, "balance")).toBeCloseTo(before + 26, 2);
  await saved(page);
  await expect(page.getByText("Money received").first()).toBeVisible();
  await shot(page, "khata");
  const link = await page.getByRole("link", { name: "See their page" }).getAttribute("href");
  await page.goto(link!); await expect(page.getByRole("heading")).toContainText("Ramesh, you owe");
});

test("the app opens and bills with no internet, then syncs", async ({ page, context }) => {
  await demo(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); await saved(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("No internet. Keep billing")).toBeVisible({ timeout: 15_000 });
  const milk = page.getByRole("button", { name: /^Milk Packet/ });
  const before = parseInt((await milk.innerText()).match(/(\d+) pc left/)![1]);
  for (let i = 0; i < 2; i++) { await milk.click(); await page.getByRole("button", { name: "Save bill" }).click(); await expect(page.getByTestId("sync")).toHaveText(`${i + 1} waiting to sync`); }
  await expect(milk).toContainText(`${before - 2} pc left`);
  await shot(page, "offline");
  await page.reload(); await expect(page.getByTestId("sync")).toHaveText("2 waiting to sync");
  await context.setOffline(false);
  await saved(page);
  await expect(milk).toContainText(`${before - 2} pc left`);
  await tab(page, "Report"); await expect(page.getByText("Milk Packet × 1 pc").nth(1)).toBeVisible();
});

test("owner and staff both sell the last item offline", async ({ browser }) => {
  const a = await browser.newContext(), b = await browser.newContext();
  const owner = await a.newPage(), staff = await b.newPage();
  await signup(owner, "Owner"); await owner.getByLabel("Shop name").fill("Test Stores"); await owner.getByRole("button", { name: "Create shop" }).click();
  await tab(owner, "Stock"); await owner.getByRole("button", { name: "Add item" }).click();
  const box = owner.getByRole("dialog");
  await box.getByLabel("Name", { exact: true }).fill("Last Soap"); await box.getByLabel("Selling price").fill("40"); await box.getByLabel("Cost price").fill("30"); await box.getByLabel("Stock now").fill("1");
  await box.getByRole("button", { name: "Add item" }).click(); await expect(box).toBeHidden();
  await tab(owner, "Settings"); await owner.getByRole("button", { name: "Add staff" }).click();
  const code = await owner.locator("p", { hasText: "Staff code" }).locator("b").innerText();
  await signup(staff, "Helper"); await staff.getByLabel("Code from the owner").fill(code); await staff.getByRole("button", { name: "Join shop" }).click();
  await expect(staff.getByRole("button", { name: /Last Soap/ })).toBeVisible();
  await expect(staff.getByRole("navigation").getByRole("button", { name: "Report" })).toHaveCount(0);
  await tab(owner, "Bill");
  await a.setOffline(true); await b.setOffline(true);
  for (const p of [owner, staff]) { await p.getByRole("button", { name: /Last Soap/ }).click(); await p.getByRole("button", { name: "Save bill" }).click(); await expect(p.getByTestId("sync")).toHaveText("1 waiting to sync"); }
  await a.setOffline(false); await b.setOffline(false);
  await saved(staff); await saved(owner);
  await expect(owner.getByRole("button", { name: /Last Soap/ })).toContainText("-1 pc", { timeout: 25_000 });
  await tab(owner, "Stock"); await owner.getByRole("button", { name: "Needs recount (1)" }).click();
  await owner.getByRole("button", { name: "Count Last Soap" }).click(); await owner.getByLabel(/What you counted/).fill("0"); await owner.getByRole("button", { name: "Save count" }).click();
  await expect(owner.getByRole("button", { name: "Needs recount (0)" })).toBeVisible();
});

test("a customer order becomes a bill", async ({ page, browser }) => {
  await demo(page); await tab(page, "Orders");
  const url = await page.getByRole("link", { name: /\/s\// }).getAttribute("href");
  const buyer = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await buyer.goto(url!);
  await buyer.getByRole("button", { name: "Add Sugar" }).click(); await buyer.getByRole("button", { name: "More Sugar" }).click();
  await buyer.getByLabel("Your name").fill("Meena"); await buyer.getByLabel("Phone").fill("9000000000");
  await shot(buyer, "store");
  await buyer.getByRole("button", { name: "Send order" }).click();
  await expect(buyer.getByRole("heading", { name: "Order sent" })).toBeVisible();
  const mine = page.locator("li", { hasText: "Meena" });
  await expect(mine).toContainText("Sugar, 1.5 kg", { timeout: 10_000 });
  await shot(page, "orders");
  await mine.getByRole("button", { name: "Accept" }).click();
  await expect(buyer.getByRole("heading", { name: "The shop is packing your order" })).toBeVisible({ timeout: 10_000 });
  await mine.getByRole("button", { name: "Mark ready" }).click(); await mine.getByRole("button", { name: "Handed over" }).click();
  await page.getByRole("button", { name: "Finish order" }).click();
  await expect(buyer.getByRole("heading", { name: "Order finished" })).toBeVisible({ timeout: 10_000 });
  await tab(page, "Report"); await expect(page.locator("li", { hasText: "online order" }).first()).toContainText("Sugar × 1.5 kg");
});

test("reports, questions and cancelling a bill", async ({ page }) => {
  await demo(page); await tab(page, "Report");
  await expect(page.getByText("invented sample data")).toBeVisible();
  await page.locator("#ask").fill("Which items made the most profit this month?"); await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByTestId("answer")).toContainText("made the most profit");
  if (shots) await page.screenshot({ path: `${shots}/report.png`, fullPage: true });
  await page.getByRole("button", { name: "Cancel", exact: true }).first().click(); await page.getByRole("button", { name: /Cancel the ₹/ }).click();
  await expect(page.getByText("Cancelled")).toBeVisible();
});

test("AI: speech, bill photo, and a made-up product number", async ({ page }) => {
  await demo(page, "http://localhost:3211");
  await page.getByRole("button", { name: "Speak the bill" }).click(); await page.waitForTimeout(1500); await page.getByRole("button", { name: /Listening/ }).click();
  await expect(page.getByTestId("heard")).toContainText("Rice Sona Masoori, 2 kg");
  await expect(page.getByTestId("heard")).toContainText("Ramesh");
  // The stand-in answers with product 9999, which does not exist. It must be ignored.
  await say(page, "xyzzy plugh"); await expect(page.getByTestId("heard").locator(".tag.warn")).toHaveCount(1);
  await tab(page, "Stock"); await page.getByRole("button", { name: "Receive stock" }).click();
  await page.locator("input[type=file]").setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  const box = page.getByRole("dialog");
  await expect(box.getByText("On the bill: SUGAR S-30 50KG")).toBeVisible();
  await expect(box.getByLabel(/Cost for one/).first()).toHaveValue("41");
  await box.getByRole("button", { name: "Add to stock" }).click();
  await expect(box.getByText(/Choose which item "Mystery Item" is/)).toBeVisible();
  await box.getByRole("button", { name: "Remove line" }).last().click(); await box.getByRole("button", { name: "Add to stock" }).click();
  await expect(page.getByText("Stock added")).toBeVisible();
});

test("fits a small phone, and works in Telugu", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.goto("/"); await fits(); await shot(page, "home-phone");
  await demo(page);
  for (const t of ["Khata", "Stock", "Orders", "Report", "Settings"]) { await tab(page, t); await page.waitForTimeout(500); await fits(); await shot(page, `phone-${t}`); }
  await page.getByLabel("Language for billing").selectOption("te");
  await tab(page, "బిల్లు"); await say(page, "రమేష్ ఖాతాలో రెండు కిలోల బియ్యం"); await expect(page.getByTestId("heard")).toContainText("Ramesh"); await fits(); await shot(page, "phone-bill");
  await page.setViewportSize({ width: 1280, height: 800 }); await page.goto("/"); await shot(page, "home");
  expect(errors).toEqual([]);
});

test("other websites and strangers are blocked", async ({ page, request }) => {
  const url = `/api/shop/${randomUUID()}/snapshot`;
  expect((await request.post(url, { data: {}, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  expect((await request.post(url, { data: {}, headers: { origin: "http://localhost:3210" } })).status()).toBe(401);
  await signup(page, "Stranger");
  expect(await page.evaluate(async (u) => (await fetch(u, { method: "POST", body: "{}" })).status, url)).toBe(403);
});
