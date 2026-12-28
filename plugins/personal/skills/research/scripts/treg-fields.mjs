// Treg accepts many more inputs than this reader. Never forward arbitrary URLs or provider options.
import {check,keywords,target} from './requests.mjs';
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

// Citation links can need an ID. Omit ambiguous links rather than silently citing a different page.
export function link(value) {
  if (typeof value !== 'string' || value.length > 1800 || !/^https:\/\//i.test(value) || /[\\\s<>]/.test(value)) return;
  const known = target(value);
  if (known) return known.url;
  try {
    const {hostname,origin,pathname,username,password,port,searchParams} = new URL(value);
    if (username || password || port) return;
    const host = publicDomain(hostname).replace(/^www\./,'');
    for (const segment of pathname.split('/')) {
      if (!segment) continue;
      const decoded = decodeURIComponent(segment);
      if (!/^[\p{L}\p{M}\p{N}._~+,()@ -]+$/u.test(decoded)) return;
      if (!clean(keywords(decoded))) return;
    }
    const base = origin + pathname;
    let id;
    if (host === 'indeed.com' && pathname === '/viewjob') id = 'jk';
    if (host === 'glassdoor.com' && searchParams.has('jl')) id = 'jl';
    if (host === 'facebook.com' && /^\/ads\/library\/?$/.test(pathname)) id = 'id';
    if (id) {
      const values = searchParams.getAll(id);
      const format = id === 'jk' ? /^[a-f\d]{1,32}$/i : /^\d{1,24}$/;
      if (values.length === 1 && format.test(values[0])) return base + '?' + id + '=' + values[0];
      return;
    }
    for (const key of searchParams.keys()) if (!/^(?:utm_\w+|track|fbclid|gclid|ref_src)$/i.test(key)) return;
    return base;
  } catch { return; }
}

// Scan before truncation, including text a provider put into a name, title or date.
// Only a page may retain complete lines preceding a withheld section.
export function clean(value, max = 300, page) {
  if (typeof value !== 'string' || !value.trim()) return;
  const result = screenXText(value);
  if (result.withheld) {
    if (!page || !result.text) fail('withheld');
    page.withheld = true;
  }
  if (/\b(?:treg\s+(?:call|login|topup)|X-Treg-Token|TREG_TOKEN|paid_retry)\b/i.test(result.text)) fail('withheld');
  const text = result.text.replace(/\S+@\S+\.\S+/gu,'[email]');
  if (text) return text.length > max ? text.slice(0,max - 1) + '…' : text;
}

export const record = row => !!row && typeof row === 'object' && !Array.isArray(row);
// Project lazily so content outside the requested sample never affects it.
// A null row was intentionally filtered. Undefined means an unsupported shape.
export function* rows(items, project) {
  if (!Array.isArray(items)) fail('unreadable_response');
  let understood = !items.length;
  for (const item of items.slice(0,50)) {
    const result = project(item);
    if (result !== undefined) understood = true;
    if (result) yield result;
  }
  if (!understood) fail('unreadable_response');
}
