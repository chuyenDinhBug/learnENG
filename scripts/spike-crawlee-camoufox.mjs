import { launchOptions } from "camoufox-js";
import { firefox } from "playwright";
import { PlaywrightCrawler } from "crawlee";

const words = process.argv.slice(2);
if (!words.length) throw new Error("give words: node spike-crawlee-camoufox.mjs abandon book ...");

const seen = new Set();

const crawler = new PlaywrightCrawler({
  maxConcurrency: 2,
  maxRequestsPerCrawl: 40,
  maxRequestRetries: 3,
  navigationTimeoutSecs: 50,
  requestHandlerTimeoutSecs: 90,
  retryOnBlocked: false,
  sessionPoolOptions: { blockedStatusCodes: [] },
  browserPoolOptions: { useFingerprints: false },
  launchContext: {
    launcher: firefox,
    launchOptions: await launchOptions({
      headless: true,
      os: "macos",
      screen: { width: 1440, height: 900 },
      humanize: true,
    }),
  },
  requestHandler: async (ctx) => {
    await ctx.handleCloudflareChallenge();
    const out = [];
    let challenged = 0;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const entryCount = await ctx.page.locator(".entry-body").count();
      out.push(entryCount);
      if (entryCount > 0) break;
      const body = await ctx.page.evaluate(() => (document.body?.innerText ?? "").slice(0, 400));
      if (/security verification|Just a moment|Verify you are human/i.test(body)) challenged += 1;
      await ctx.page.waitForTimeout(2500);
    }
    const data = out.at(-1) > 0
      ? await ctx.page.evaluate(() => {
          const entry = document.querySelector(".entry-body");
          if (!entry) return null;
          const cefrCandidates = [...entry.querySelectorAll("[class*='cefr'], [class*='dch'], [class*='level'], .dch-t")]
            .slice(0, 6).map(el => `${el.tagName}.${el.className}:${el.innerText}`.slice(0, 60));
          return {
            headword: entry.querySelector(".headword")?.innerText ?? "",
            pos: entry.querySelector(".pos")?.innerText ?? "",
            ipa: [...entry.querySelectorAll(".pron .ipa")].slice(0, 2).map(el => el.innerText),
            def: entry.querySelector(".def")?.innerText ?? "",
            cefrBadges: [...entry.querySelectorAll("span, div")]
              .filter(el => /^(A1|A2|B1|B2|C1|C2)$/.test((el.innerText ?? "").trim()))
              .slice(0, 6)
              .map(el => `${el.tagName}.${el.className}:${el.innerText.trim()}`),
            examples: [...entry.querySelectorAll(".examp")].slice(0, 3).map(el => el.innerText.replace(/\s+/g, " ").slice(0, 80)),
          };
        })
      : null;
    seen.add(ctx.request.label);
    console.log(JSON.stringify({ word: ctx.request.label, status: ctx.response?.status(), entry: out.at(-1), data, challenged }));
  },
  failedRequestHandler: async ({ request, error }) => {
    console.log(JSON.stringify({ word: request.label, FAILED: String(error).slice(0, 120) }));
  },
});

await crawler.run(words.map(word => ({ url: `https://dictionary.cambridge.org/dictionary/english/${word}`, label: word })));
console.log("finished:", [...seen].join(", "));