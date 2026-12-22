import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import {
  WINDOW_CMD_SOURCE,
  matchCreatorEndpoint,
  type RuntimeMessage,
  type RuntimeResponse,
  type WindowCapturedMessage,
} from '../src/extension/protocol';

afterEach(() => vi.unstubAllGlobals());

it('matches only declared creator API hosts and complete paths', () => {
  const path = '/kolugc_hch/common/v1/data/get_user_info';
  const host = 'api-micreator.mihoyo.com';
  expect(matchCreatorEndpoint(`https://${host}${path}?lang=zh-cn`)).toBe('get_user_info');
  expect(matchCreatorEndpoint(`https://sg-api-hoyocreators.hoyoverse.com${path}/`)).toBe('get_user_info');
  expect(matchCreatorEndpoint(`http://${host}${path}`)).toBeNull();
  expect(matchCreatorEndpoint(`https://${host}.example.com${path}`)).toBeNull();
  expect(matchCreatorEndpoint(`https://${host}/?redirect=${path}`)).toBeNull();
  expect(matchCreatorEndpoint(`https://${host}${path}_other`)).toBeNull();
});

it('keeps local actions out of the full-sync cooldown and limits page settings', async () => {
  let receive!: (msg: RuntimeMessage, sender: object, respond: (res: RuntimeResponse) => void) => void;
  const write = vi.fn();
  vi.stubGlobal('chrome', {
    runtime: {
      onMessage: { addListener: (fn: typeof receive) => { receive = fn; } },
      getURL: () => 'chrome-extension://demo/app.html',
    },
    storage: { local: { get: async () => ({}), set: write } },
    tabs: { query: async () => [], create: vi.fn() },
  });
  await import('../src/extension/background');
  const fromPage = (msg: RuntimeMessage) => new Promise<RuntimeResponse>((resolve) =>
    receive(msg, { url: 'https://act.mihoyo.com/miliastra_wonderland/developer' }, resolve)
  );
  expect((await fromPage({ type: 'GET_STATE' })).ok).toBe(false);
  expect((await fromPage({ type: 'EXPORT_BACKUP' })).ok).toBe(false);
  const send = (msg: RuntimeMessage) => new Promise<RuntimeResponse>((resolve) =>
    receive(msg, {}, resolve)
  );
  expect((await fromPage({ type: 'GET_LINK_SETTINGS' })).data).toEqual({
    inPageLinkEnabled: true, locale: 'auto',
  });
  expect((await send({ type: 'OPEN_DASHBOARD' })).ok).toBe(true);
  expect((await send({ type: 'DELETE_ANCHOR', anchorId: 'demo' })).ok).toBe(true);
  expect((await send({ type: 'DELETE_REVIEW_BOOKMARK', bookmarkId: 'demo' })).ok).toBe(true);
  const result = await send({ type: 'TRIGGER_FULL_SYNC' });
  expect(result.ok).toBe(false);
  expect(result.cooldownUntil).toBeUndefined();
  expect(write).not.toHaveBeenCalled();
});

it('posts each sync response once and treats API login errors as failures', async () => {
  let receive!: (event: Partial<MessageEvent>) => void;
  let done!: () => void;
  const messages: WindowCapturedMessage[] = [];
  const origin = 'https://act.mihoyo.com';
  let retcode = 0;
  const page = {
    location: { origin, hostname: 'act.mihoyo.com', href: origin },
    fetch: vi.fn(async () => Response.json({ retcode, data: {} })),
    addEventListener: (_event: string, fn: typeof receive) => { receive = fn; },
    postMessage: (msg: WindowCapturedMessage) => {
      messages.push(msg);
      if (msg.kind !== 'API_RESPONSE') done();
    },
  };
  const originalFetch = page.fetch;
  vi.stubGlobal('window', page);
  vi.stubGlobal('XMLHttpRequest', class {});
  await import('../src/extension/content-main');
  const data = {
    source: WINDOW_CMD_SOURCE, kind: 'ACTIVE_SYNC_REQUEST',
    region: 'cn_gf01', uid: 'demo', minimalMode: true,
  };
  receive({ origin, source: null, data });
  expect(originalFetch).not.toHaveBeenCalled();
  const run = () => new Promise<void>((resolve) => {
    done = resolve;
    receive({ origin, source: window, data });
  });
  await run();
  expect(messages.map((msg) => msg.endpointKind ?? msg.kind)).toEqual([
    'basic_info', 'get_user_info', 'get_level_detail', 'SYNC_DONE',
  ]);
  retcode = -100;
  messages.length = 0;
  await run();
  expect(messages.map((msg) => msg.kind)).toEqual(['SYNC_ERROR']);
});
