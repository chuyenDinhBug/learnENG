import { chromium } from "playwright";

const word = process.argv[2] ?? "abandon";
const out = process.argv[3];

const browser = await chromium.launch({
  headless: process.env.HEADLESS !== "0",
  args: [
    "--disable-blink-features=AutomationControlled",
    "--disable-features=IsolateOrigins,site-per-process",
    "--no-sandbox",
  ],
});
const context = await browser.newContext({
  userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36",
  locale: "en-US",
  timezoneId: "America/New_York",
  viewport: { width: 1366, height: 900 },
});
await context.addInitScript(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  Object.defineProperty(navigator, "languages", { get: () => ["en-US", "en"] });
  Object.defineProperty(navigator, "plugins", { get: () => [1, 2, 3, 4, 5] });
  window.chrome = window.chrome || { runtime: {} };
});
const page = await context.newPage();
const url = `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(word)}`;
console.log("GET", url);
const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
console.log("status", response?.status(), "finalUrl", page.url().slice(0, 90));
for (let attempt = 1; attempt <= 8; attempt += 1) {
  const status = await page.evaluate(() => document.location.href.includes("__cf_chl") ? 403 : 200);
  if (status === 200 && (await page.locator(".entry-body").count()) > 0) break;
  console.log(`waiting for challenge... attempt ${attempt}/8`);
  await page.waitForTimeout(2500);
}
console.log("after wait:", page.url().slice(0, 90));
const bodyText = await page.evaluate(() => document.body?.innerText?.slice(0, 500));
console.log("BODY TEXT SAMPLE:\n", bodyText);
if (out) {
  const { writeFile } = await import("node:fs/promises");
  await writeFile(out, await page.content(), "utf8");
  console.log("saved html len", (await import("node:fs/promises")).stat ? (await import("node:fs/promises")).readFile(out, "utf8").length : "?");
}
await browser.close();