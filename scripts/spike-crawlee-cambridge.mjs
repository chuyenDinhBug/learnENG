import { PlaywrightCrawler, Configuration } from "crawlee";

const words = ["abandon", "ability", "book", "sound", "discover", "company", "free"];

const results = [];
const crawler = new PlaywrightCrawler({
  maxRequestsPerCrawl: 40,
  maxConcurrency: 2,
  requestHandlerTimeoutSecs: 40,
  navigationTimeoutSecs: 40,
  requestHandler: async ({ request, page, response }) => {
    let state = "";
    let detected = await page.locator(".entry-body").count();
    if (detected === 0) {
      const bodyText = (await page.evaluate(() => document.body?.innerText ?? "")).slice(0, 120);
      detected = bodyText.toLowerCase().includes("security verification") ? -1 : detected;
    }
    state = detected > 0 ? "OK" : detected === -1 ? "BLOCKED-cloudflare" : "NO-ENTRY";
    const title = await page.title().catch(() => "");
    results.push({ word: request.label, status: response?.status() ?? 0, state, title: title.slice(0, 60) });
  },
  failedRequestHandler: async ({ request, error }) => {
    results.push({ word: request.label, status: "ERR", state: "FAILED", error: String(error).slice(0, 80) });
  },
}, new Configuration({ persistStorage: false }));

await crawler.run(words.map(word => ({ url: `https://dictionary.cambridge.org/dictionary/english/${word}`, label: word })));
console.table(results);