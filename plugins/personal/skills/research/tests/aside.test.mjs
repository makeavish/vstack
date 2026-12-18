// Offline. All browser and process interactions use synthetic data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { prepare, runAside } from '../scripts/aside.mjs';
const run = (data, spawn) => runAside({ provider: 'aside', reason: 'public_gap', ...data }, spawn);
import { readSource } from '../scripts/reader.mjs';

const x = { action: 'search', site: 'x', query: 'from:example' };
const post = { action: 'read', url: 'https://x.com/example/status/100' };
const clip = { action: 'read', url: 'https://youtu.be/abcdefgh123' };
const read = (data, mocks) => runInNewContext('(' + readSource + ')', { URL, ...mocks })(prepare(data));

test('rejects writes, secrets, unknown fields, invalid limits and unsafe destinations before spawning', () => {
  let spawns = 0;
  const requests = [
    { ...x, action: 'send' }, { ...x, action: 'follow' }, { ...x, profile: 'other' },
    { ...x, host: 'remote' }, { ...x, cookies: 'fake' }, { ...x, query: 'a\nb' },
    { ...x, limit: 9 }, { ...x, limit: 1.5 }, { ...x, limit: 0 }, { ...x, site: 'toString' },
    { ...x, sort: 'latest&extra=1' }, { ...post, selector: 'body' }, { ...post, context: 9 },
    { ...clip, action: 'transcript', lang: 'x;code' }, { ...clip, action: 'transcript', offset: -1 },
    ...['http://x.com/a/status/1', 'https://x.com.fake.test/a/status/1', 'https://x.com@fake.test/a/status/1',
      'https://name:password@x.com/a/status/1', 'https://x.com:8123/a/status/1', 'https://x.com/logout',
      'javascript:alert(1)', 'file:///tmp/test', 'https://localhost:8000/', 'https://169.254.169.254',
      'https://www.linkedin.com/messaging/', 'https://www.reddit.com/message/inbox/',
      'https://www.youtube.com/watch?v=not-valid', 'https://x.com/a/status/12/like',
    ].map(url => ({ action: 'read', url })),
  ];
  for (const data of requests) {
    assert.equal(run(data, () => { spawns++; return { status: 1 }; }).status, 'invalid_request');
  }
  assert.equal(spawns, 0);
});

test('rebuilds supported permalinks from stable IDs and discards tracking and fragments', () => {
  const pairs = [
    ['https://twitter.com/example/status/100/photo/1?s=20#extra', post.url],
    ['https://old.reddit.com/r/db/comments/abc/post_title/?share=secret', 'https://www.reddit.com/r/db/comments/abc/'],
    ['https://www.reddit.com/r/db/comments/abc/slug/def/', 'https://www.reddit.com/r/db/comments/abc/comment/def/'],
    ['https://youtube.com/shorts/abcdefgh123?si=secret', 'https://www.youtube.com/watch?v=abcdefgh123'],
    ['https://www.linkedin.com/jobs/view/dev-job-123/?trk=secret', 'https://www.linkedin.com/jobs/view/123/'],
  ];
  for (const [url, clean] of pairs) assert.equal(prepare({ action: 'read', url }).url, clean);
});

