// The caller selects a fixed tool and builds its parameters. Never execute a catalog
// template, a suggested retry, or a redirect. The :free suffix is the pre-call guard.
import {Failure, checkError, fail, readBounded, retryAfter} from './http.mjs';
import {readTregKey} from './treg-key.mjs';

function refusal(res, url) {
  const {status, headers} = res;
  if (res.redirected || (res.url && res.url !== url)) return 'unexpected_destination';
  if (status === 451) return 'opted_out';
  if (status === 401 || status === 403) return 'restricted';
  const stopped = headers.get('X-Treg-Route-Stopped');
  if (status === 429 || stopped === 'free_call_limit') return 'rate_limited';
  if (status === 402 || stopped || headers.has('X-Treg-Served-Via')) return 'cost_blocked';
  if (status !== 200 || headers.has('X-Treg-Error') || headers.has('X-Treg-Upstream-Failed') ||
      headers.has('X-Treg-Route-Incomplete')) return 'unavailable';
  if (headers.get('X-Treg-Cost-Micro') !== '0') return 'cost_blocked';
  if (!res.body || !/^application\/json(?:\s*;|$)/i.test(headers.get('Content-Type') || '')) return 'unreadable_response';
}

export async function callFree({endpoint,body,query}, options={}) {
  const {transport=globalThis.fetch} = options;
  const tregToken = readTregKey(options);
  if (!tregToken) fail('treg_not_configured');
  if (typeof tregToken !== 'string' || !/^[\w.~+-]{1,4096}={0,2}$/.test(tregToken) ||
      typeof endpoint !== 'string' || !/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)+$/.test(endpoint) ||
      (body === undefined) === (query === undefined)) fail('invalid_request');
  const params = body ?? query;
  if (!params || typeof params !== 'object' || Array.isArray(params) ||
      JSON.stringify(params).includes(tregToken)) fail('invalid_request');
  const url = 'https://treg.to/call/' + endpoint + ':free' + (query ? '?' + new URLSearchParams(query) : '');
  const headers = {Accept:'application/json', 'X-Treg-Token':tregToken};
  if (body) headers['Content-Type'] = 'application/json';
  if (endpoint.startsWith('treg.')) headers['X-Treg-Route-Waterfall'] = '0';
  const signal = AbortSignal.timeout(25000);
  try {
    const res = await transport(url, {
      method:body ? 'POST' : 'GET', headers, body:JSON.stringify(body), signal,
      credentials:'omit', redirect:'error', cache:'no-store', referrerPolicy:'no-referrer'
    });
    const status = refusal(res,url);
    if (status) {
      await res.body?.cancel();
      throw new Failure(status,retryAfter(res.headers));
    }
    const data = JSON.parse(await readBounded(res.body));
    if (!data || typeof data !== 'object' || Array.isArray(data) || JSON.stringify(data).includes(tregToken))
      fail('unreadable_response');
    const route = data._treg;
    if (route?.paid_retry || data.paid_retry) fail('cost_blocked');
    checkError(data);
    checkError(data.output);
    if (route?.incomplete || route?.ignored_filters?.length || res.headers.has('X-Treg-Ignored-Filters')) fail('unavailable');
    const outcome = res.headers.get('X-Treg-Route-Outcome') ?? route?.outcome;
    if (outcome === 'miss' || res.headers.get('X-Treg-Result-State') === 'empty') fail('no_results');
    if (outcome && outcome !== 'hit') fail('unavailable');
    return data;
  } catch (error) {
    if (signal.aborted) fail('timeout');
    if (error instanceof Failure) throw error;
    fail(error instanceof SyntaxError ? 'unreadable_response' : 'unavailable');
  }
}
