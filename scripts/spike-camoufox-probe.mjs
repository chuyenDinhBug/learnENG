import { Camoufox } from "camoufox-js";

const words = "abandon ability book sound discover company free".split(" ").slice(0, Number(process.argv[2] ?? 7));

const browser = await Camoufox({
  headless: process.env.CAMOUFOX_HEADFUL === "1" ? false : true,
  humanize: true,
  os: "macos",
  screen: { width: 1440, height: 900 },
});

const safeEval = async (page, fn, fallback = null) => {
  try { return await page.evaluate(fn); } catch { return fallback; }
};

const results = [];
for (const word of words) {
  const page = await browser.newPage();
  const url = `https://dictionary.cambridge.org/dictionary/english/${word}`;
  let status = 0;
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    status = response?.status() ?? 0;
  } catch {
    results.push({ word, status: "ERR", state: "FAILED" });
    await page.close();
    continue;
  }
  let state = "BLOCKED";
  let snippet = "";
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const body = await safeEval(page, () => document.body?.innerText ?? "");
    const entryCount = await safeEval(page, () => document.querySelectorAll(".entry-body").length, 0);
    if (entryCount > 0) {
      state = "OK";
      snippet = await safeEval(page, () => {
        const def = document.querySelector(".def")?.innerText ?? "";
        const cefr = [...document.querySelectorAll(".dch-t, .pos-body [data-cefr], .c1 [data-cefr]")].slice(0, 4).map(el => el.innerText || "").join(",");
        const ipa = [...document.querySelectorAll(".pron .ipa")].slice(0, 2).map(el => el.innerText || "").join(" / ");
        const examp = document.querySelector(".examp")?.innerText ?? "";
        return `DEF: ${def.slice(0, 90)} | CEFR: ${cefr} | IPA: ${ipa} | EX: ${examp.slice(0, 70)}`;
      }, "");
      break;
    }
    if (body?.toLowerCase().includes("security verification") || typeof page.url() === "string" && page.url().includes("__cf_chl")) {
      state = "VERIFYING";
      await page.waitForTimeout(2500);
      continue;
    }
    state = "NO-ENTRY";
    break;
  }
  const title = await safeEval(page, () => document.title, "");
  results.push({ word, status, state, title: String(title).slice(0, 48), snippet: snippet.slice(0, 130) });
  console.log("%s %s %-9s %-48s %s", word, status, state, String(title).slice(0, 48), snippet.slice(0, 130));
  await page.close();
}
console.table(results.map(({ word, status, state, title }) => ({ word, status, state, title })));
await browser.close();