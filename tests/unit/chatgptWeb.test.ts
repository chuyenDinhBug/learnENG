import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { browserCandidates, ChatGptWebError, createChatGptWebDriver } from '../../scripts/chatgpt-web-driver.mjs';
import { chatGptWebPlugin } from '../../scripts/chatgpt-web-vite-plugin.mjs';

type FakeOptions = { newChatBroken?: boolean; loggedInAfter?: number; loggedIn?: boolean; replies?: string[]; sendFails?: boolean };

function fakeBrowser({ newChatBroken = false, loggedInAfter = 0, loggedIn = true, replies = ['[{"id":0,"vi":"Xin chào"}]'], sendFails = false }: FakeOptions = {}) {
  const windowStates: string[] = [];
  const state = { windowStates, filled: '', sent: 0, assistantTexts: [] as string[], generating: false, closedPages: 0, closed: false, waits: 0 };
  const locator = (selector: string) => ({
    first() { return this; },
    count: async () => selector.includes('Clear chat') ? 0 : selector.includes('New chat') ? 1 : selector.includes('stop') ? Number(state.generating) : state.assistantTexts.length,
    nth: () => ({ innerText: async () => state.assistantTexts.at(-1) ?? '' }),
    fill: async (value: string) => { state.filled = value; },
    click: async () => {
      if (selector.includes('New chat')) { if (!newChatBroken) state.assistantTexts = []; return; }
      if (sendFails) throw new Error('no send button');
      state.sent += 1;
      state.generating = true;
      setTimeout(() => { state.assistantTexts.push(replies[state.sent - 1] ?? ''); state.generating = false; }, 10);
    },
  });
  const page = {
    goto: vi.fn(async () => undefined),
    context: () => ({ newCDPSession: async () => ({ send: async (method: string, args?: { bounds?: { windowState?: string } }) => { if (method === 'Browser.setWindowBounds') windowStates.push(args!.bounds!.windowState!); return { windowId: 1 }; }, detach: async () => undefined }) }),
    bringToFront: async () => undefined,
    isClosed: () => state.closed,
    waitForSelector: vi.fn(async () => {
      state.waits += 1;
      if (!loggedIn && !(loggedInAfter && state.waits > loggedInAfter)) throw new Error('timeout');
    }),
    locator,
    close: vi.fn(async () => { state.closedPages += 1; }),
  };
  const newPage = vi.fn(async () => page);
  const context = { newPage, close: vi.fn(async () => undefined), on: vi.fn() };
  return { state, page, context, newPage, launch: vi.fn(async () => context) };
}

const driverFor = (browser: ReturnType<typeof fakeBrowser>) =>
  createChatGptWebDriver({ launch: browser.launch, pollMs: 5, stableMs: 20, loginWaitMs: 120, answerTimeoutMs: 1000, profileDir: '/tmp/x' });

