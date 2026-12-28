// Treg accepts many more inputs than this reader. Never forward arbitrary URLs or provider options.
import {check,keywords} from './requests.mjs';
import {fail} from './http.mjs';
import {screenXText} from './x-text.mjs';

export function publicDomain(value) {
  check(typeof value === 'string' && value.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value) &&
    !/\.(?:local|localhost|internal|home|lan|test|invalid|example|onion|arpa|corp|localdomain)$/i.test(value));
  return value.toLowerCase();
}

// No query strings, signed URLs, userinfo, ports, IP literals or encoded paths.
// This checks syntax only. The caller must know the page is public.
export function publicPage(value) {
  check(typeof value === 'string' && value.length <= 1000);
  const match = /^https:\/\/([a-z0-9.-]+)((?:\/[\w.~+-]*)*)$/i.exec(value);
  check(match && !/\/\.{1,2}(?:\/|$)|\/\//.test(match[2]));
  const [,host,path] = match;
  for (const segment of path.split('/')) if (segment) keywords(segment);
  return 'https://' + publicDomain(host) + (path || '/');
}

export function link(value) {
  if (typeof value !== 'string') return;
  try { return publicPage(value.split(/[?#]/,1)[0]); } catch { return; }
}

// Scan before truncation, including text a provider put into a name, title or date.
// Withhold the entire lookup on suspicion. A partial result must not invite a retry.
export function clean(value, max = 300) {
  if (typeof value !== 'string' || !value.trim()) return;
  const result = screenXText(value);
  if (result.withheld || /\b(?:treg\s+(?:call|login|topup)|X-Treg-Token|TREG_TOKEN|paid_retry)\b/i.test(result.text)) fail('withheld');
  const text = result.text.replace(/\S+@\S+\.\S+/gu,'[email]');
  if (text) return text.length > max ? text.slice(0,max - 1) + '…' : text;
}

export const record = row => !!row && typeof row === 'object' && !Array.isArray(row);
export function rows(items, project) {
  if (!Array.isArray(items)) fail('unreadable_response');
  const results = items.slice(0,50).map(project).filter(Boolean);
  if (items.length && !results.length) fail('unreadable_response');
  return results;
}