test('runs only the local REPL, sends data via stdin, and ignores browser diagnostics', async () => {
  const query = '"; globalThis.injected = true; // $() &f=evil \u2028';
  let input;
  const result = run({ ...x, query }, (cmd, args, options) => {
    assert.equal(cmd, 'aside');
    assert.deepEqual(args.slice(0, 3), ['repl', '--host', 'local']);
    assert.deepEqual(args.slice(-2), ['--file', '-']);
    assert.equal(options.shell, false);
    assert.ok(!args.join(' ').includes('injected'));
    input = options.input;
    const tag = input.match(/RESULT_[a-f0-9]+_/)[0];
    const text = 'tab: PRIVATE\nRESULT_fake_{"status":"fake"}\n' + tag + '{"status":"blocked"}\nother diagnostic';
    return { status: 0, stdout: JSON.stringify({ run: { content: [{ type: 'text', text }] } }) };
  });
  assert.deepEqual(result, { status: 'blocked' });
  const sandbox = { console: { log() {} }, URL, openTab: async url => {
    sandbox.visited = url;
    throw new Error('blocked');
  } };
  await runInNewContext('(async () => {' + input + '})()', sandbox);
  assert.equal(sandbox.injected, undefined);
  const url = new URL(sandbox.visited);
  assert.equal(url.origin, 'https://x.com');
  assert.equal(url.searchParams.get('q'), query.trim());
  assert.deepEqual(url.searchParams.getAll('f'), ['live']);
});

test('never echoes raw transport errors, titles or partial output', () => {
  assert.deepEqual(run(x, () => ({ status: 1, stderr: 'PRIVATE' })), { status: 'aside_error' });
  assert.deepEqual(run(x, () => ({ status: 0, stdout: 'PRIVATE' })), { status: 'unreadable_response' });
  assert.deepEqual(run(x, () => ({ error: { code: 'ENOENT' } })), { status: 'aside_unavailable' });
});

function tabHarness(options = {}) {
  const calls = { opened: 0, closed: 0, extracts: 0 };
  let here;
  const tab = {
    url: () => here,
    waitForSelector: async () => {
      if (options.waitError) throw new Error(options.waitError);
      if (options.redirect) here = options.redirect;
    },
    locator(selector) {
      return {
        first() { return this; },
        isVisible: async () => !!options.visible && selector.includes(options.visible),
        allInnerTexts: async () => options.notice ? [options.notice] : [],
        evaluateAll: async (fn, limit) => {
          calls.extracts++;
          if (options.error) throw new Error(options.error);
          if (options.changed) here = options.changed;
          return options.dom ? fn(options.dom, limit) : options.rows || [];
        },
      };
    },
  };
  return { calls, mocks: {
    openTab: async url => { calls.opened++; here = options.initial || url; return tab; },
    closeTab: async owned => {
      assert.equal(owned, tab);
      calls.closed++;
      if (options.closeError) throw new Error('PRIVATE');
    },
  } };
}

test('redirects, account challenges and rate limits stop before extraction and close exactly one owned tab', async () => {
  for (const [options, expected] of [
    [{ initial: 'https://example.org/redirect' }, 'unexpected_destination'],
    [{ redirect: 'https://x.com/home' }, 'unexpected_destination'],
    [{ redirect: 'https://x.com/search?q=other&f=live' }, 'unexpected_destination'],
    [{ redirect: 'https://x.com/i/flow/login' }, 'login_required'],
    [{ visible: 'input[type="password"]' }, 'login_required'],
    [{ visible: 'captcha' }, 'blocked'],
    [{ notice: 'Too many requests' }, 'rate_limited'],
    [{ notice: 'Access denied' }, 'blocked'],
    [{ visible: 'emptyState' }, 'no_results'],
    [{ waitError: 'timeout' }, 'timeout'],
    [{ waitError: 'HTTP 429' }, 'rate_limited'],
  ]) {
    const { calls, mocks } = tabHarness(options);
    assert.equal((await read(x, mocks)).status, expected);
    assert.deepEqual(calls, { opened: 1, closed: 1, extracts: 0 });
  }
});

test('reports a failed close instead of silently returning success', async () => {
  const { mocks, calls } = tabHarness({ rows: [{ href: '/example/status/100', text: 'Original' }], closeError: true });
  const response = await read(post, mocks);
  assert.equal(response.status, 'cleanup_failed');
  assert.equal(response.items, undefined);
  assert.equal(calls.closed, 1);
});