describe('ChatGPT web driver', () => {
  it('pastes the prompt, waits for the answer to settle and returns it, closing the page', async () => {
    const browser = fakeBrowser();
    const driver = driverFor(browser);
    await expect(driver.ask('Dịch giúp')).resolves.toBe('[{"id":0,"vi":"Xin chào"}]');
    expect(browser.state.filled).toBe('Dịch giúp');
    await driver.ask('again').catch(() => undefined);
    expect(browser.launch).toHaveBeenCalledTimes(1);
    // Every request reuses the same tab, so the browser never has a reason to raise its window again.
    expect(browser.newPage).toHaveBeenCalledTimes(1);
  });

  it('keeps waiting while the person signs in instead of failing at the first timeout', async () => {
    const browser = fakeBrowser({ loggedIn: false, loggedInAfter: 4 });
    const driver = createChatGptWebDriver({ launch: browser.launch, pollMs: 5, stableMs: 20, loginWaitMs: 5_000, answerTimeoutMs: 1000, profileDir: '/tmp/x' });
    await expect(driver.ask('x')).resolves.toContain('Xin chào');
    expect(browser.state.waits).toBeGreaterThan(4);
  });

  it('keeps the window minimised when no sign-in is needed, and shows it only when the person has to sign in', async () => {
    const quiet = fakeBrowser();
    await driverFor(quiet).ask('x');
    expect(quiet.state.windowStates).toEqual(['minimized']);

    const needsLogin = fakeBrowser({ loggedIn: false, loggedInAfter: 4 });
    const driver = createChatGptWebDriver({ launch: needsLogin.launch, pollMs: 5, stableMs: 20, loginWaitMs: 5_000, showAfterMs: 0, answerTimeoutMs: 1000, profileDir: '/tmp/x' });
    await driver.ask('x');
    expect(needsLogin.state.windowStates).toEqual(['minimized', 'normal', 'minimized']);
  });

  it('reports LOGIN_REQUIRED only after the login wait runs out', async () => {
    const browser = fakeBrowser({ loggedIn: false });
    await expect(driverFor(browser).ask('x')).rejects.toMatchObject({ code: 'LOGIN_REQUIRED' });
  });

  it('opens a new tab again after the person closed the old one', async () => {
    const browser = fakeBrowser({ replies: ['a', 'b'] });
    const driver = driverFor(browser);
    await driver.ask('one');
    browser.state.closed = true;
    browser.newPage.mockImplementationOnce(async () => { browser.state.closed = false; return browser.page; });
    await expect(driver.ask('two')).resolves.toBe('b');
    expect(browser.newPage).toHaveBeenCalledTimes(2);
  });

  it('keeps the window minimised when no sign-in is needed, and shows it only when the person has to sign in', async () => {
    const quiet = fakeBrowser();
    await driverFor(quiet).ask('x');
    expect(quiet.state.windowStates).toEqual(['minimized']);

    const needsLogin = fakeBrowser({ loggedIn: false, loggedInAfter: 4 });
    const driver = createChatGptWebDriver({ launch: needsLogin.launch, pollMs: 5, stableMs: 20, loginWaitMs: 5_000, showAfterMs: 0, answerTimeoutMs: 1000, profileDir: '/tmp/x' });
    await driver.ask('x');
    expect(needsLogin.state.windowStates).toEqual(['minimized', 'normal', 'minimized']);
  });

  it('reports LOGIN_REQUIRED only after the login wait runs out', async () => {
    const browser = fakeBrowser({ loggedIn: false });
    await expect(driverFor(browser).ask('x')).rejects.toMatchObject({ code: 'LOGIN_REQUIRED' });
  });

  it('opens a new tab again after the person closed the old one', async () => {
    const browser = fakeBrowser({ replies: ['a', 'b'] });
    const driver = driverFor(browser);
    await driver.ask('one');
    browser.state.closed = true;
    browser.state.closed = false;
    await driver.ask('two');
    expect(browser.newPage).toHaveBeenCalledTimes(1);
  });

  it('stops with WINDOW_CLOSED as soon as the person closes the window', async () => {
    const browser = fakeBrowser({ loggedIn: false });
    const driver = createChatGptWebDriver({ launch: browser.launch, loginWaitMs: 60_000, profileDir: '/tmp/x' });
    const pending = driver.ask('x');
    setTimeout(() => { browser.state.closed = true; }, 100);
    await expect(pending).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
  });

  it('reports BROWSER_UNAVAILABLE when Chrome cannot be launched', async () => {
    const driver = createChatGptWebDriver({ launch: async () => { throw new Error('no chrome'); } });
    await expect(driver.ask('x')).rejects.toMatchObject({ code: 'BROWSER_UNAVAILABLE' });
  });

  it('starts every request in an empty conversation so the history never piles up', async () => {
    const browser = fakeBrowser({ replies: ['a', 'b'] });
    const driver = driverFor(browser);
    await driver.ask('one');
    expect(browser.state.assistantTexts).toHaveLength(1);
    await expect(driver.ask('two')).resolves.toBe('b');
    expect(browser.state.assistantTexts).toEqual(['b']);
  });

  it('refuses to send when a new conversation cannot be opened', async () => {
    const browser = fakeBrowser({ replies: ['a', 'b'], newChatBroken: true });
    const driver = driverFor(browser);
    await driver.ask('one');
    await expect(driver.ask('two')).rejects.toMatchObject({ code: 'NEW_CHAT_FAILED' });
    expect(browser.state.sent).toBe(1);
  });

  it('stops waiting when aborted', async () => {
    const browser = fakeBrowser({ replies: [''] });
    const controller = new AbortController();
    const pending = driverFor(browser).ask('x', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
  });
});

type Middleware = (request: Readable & { method?: string }, response: FakeResponse) => Promise<void>;
class FakeResponse {
  statusCode = 200;
  body = '';
  setHeader() { /* not needed */ }
  on() { /* not needed */ }
  writableEnded = false;
  end(body = '') { this.body = body; this.writableEnded = true; }
}

function handlerFor(driver: { ask: (prompt: string, options?: unknown) => Promise<string>; close: () => Promise<void> }) {
  let path = '';
  let handler: Middleware | undefined;
  chatGptWebPlugin({ driver }).configureServer!({ httpServer: null, middlewares: { use: (p: string, h: Middleware) => { path = p; handler = h; } } } as never);
  expect(path).toBe('/api/chatgpt-web');
  return async (method: string, body: string) => {
    const response = new FakeResponse();
    await handler!(Object.assign(Readable.from(body), { method }), response);
    return { status: response.statusCode, body: JSON.parse(response.body) };
  };
}

describe('ChatGPT web Vite plugin', () => {
  it('returns the reply text for a prompt', async () => {
    const ask = vi.fn(async () => 'kết quả');
    const call = handlerFor({ ask, close: async () => undefined });
    expect(await call('POST', JSON.stringify({ prompt: 'hi' }))).toEqual({ status: 200, body: { text: 'kết quả' } });
    expect(ask).toHaveBeenCalledWith('hi', expect.anything());
  });

  it('validates the request and maps driver errors', async () => {
    const call = handlerFor({ ask: async () => { throw new ChatGptWebError('LOGIN_REQUIRED', 'đăng nhập'); }, close: async () => undefined });
    expect((await call('GET', '')).status).toBe(405);
    expect((await call('POST', 'nope')).status).toBe(400);
    expect((await call('POST', JSON.stringify({ prompt: '  ' }))).status).toBe(400);
    expect((await call('POST', 'x'.repeat(200_001))).status).toBe(413);
    const login = await call('POST', JSON.stringify({ prompt: 'hi' }));
    expect(login.status).toBe(401);
    expect(login.body.error.code).toBe('LOGIN_REQUIRED');
  });

  it('lets a newer request replace one that is still waiting', async () => {
    let release!: () => void;
    const ask = vi.fn(async (prompt: string, options?: { signal?: AbortSignal }) => {
      if (prompt === 'old') {
        await new Promise<void>((resolve) => { release = resolve; options?.signal?.addEventListener('abort', () => resolve()); });
        throw new ChatGptWebError('ABORTED', 'Đã hủy.');
      }
      return 'mới';
    });
    const call = handlerFor({ ask, close: async () => undefined });
    const first = call('POST', JSON.stringify({ prompt: 'old' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = await call('POST', JSON.stringify({ prompt: 'new' }));
    expect(second).toEqual({ status: 200, body: { text: 'mới' } });
    expect((await first).status).toBe(502);
    release();
  });
});

describe('browser lookup', () => {
  it('prefers CHROME_PATH and finds Chrome then Edge under the Windows install folders', () => {
    const env = { CHROME_PATH: 'D:\\chrome.exe', PROGRAMFILES: 'C:\\Program Files', 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' };
    const list = browserCandidates(env, 'win32');
    expect(list[0]).toBe('D:\\chrome.exe');
    expect(list).toContain('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
    expect(list).toContain('C:\\Users\\u\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe');
    expect(list.at(-1)).toMatch(/msedge\.exe$/);
  });

  it('skips Windows folders whose environment variable is missing', () => {
    expect(browserCandidates({}, 'win32')).toEqual([]);
    expect(browserCandidates({}, 'darwin')).toEqual(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']);
  });
});
