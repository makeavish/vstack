import {target, identity, calendarDay} from './requests.mjs';
import {fail} from './http.mjs';
import {createHash} from 'node:crypto';

// Used only in memory. Distinct long comments may have identical displayed prefixes.
const matchKey = Symbol('matchKey');
function fingerprint(body) {
  return createHash('sha256').update(body.normalize('NFKC').toLowerCase()).digest('hex');
}

export function text(s, max = 500) {
  if (typeof s !== 'string') return '';
  const clean = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/gu,' ')
    .replace(/!?\[([^\]]{0,400})\]\([^\s)]*\)/g, '$1').replace(/https?:\/\/\S+/gi,'[link]')
    .replace(/\s+/g,' ').trim();
  return clean.length > max ? clean.slice(0,max - 1).trimEnd() + '…' : clean;
}

export function plain(s) {
  return typeof s !== 'string' ? '' : s.replace(/<[^>]{1,2048}>/g,' ').replace(/&(?:amp|quot|lt|gt|apos|nbsp|#39|#x27|#x2F);/g,
    entity => ({'&amp;':'&','&quot;':'"','&lt;':'<','&gt;':'>','&apos;':"'",'&nbsp;':' ','&#39;':"'",'&#x27;':"'",'&#x2F;':'/'})[entity]);
}

export function leads(req, rows) {
  if (!Array.isArray(rows)) fail('unreadable_response');
  const seen = new Set(), items = [];
  let undated = 0, outsideWindow = 0;
  for (const row of rows.slice(0,60)) {
    const ref = target(row?.url);
    if (!ref || ref.site !== req.site || seen.has(identity(ref))) continue;
    const excerpt = text(row.excerpts?.join?.(' ') || row.snippets?.join?.(' ') || row.excerpt || row.text || row.description, 520);
    const date = text(row.publish_date || row.publishedDate || row.published || row.date, 48);
    if (req.since) {
      const day = date.match(/^(\d{4}-\d\d-\d\d)(?:T|$)/)?.[1];
      if (!calendarDay(day) || !Number.isFinite(Date.parse(date))) {undated++; continue;}
      const utc = new Date(date).toISOString().slice(0,10);
      if (utc < req.since || utc >= req.until) {outsideWindow++; continue;}
    }
    seen.add(identity(ref));
    items.push({url:ref.url, title:text(row.title,320), date, excerpt});
    if (items.length === req.limit) break;
  }
  const window = req.since ? {since:req.since,until:req.until,undated,outsideWindow} : undefined;
  return {status:items.length ? 'ok' : undated ? 'unverified_dates' : 'no_results', kind:'search_leads', items,window};
}

export function comments(req, rows, extra = {}) {
  const seen = new Set(), items = [];
  for (const row of rows) {
    const body = text(row.text, Infinity);
    if (!body || /^\[(?:flagged|dead|deleted|removed|link)\]$/i.test(body)) continue;
    const key = row.id || fingerprint(body);
    if (seen.has(key)) continue;
    seen.add(key);
    if (items.length < req.limit) {
      const item = {url:row.url || req.url, text:body.length > 900 ? body.slice(0,899).trimEnd() + '…' : body};
      Object.defineProperty(item,matchKey,{value:key});
      if (row.id) item.id = row.id;
      if (row.parent) item.parent = row.parent;
      if (row.author) item.author = text(row.author,90);
      if (row.date) item.date = text(row.date,50);
      items.push(item);
    }
  }
  return {status:items.length ? 'ok' : 'no_comments_found', kind:'comment_sample', url:req.url,
    inspected:rows.length, readable:seen.size, returned:items.length, items, ...extra};
}

export function excerpt(req, raw, kind = 'page_excerpt') {
  if (typeof raw !== 'string' || !raw.trim()) fail('not_indexed');
  const start = req.offset || 0, end = start + 6500;
  if (start >= raw.length) fail('end_of_excerpt');
  return {status:'ok', kind, url:req.url, text:text(raw.slice(start,end),6500),
    nextOffset:end < raw.length ? end : null};
}

// Merge only records actually returned by each reader. A reported total or
// provider-side scan count is never the denominator for a combined sample.
export function mergeSamples(req, samples, attempts) {
  const unique = new Map();
  for (let i = 0; i < req.limit; i++) {
    for (const {provider,items} of samples) {
      const item = items[i];
      if (!item) continue;
      const key = item[matchKey] || item.id || fingerprint(item.text);
      if (!unique.has(key)) unique.set(key,{...item,providers:[]});
      const merged = unique.get(key);
      if (!item.id && merged.author !== item.author) {
        delete merged.author;
        merged.authorUncertain = true;
      }
      const providers = merged.providers;
      if (!providers.includes(provider)) providers.push(provider);
    }
  }
  const items = [...unique.values()].slice(0,req.limit);
  return {site:req.site, action:req.action, url:req.url, kind:'combined_comment_sample',
    status:attempts.every(a=>a.status === 'ok') ? 'ok' : 'partial', attempts,
    compared: samples.map(({provider,items,acquired,selection,inspected,readable})=>
      ({provider,inspected,readable,returned:items.length,acquired,selection})),
    distinctSampled:unique.size,returned:items.length,items,
    matchedBy:req.site === 'linkedin' ? 'normalized_text' : 'comment_id',
    relationship:samples.find(s=>s.relationship)?.relationship};
}
