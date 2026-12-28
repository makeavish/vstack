// No configurable destinations, SDKs, secret stores or ambient authentication.
export class Failure extends Error {
  constructor(status, retryAfterSeconds) { super(status); this.status = status; this.retryAfterSeconds = retryAfterSeconds; }
}
export function fail(status) { throw new Failure(status); }

function problem(text) {
  if (/\b429\b|rate[ _-]?limit|too many requests|quota|free limit|usage limit/i.test(text)) return 'rate_limited';
  if (/\b402\b|payment|credit|balance|pricing|billing|subscription|insufficient funds/i.test(text)) return 'cost_blocked';
  if (/\b(?:401|403)\b|captcha|challenge|authoriz|authenticat|access denied|blocked|sign[ -]?in|log[ -]?in|forbidden|api[ _-]?key|private video/i.test(text)) return 'restricted';
  if (/comments? (?:are )?(?:disabled|turned off)|commentsDisabled/i.test(text)) return 'comments_disabled';
  if (/source_not_available|not.in.cache|no cached version|not.indexed|not in (?:the )?index|no transcript available/i.test(text)) return 'not_indexed';
  return 'unavailable';
}

export function checkError(o) {
  if (!o) return;
  const status = String(o.status || '').toLowerCase();
  const error = o.error || o.errors?.length || o.success === false || o.error_id || o.error_code ||
    ['error','failed','blocked','denied','unauthorized','forbidden'].includes(status) || [o.code,o.statusCode,o.status].some(v=>Number(v) >= 400);
  const hints = [o.code,o.statusCode,o.status,o.message,o.error_id,o.error_code,o.error_message,o.warnings];
  if (error) hints.push(o.error,o.errors);
  const reason = problem(JSON.stringify(hints).slice(0,3000));
  if (error || reason !== 'unavailable') fail(reason);
}

const servers = {
  parallel: 'https://mcp.parallel.ai/mcp',
  exa: 'https://mcp.exa.ai/mcp',
  you: 'https://api.you.com/mcp/free',
  wondel: 'https://mcp.wondel.ai/youtube/mcp',
  sidetrip: 'https://demo-hackernews.sidetrip.ai/mcp',
};
const methods = {
  parallel:['web_search','web_fetch'], exa:['web_search_advanced_exa','crawling_exa'],
  you:['you-search','you-extract'], wondel:['youtube_search','youtube_video','youtube_transcript'],
  sidetrip:['get_item_with_comments']
};
const readOrigins = new Set(['https://hacker-news.firebaseio.com','https://hn.algolia.com',
  'https://mastodon.social','https://public.api.bsky.app','https://api.stackexchange.com',
  'https://www.commentshark.com','https://publish.x.com']);
const fxEndpoint = /^https:\/\/api\.fxtwitter\.com\/2\/(?:status|conversation)\/[1-9]\d{0,21}$/;

export function retryAfter(headers) {
  const header = headers?.get('retry-after')?.trim() || '';
  const seconds = /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - Date.now())/1000);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined;
}

export async function readBounded(body) {
  const reader = body.getReader(), decoder = new TextDecoder();
  let raw = '', bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return raw + decoder.decode();
    bytes += value.byteLength;
    if (bytes > 3_000_000) { await reader.cancel(); fail('oversized'); }
    raw += decoder.decode(value, {stream:true});
  }
}

export function connection(transport, signal) {
  async function request(url, body) {
    signal.throwIfAborted();
    const options = { method: 'GET', signal, credentials: 'omit', redirect: 'error',
      referrerPolicy: 'no-referrer', cache: 'no-store', headers: { Accept: 'application/json' } };
    if (body) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18' };
      options.body = JSON.stringify(body);
    } else if (fxEndpoint.test(url)) {
      options.headers['User-Agent'] = 'vstack-research/1.0';
    } else if (!readOrigins.has(new URL(url).origin)) fail('invalid_request');
    const res = await transport(url, options);
    if (res.redirected || !res.ok || !res.body) {
      await res.body?.cancel();
      if ([401,402,403,429].includes(res.status)) {
        throw new Failure(problem(String(res.status)), retryAfter(res.headers));
      }
      fail(res.redirected ? 'unexpected_destination' : 'unavailable');
    }
    if (fxEndpoint.test(url) && !/^application\/json(?:\s*;|$)/i.test(res.headers.get('content-type') || '')) {
      await res.body.cancel();
      fail('unreadable_response');
    }
    return readBounded(res.body);
  }

  async function get(url) {
    const data = JSON.parse(await request(url));
    // In FxTwitter v2, status is the post itself. Never classify its prose as an API error.
    checkError(fxEndpoint.test(url) && data?.status?.type ? {...data,status:undefined} : data);
    return data;
  }
  async function call(provider, name, args) {
    if (!Object.hasOwn(methods,provider) || !methods[provider].includes(name)) fail('invalid_request');
    const endpoint = servers[provider] + (provider === 'exa' ? '?tools=' + name : '');
    const raw = await request(endpoint, { jsonrpc:'2.0', id:1, method:'tools/call', params:{name,arguments:args} });
    const frames = raw.trimStart().startsWith('{') ? [raw] : raw.split(/\r?\n\r?\n/).map(block =>
      block.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n'))
      .filter(s => s && s !== '[DONE]');
    const packets = frames.map(s => JSON.parse(s)).filter(p => p?.id === 1 && p.jsonrpc === '2.0');
    if (packets.length !== 1) fail('unreadable_response');
    const {result, error} = packets[0];
    const text = result?.content?.find(part => part.type === 'text')?.text || '';
    if (error || !result || result.isError) fail(problem(error ? JSON.stringify(error).slice(0,1000) : text.slice(0,1000)));
    if (!result.structuredContent && !text.trimStart().startsWith('{')) {
      if (name === 'crawling_exa' && /^URL: https:\/\//m.test(text)) return text;
      fail(problem(text.slice(0,1000)));
    }
    const data = result.structuredContent || JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail('unreadable_response');
    checkError(data);
    return data;
  }
  return {get, call};
}
