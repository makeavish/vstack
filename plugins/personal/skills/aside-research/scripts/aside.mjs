// Run a fixed reader in the local Aside REPL. Input and output are each one JSON object.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readSource } from './reader.mjs';
import { keywords } from './requests.mjs';

function check(condition) {
  if (!condition) throw new Error('invalid_request');
}

function inputText(value, max) {
  check(typeof value === 'string' && value.trim() && value.length <= max);
  check(!/[\u0000-\u001f\u007f]/u.test(value));
  return value.trim();
}

function number(value, min, max) {
  check(Number.isInteger(value) && value >= min && value <= max);
  return value;
}

// Reconstruct the destination from known identifiers. Never navigate to a supplied URL.
function source(raw) {
  check(typeof raw === 'string' && !/[\\\s<>]|\/(?:\.|%2e){1,2}(?:\/|$)/i.test(raw));
  const url = new URL(inputText(raw, 2048));
  check(![...url.searchParams.keys()].some(k=>/(?:auth|code|signature|token|jwt|password|key|session|secret)/i.test(k)));
  check(url.protocol === 'https:' && !url.username && !url.password && !url.port);
  const host = url.hostname.replace(/^(?:www|mobile|m)\./, '');
  const path = url.pathname;
  if (host === 'x.com' || host === 'twitter.com') {
    const m = /^\/(\w{1,15}|i\/web)\/status\/(\d{1,22})(?:\/(?:photo|video)\/\d+)?\/?$/.exec(path);
    check(m);
    return { site: 'x', id: m[2], url: 'https://x.com/' + m[1] + '/status/' + m[2] };
  }
  if (host === 'reddit.com' || host === 'old.reddit.com') {
    const m = /^\/r\/(\w+)\/comments\/([a-z0-9]+)(?:\/[\w%-]+(?:\/([a-z0-9]+))?)?\/?$/i.exec(path);
    check(m);
    const root = 'https://www.reddit.com/r/' + m[1] + '/comments/' + m[2] + '/';
    const comment = m[3];
    return { site: 'reddit', id: m[2], comment, url: comment ? root + 'comment/' + comment + '/' : root };
  }
  if (host === 'youtube.com' || host === 'youtu.be') {
    const id = host === 'youtu.be' ? /^\/([\w-]+)\/?$/.exec(path)?.[1]
      : path === '/watch' && url.searchParams.getAll('v').length === 1 ? url.searchParams.get('v')
      : /^\/(?:shorts|live|embed)\/([\w-]+)\/?$/.exec(path)?.[1];
    check(id && /^[\w-]{11}$/.test(id));
    return { site: 'youtube', id, url: 'https://www.youtube.com/watch?v=' + id };
  }
  if (host === 'linkedin.com') {
    const job = /^\/jobs\/view\/(?:[\w-]+-)?(\d+)\/?$/.exec(path);
    if (job) return { site: 'linkedin', id: job[1], url: 'https://www.linkedin.com/jobs/view/' + job[1] + '/' };
    const person = /^\/in\/([\w-]+)\/?$/.exec(path);
    if (person) return { site: 'linkedin', person: person[1] };
  }
  throw new Error('unsupported_link');
}

export function prepare(data) {
  check(data && typeof data === 'object' && !Array.isArray(data));
  const { action, site, limit = 5, context = 0 } = data;
  const keys = (...allowed) => check(Object.keys(data).every(key => allowed.includes(key)));
  if (action === 'search') {
    keys('action', 'site', 'query', 'limit', 'sort');
    const query = keywords(inputText(data.query, 180));
    const request = { action, site, query, limit: number(limit, 1, 8) };
    if (site === 'x' || site === 'reddit') {
      const isX = site === 'x';
      const sort = data.sort ?? (isX ? 'latest' : 'relevance');
      check((isX ? ['latest', 'top'] : ['new', 'relevance', 'top']).includes(sort));
      const url = new URL(isX ? 'https://x.com/search' : 'https://www.reddit.com/search/');
      url.searchParams.set('q', query);
      if (isX && sort === 'latest') url.searchParams.set('f', 'live');
      if (!isX) {
        url.searchParams.set('type', 'posts');
        url.searchParams.set('sort', sort);
      }
      request.url = url.href;
    } else check(['youtube', 'linkedin'].includes(site) && data.sort === undefined);
    return request;
  }
  const target = source(data.url);
  if (action === 'posts') {
    keys('action', 'url', 'limit');
    check(target.person);
    return { action, ...target, limit: number(limit, 1, 8) };
  }
  if (action === 'transcript') {
    keys('action', 'url', 'lang', 'offset');
    check(target.site === 'youtube');
    const lang = data.lang === undefined ? undefined : inputText(data.lang, 24);
    if (lang) check(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(lang));
    return { action, ...target, lang, offset: number(data.offset ?? 0, 0, 1_000_000) };
  }
  keys('action', 'url', 'context');
  check(action === 'read' && target.id);
  if (target.site === 'linkedin' || target.comment) check(context === 0);
  return { action, ...target, context: number(context, 0, 8) };
}

// Library only. Never called as a consequence of a public error or an empty result.
export function runAside(data, spawn = spawnSync) {
  if (data?.provider !== 'aside' || !['public_gap', 'user_requested'].includes(data.reason)) {
    return { status: 'invalid_request' };
  }
  const { provider, reason, ...lookup } = data;
  let request;
  try {
    request = prepare(lookup);
  } catch {
    return { status: 'invalid_request' };
  }
  // Aside also prints tab titles, URLs and diagnostics. Accept only our tagged JSON.
  const tag = 'RESULT_' + randomBytes(16).toString('hex') + '_';
  const input = 'const result = await (' + readSource.toString() + ')(' + JSON.stringify(request) + ');\n'
    + 'console.log("' + tag + '" + JSON.stringify(result));';
  const env = Object.fromEntries(['HOME', 'PATH', 'TMPDIR', 'LANG', 'USER'].filter(k => process.env[k]).map(k => [k, process.env[k]]));
  const result = spawn('aside', [
    'repl', '--host', 'local', '--agent', 'chatgpt', '--title', 'Research on ' + request.site,
    '--json', '--file', '-',
  ], { input, env, encoding: 'utf8', maxBuffer: 1024 * 1024, timeout: 135000, shell: false });
  if (result.error?.code === 'ENOENT') return { status: 'aside_unavailable' };
  if (result.error || result.status !== 0) return { status: 'aside_error' };
  try {
    const { run } = JSON.parse(result.stdout);
    if (run.error) return { status: 'aside_error' };
    const lines = run.content.flatMap(part => part.type === 'text' ? part.text.split(/\r?\n/) : []);
    const records = lines.filter(line => line.startsWith(tag));
    check(records.length === 1);
    const record = JSON.parse(records[0].slice(tag.length));
    check(typeof record?.status === 'string');
    return record;
  } catch {
    return { status: 'unreadable_response' };
  }
}