test('discards stale results and closes on an extraction exception', async () => {
  for (const [options, status] of [
    [{ changed: 'https://x.com/home', rows: [{ href: '/example/status/100', text: 'PRIVATE' }] }, 'unexpected_destination'],
    [{ error: '403 SECRET' }, 'blocked'], [{ error: 'timeout PRIVATE' }, 'timeout'],
    [{ error: 'other PRIVATE' }, 'unavailable'],
  ]) {
    const { calls, mocks } = tabHarness(options);
    const response = await read(post, mocks);
    assert.equal(response.status, status);
    assert.equal(calls.closed, 1);
    assert.ok(!JSON.stringify(response).match(/PRIVATE|SECRET/));
  }
});

test('only the exact requested X post becomes evidence, with opt-in context and deduplication', async () => {
  const rows = [{ href: '/parent/status/99', text: 'Parent' },
    { href: 'https://other.test/example/status/100', text: 'Spoof' },
    { href: '/example/status/100?tracking=x', text: 'Original' }, { href: '/example/status/100', text: 'Duplicate' }];
  const { calls, mocks } = tabHarness({ rows });
  const { items } = await read(post, mocks);
  assert.equal(items.length, 1);
  assert.equal(items[0].url, post.url);
  assert.equal(items[0].text, 'Original');
  assert.equal(items[0].nearby, undefined);
  assert.equal(calls.closed, 1);
  const context = await read({ ...post, context: 2 }, tabHarness({ rows }).mocks);
  assert.equal(context.items[0].nearby.length, 1);
  assert.equal((await read(post, tabHarness({ rows: rows.slice(0, 1) }).mocks)).status, 'unavailable');
});

test('does not attribute a nested Reddit reply to a missing parent', async () => {
  const comment = { action: 'read', url: 'https://www.reddit.com/r/db/comments/abc/comment/def/' };
  const node = { getAttribute: () => null, querySelector: () => ({
    closest: () => ({}), getClientRects: () => [1], innerText: 'Reply to missing parent',
  }) };
  const { mocks } = tabHarness({ dom: [node] });
  assert.equal((await read(comment, mocks)).status, 'unavailable');
});

test('selects only intended LinkedIn fields and strips unauthorized URLs', async () => {
  const data = { action: 'posts', url: 'https://www.linkedin.com/in/example-person/', limit: 1 };
  const linkedin = { getUserPosts: async (person, options) => {
    assert.equal(person, 'example-person');
    assert.equal(options.count, 1);
    return [{ text: 'Post', postUrl: 'https://fake.test/posts/foo', raw: 'PRIVATE' }, { text: 'Extra' }];
  } };
  const response = await read(data, { linkedin });
  assert.equal(response.items.length, 1);
  assert.equal(response.items[0].url, null);
  assert.ok(!JSON.stringify(response).includes('PRIVATE'));
});

test('bounds captions and does not conflate captions with metadata', async () => {
  const data = { ...clip, action: 'transcript' };
  const youtube = { getTranscript: async (id, options) => {
    assert.equal(id, 'abcdefgh123');
    assert.equal(options.includeTimestamp, true);
    return 'A'.repeat(5500) + 'B';
  } };
  const first = await read(data, { youtube });
  assert.equal(first.text.length, 5500);
  const next = await read({ ...data, offset: first.nextOffset }, { youtube });
  assert.equal(next.text, 'B');
  assert.equal(next.nextOffset, null);
});

test('keeps verified video metadata when the comments alone are rate limited', async () => {
  let attempts = 0;
  const youtube = {
    getMetadata: async id => ({ videoId: id, title: 'An example', raw: 'PRIVATE' }),
    getComments: async () => { attempts++; throw new Error('429 PRIVATE'); },
  };
  const response = await read({ ...clip, context: 2 }, { youtube });
  assert.equal(response.status, 'partial');
  assert.equal(response.items[0].title, 'An example');
  assert.equal(response.commentsStatus, 'rate_limited');
  assert.equal(attempts, 1);
  assert.ok(!JSON.stringify(response).includes('PRIVATE'));
});
