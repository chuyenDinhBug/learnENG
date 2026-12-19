import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Automates the manual steps a person does in the ChatGPT web app: open a chat, paste a prompt, wait for the answer and
// copy it back. It drives a dedicated Chrome profile that the user signs in to once; no token or cookie is read or stored
// by this project. It depends on ChatGPT's page structure, so the selectors below are the part that may need updating.

export class ChatGptWebError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const CHATGPT_URL = 'https://chatgpt.com/';
const PROFILE_DIR = path.join(os.homedir(), '.vocab-study', 'chatgpt-profile');

// ChatGPT serves different front ends to signed-in and signed-out visitors, so each element has more than one selector.
const SELECTORS = {
  input: '#prompt-textarea:visible, textarea[placeholder="Ask ChatGPT"]:visible',
  send: 'button[data-testid="send-button"]:visible, button[aria-label="Send message"]:visible',
  stop: 'button[data-testid="stop-button"], button[aria-label="Stop generating"], button[aria-label="Stop streaming"]',
  assistant: '[data-message-author-role="assistant"], [data-assistant-markdown-root]',
  newChat: 'a:has-text("New chat"):visible, button:has-text("New chat"):visible',
  // Signed-out ChatGPT asks this before it drops the conversation it keeps for the visitor; that chat is only ours.
  clearChat: 'a:has-text("Clear chat"), button:has-text("Clear chat")',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const DEBUG_PORT = 9333;
const OFFSCREEN = -32000;
// Where to look for a Chromium browser, most preferred first. CHROME_PATH overrides everything. Edge is a fallback on
// Windows because it ships with the system and takes the same flags.
export function browserCandidates(env = process.env, platform = process.platform) {
  const win = (root, ...parts) => (root ? path.win32.join(root, ...parts) : undefined);
  const list = platform === 'win32'
    ? [
        env.CHROME_PATH,
        win(env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        win(env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
        win(env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        win(env['PROGRAMFILES(X86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        win(env.PROGRAMFILES, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      ]
    : platform === 'darwin'
      ? [env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : [env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return list.filter(Boolean);
}

async function debuggerReady(port) {
  try {
    return (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(800) })).ok;
  } catch {
    return false;
  }
}

// Google refuses to sign in inside a browser that Playwright launches itself (it passes automation flags). Starting
// Chrome as an ordinary process with a debugging port on a dedicated profile, then attaching to it, avoids that: the
// window is a normal Chrome, we only control it from outside.
async function launchAttachedChrome(profileDir, port = DEBUG_PORT) {
  const { chromium } = await import('playwright');
  let child;
  if (!(await debuggerReady(port))) {
    const executable = browserCandidates().find((candidate) => fs.existsSync(candidate));
    if (!executable) throw new Error('Không tìm thấy Google Chrome hoặc Microsoft Edge. Đặt biến môi trường CHROME_PATH tới file chạy trình duyệt.');
    fs.mkdirSync(profileDir, { recursive: true });
    const chromeArgs = [
      `--user-data-dir=${profileDir}`,
      `--remote-debugging-port=${port}`,
      '--remote-debugging-address=127.0.0.1',
      '--no-first-run',
      '--no-default-browser-check',
      '--start-minimized',
      // Park the window far outside the screen while it starts, so it is never in front of the person. It is moved back
      // on screen only if sign-in is needed.
      `--window-position=${OFFSCREEN},${OFFSCREEN}`,
      '--window-size=900,700',
      'about:blank',
    ];
    const bundle = process.platform === 'darwin' ? executable.match(/^(.*?\.app)\/Contents\/MacOS\//)?.[1] : undefined;
    // On macOS `open -j -g` starts the app hidden and in the background, so no window ever flashes in front of the user.
    // (Chrome ignores --start-minimized there.) The process that `open` starts exits at once, so we stop Chrome through
    // DevTools later instead of by pid.
    child = bundle
      ? spawn('open', ['-n', '-j', '-g', '-a', bundle, '--args', ...chromeArgs], { stdio: 'ignore' })
      : spawn(executable, chromeArgs, { stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    for (let attempt = 0; attempt < 40 && !(await debuggerReady(port)); attempt += 1) await sleep(500);
    if (!(await debuggerReady(port))) {
      child.kill();
      throw new Error('Chrome không phản hồi cổng điều khiển. Đóng các cửa sổ Chrome dùng profile này rồi thử lại.');
    }
  }
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0] ?? (await browser.newContext());
  // Minimise the first window the moment we are attached, before anything has loaded in it.
  const first = context.pages()[0];
  if (first) await setWindowState(first, 'minimized');
  return {
    newPage: () => context.newPage(),
    on: (event, handler) => browser.on(event === 'close' ? 'disconnected' : event, handler),
    close: async () => {
      // browser.close() on a CDP connection only disconnects, so ask Chrome itself to quit (only if we started it).
      if (child) {
        try {
          const session = await browser.newBrowserCDPSession();
          await session.send('Browser.close');
        } catch { /* already gone */ }
        child.kill();
      }
      await browser.close().catch(() => {});
    },
  };
}

// Chrome DevTools can minimise or restore the window that holds a page. Best effort: a failure only leaves it as is.
async function setWindowState(page, windowState) {
  try {
    const session = await page.context().newCDPSession(page);
    const { windowId } = await session.send('Browser.getWindowForTarget');
    const bounds = windowState === 'normal' ? { windowState, left: 80, top: 60, width: 1000, height: 760 } : { windowState };
    await session.send('Browser.setWindowBounds', { windowId, bounds });
    await session.detach().catch(() => {});
    if (windowState === 'normal') await page.bringToFront().catch(() => {});
  } catch { /* not supported here */ }
}

export function createChatGptWebDriver({
  launch,
  profileDir = PROFILE_DIR,
  loginWaitMs = 300_000,
  showAfterMs = 5_000,
  answerTimeoutMs = 240_000,
  pollMs = 700,
  stableMs = 2_500,
} = {}) {
  let context;
  let launching;
  // One tab is reused for every request. Opening a new tab per batch makes the browser raise its (minimised) window.
  let workPage;

  async function getContext() {
    if (context) return context;
    launching ??= (async () => {
      const open = launch ?? launchAttachedChrome;
      const created = await open(profileDir);
      created.on?.('close', () => { context = undefined; launching = undefined; workPage = undefined; });
      context = created;
      return created;
    })().catch((error) => {
      launching = undefined;
      throw new ChatGptWebError('BROWSER_UNAVAILABLE', `Không mở được Chrome: ${error instanceof Error ? error.message : 'lỗi không rõ'}`);
    });
    return launching;
  }

  async function ask(prompt, { signal } = {}) {
    const ctx = await getContext();
    if (!workPage || workPage.isClosed()) {
      workPage = ctx.pages?.().find((candidate) => !candidate.isClosed() && candidate.url() === 'about:blank') ?? (await ctx.newPage());
    }
    const page = workPage;
    const aborted = () => signal?.aborted;
    try {
      await page.goto(CHATGPT_URL, { waitUntil: 'domcontentloaded' });
      // Signed-out chat needs no interaction, so keep the window out of the way unless sign-in turns out to be needed.
      await setWindowState(page, 'minimized');
      let shown = false;
      // The window stays on the login page while the person signs in. Give up only when they close it, cancel, or
      // take too long.
      const loginStart = Date.now();
      const loginDeadline = loginStart + loginWaitMs;
      for (;;) {
        if (aborted()) throw new ChatGptWebError('ABORTED', 'Đã hủy.');
        if (page.isClosed()) throw new ChatGptWebError('WINDOW_CLOSED', 'Cửa sổ ChatGPT đã bị đóng.');
        if (!shown && Date.now() - loginStart >= showAfterMs) {
          shown = true;
          await setWindowState(page, 'normal');
        }
        try {
          const clear = page.locator(SELECTORS.clearChat);
          if (await clear.count()) await clear.first().click({ timeout: 2_000 }).catch(() => {});
          await page.waitForSelector(SELECTORS.input, { timeout: Math.min(1_500, Math.max(50, loginDeadline - Date.now())) });
          break;
        } catch {
          if (page.isClosed()) throw new ChatGptWebError('WINDOW_CLOSED', 'Cửa sổ ChatGPT đã bị đóng.');
          if (Date.now() >= loginDeadline) throw new ChatGptWebError('LOGIN_REQUIRED', 'Chờ đăng nhập ChatGPT quá lâu. Đăng nhập trong cửa sổ Chrome rồi bấm dịch lại.');
          await sleep(100);
        }
      }
      if (shown) await setWindowState(page, 'minimized');
      // Every request must start in an empty conversation, otherwise the history piles up until it no longer fits in
      // ChatGPT's context. Signed-out ChatGPT keeps the last chat, so open a new one and confirm the clear prompt.
      for (let attempt = 0; attempt < 3 && (await page.locator(SELECTORS.assistant).count()); attempt += 1) {
        await page.locator(SELECTORS.newChat).first().click({ timeout: 3_000 }).catch(() => {});
        await sleep(600);
        const clear = page.locator(SELECTORS.clearChat);
        if (await clear.count()) await clear.first().click({ timeout: 3_000 }).catch(() => {});
        await sleep(800);
      }
      if (await page.locator(SELECTORS.assistant).count()) {
        throw new ChatGptWebError('NEW_CHAT_FAILED', 'Không mở được cuộc trò chuyện mới trong ChatGPT. Hãy bấm "New chat" trong cửa sổ ChatGPT rồi thử lại.');
      }
      const before = 0;
      await page.locator(SELECTORS.input).fill(prompt);
      await page.locator(SELECTORS.send).click({ timeout: 10_000 });

      const deadline = Date.now() + answerTimeoutMs;
      let last = '';
      let lastChange = Date.now();
      while (Date.now() < deadline) {
        if (aborted()) throw new ChatGptWebError('ABORTED', 'Đã hủy.');
        await sleep(pollMs);
        const count = await page.locator(SELECTORS.assistant).count();
        if (count <= before) continue;
        const text = (await page.locator(SELECTORS.assistant).nth(count - 1).innerText()).trim();
        const generating = await page.locator(SELECTORS.stop).count();
        if (text !== last) { last = text; lastChange = Date.now(); }
        if (text && !generating && Date.now() - lastChange >= stableMs) return text;
      }
      throw new ChatGptWebError('TIMEOUT', 'ChatGPT trả lời quá lâu. Thử lại với bài ngắn hơn.');
    } catch (error) {
      if (!(error instanceof ChatGptWebError) && page.isClosed()) throw new ChatGptWebError('WINDOW_CLOSED', 'Cửa sổ ChatGPT đã bị đóng.');
      throw error;
    }
  }

  // Runs `fn(page)` on a second, separate tab of the same browser window (used for dictionary lookups), so the ChatGPT tab
  // and its conversation are left alone. The tab is reused between calls and the window stays minimised.
  let toolPage;
  async function usePage(fn) {
    const ctx = await getContext();
    if (!toolPage || toolPage.isClosed()) {
      toolPage = await ctx.newPage();
      await setWindowState(toolPage, 'minimized');
    }
    const page = toolPage;
    return fn(page, { show: () => setWindowState(page, 'normal'), hide: () => setWindowState(page, 'minimized') });
  }

  async function close() {
    const ctx = context;
    workPage = undefined;
    toolPage = undefined;
    context = undefined;
    launching = undefined;
    await ctx?.close().catch(() => {});
  }

  return { ask, usePage, close };
}
