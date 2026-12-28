// Rebuild URLs from public identifiers. Never send arbitrary locations to a reader.
export const domains = {
  x: 'x.com', reddit: 'reddit.com', linkedin: 'linkedin.com', youtube: 'youtube.com',
  tiktok: 'tiktok.com', hn: 'news.ycombinator.com', bluesky: 'bsky.app',
  mastodon: 'mastodon.social', stackoverflow: 'stackoverflow.com',
};

export function check(ok) { if (!ok) throw new Error('invalid_request'); }

const sensitive = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]|(?:^|[\s"(<])[^\s@/]+@[^\s@]+\.[^\s@]+|(?:api[_-]?key|token|secret|password|cookie|authorization|session(?:id)?)\s*[:=]|bearer\s+\S+|(?:monid_|(?<![a-z])sk-|ghp_|github_pat_|xox[bpa]-|AKIA)[A-Za-z0-9_.-]{8,}/iu;

export function keywords(raw) {
  check(typeof raw === 'string' && raw.length <= 180 && raw.trim() && !sensitive.test(raw));
  check(!/(?:[^\s@]+@[^\s@]+\.[^\s@]+|\w+:\/\/|https?:|www\.|(?:^|\s)site:|(?:^|\s)(?:localhost|127\.0\.0\.1)\b)/i.test(raw));
  return raw.trim();
}

export function calendarDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().startsWith(value);
}

export function target(raw) {
  if (typeof raw !== 'string' || raw.length > 1800 || !/^https:\/\//i.test(raw)
      || /[\\\s<>]|\/(?:\.|%2e){1,2}(?:\/|$)/i.test(raw) || sensitive.test(raw)) return;
  let u;
  try { u = new URL(raw); } catch { return; }
  if (u.username || u.password || u.port || u.protocol !== 'https:') return;
  if ([...u.searchParams.keys()].some(k => /(?:auth|code|signature|token|jwt|password|key|session|secret)/i.test(k))) return;
  const h = u.hostname.replace(/^(?:www|mobile|m)\./, ''), p = u.pathname;
  let m;
  if (['x.com','twitter.com'].includes(h) && (m = /^\/(\w{1,15}|i\/web)\/status\/(\d{1,22})(?:\/(?:photo|video)\/\d+)?\/?$/.exec(p)))
    return { site: 'x', id: m[2], url: 'https://x.com/' + m[1] + '/status/' + m[2] };
  if (['reddit.com','old.reddit.com'].includes(h) && (m = /^\/r\/(\w{2,24})\/comments\/([a-z0-9]{3,16})(?:\/[\w-]+(?:\/([a-z0-9]{3,16}))?)?\/?$/i.exec(p)))
    return { site: 'reddit', community:m[1].toLowerCase(), id: m[2].toLowerCase(), comment: m[3]?.toLowerCase(), url: 'https://www.reddit.com' + p };
  if (h === 'youtube.com' || h === 'youtu.be') {
    const id = h === 'youtu.be' ? /^\/([\w-]+)\/?$/.exec(p)?.[1]
      : p === '/watch' && u.searchParams.getAll('v').length === 1 ? u.searchParams.get('v')
      : /^\/(?:shorts|live|embed)\/([\w-]+)\/?$/.exec(p)?.[1];
    if (id && /^[\w-]{11}$/.test(id)) return { site: 'youtube', id, url: 'https://www.youtube.com/watch?v=' + id };
  }
  if (h === 'linkedin.com') {
    m = /^\/feed\/update\/urn:li:(activity|ugcPost|share):(\d{6,24})\/?$/.exec(p)
      || /^\/posts\/[\w-]{1,360}-(activity|ugcPost|share)-(\d{6,24})(?:-[\w-]+)?\/?$/i.exec(p);
    if (m) return { site: 'linkedin', id: m[1].toLowerCase() + ':' + m[2], url: 'https://www.linkedin.com' + p };
    if ((m = /^\/jobs\/view\/(?:[\w-]+-)?(\d{1,22})\/?$/.exec(p)))
      return { site: 'linkedin', id: 'job:' + m[1], url: 'https://www.linkedin.com/jobs/view/' + m[1] + '/' };
  }
  if (h === 'tiktok.com' && (m = /^\/@[\w.]{1,24}\/video\/(\d{15,22})\/?$/.exec(p)))
    return { site: 'tiktok', id: m[1], url: 'https://www.tiktok.com' + p };
  if (h === domains.hn && p === '/item' && u.searchParams.getAll('id').length === 1) {
    const id = u.searchParams.get('id');
    if (/^[1-9]\d{0,9}$/.test(id)) return { site: 'hn', id, url: 'https://news.ycombinator.com/item?id=' + id };
  }
  if (h === domains.bluesky && (m = /^\/profile\/((?:[a-z0-9-]+\.)+[a-z]{2,63}|did:plc:[a-z2-7]{24})\/post\/([a-z2-7]{13})\/?$/i.exec(p)))
    return { site: 'bluesky', actor: m[1].toLowerCase(), id: m[2], url: 'https://bsky.app/profile/' + m[1].toLowerCase() + '/post/' + m[2] };
  if (h === domains.mastodon && (m = /^\/@(\w{1,64})\/(\d{1,24})\/?$/.exec(p)))
    return { site: 'mastodon', id: m[2], url: 'https://mastodon.social/@' + m[1] + '/' + m[2] };
  if (h === domains.stackoverflow && (m = /^\/(questions|q|a)\/([1-9]\d{0,11})(?:\/[\w-]+)?\/?$/.exec(p)))
    return { site: 'stackoverflow', id: m[2], url: 'https://stackoverflow.com/' + (m[1] === 'a' ? 'a/' : 'questions/') + m[2] };
}

export function identity(t) {
  return [t.site, t.actor || t.community || '', t.id, t.comment || ''].join('/');
}

// Ordered by the evidence requested. Only clean gaps may advance one step.
// The browser and services requiring third-party keys are opt-in only.
const pages = ['parallel', 'exa', 'you', 'codex'];
const searches = {
  x: ['parallel', 'you'], linkedin: ['exa', 'parallel'], reddit: ['codex', 'parallel'],
  youtube: ['exa', 'parallel'], tiktok: ['parallel', 'you'], hn: ['algolia', 'parallel'],
};
const reads = {
  x: ['fxtwitter'], reddit: ['codex', 'parallel'], linkedin: ['exa', 'parallel'],
  youtube: ['exa', 'parallel'], tiktok: ['parallel','you'], hn: ['hn', 'algolia'],
  bluesky: ['bluesky'], mastodon: ['mastodon'], stackoverflow: ['stackexchange'],
};

function routes(req) {
  const { site, action } = req;
  if (action === 'search') return searches[site] || ['parallel', 'exa'];
  // Compare like-for-like cached snapshots separately from verified direct replies.
  if (site === 'x' && req.compare) return ['parallel', 'you'];
  if (action === 'transcript') {
    if (site === 'tiktok') return [];
    return req.lang ? ['wondel'] : ['exa', 'wondel'];
  }
  if (action === 'comments') {
    if (site === 'youtube') return ['commentshark', 'wondel'];
    if (site === 'hn') return ['algolia', 'you'];
  }
  return reads[site];
}

function options(req) {
  const { site, action } = req;
  const chosen = new Set(action === 'transcript' ? routes(req) : [...routes(req), ...pages]);
  if (site === 'x' && action === 'read') chosen.add('oembed');
  if (site === 'youtube') chosen.add('wondel');
  if (site === 'hn' && action === 'comments') chosen.add('sidetrip');
  if (['youtube', 'tiktok', 'reddit'].includes(site) && !req.comment && !req.lang) chosen.add('monid');
  return [...chosen];
}

export function prepare(data) {
  check(data && typeof data === 'object' && !Array.isArray(data));
  const keys = (...names) => check(Object.keys(data).every(k => names.includes(k)));
  if (data.action === 'doctor') { keys('action'); return {action: 'doctor'}; }
  const {action, provider} = data;
  let req;
  if (action === 'search') {
    keys('action','site','query','provider','limit','sort','since','until');
    check(typeof data.site === 'string' && Object.hasOwn(domains, data.site));
    req = {action, site: data.site, query: keywords(data.query)};
    if (data.since !== undefined || data.until !== undefined) {
      check(calendarDay(data.since) && calendarDay(data.until) && data.since < data.until);
      check(req.site === 'hn' && (!provider || provider === 'algolia') || provider === 'exa');
      req.since = data.since;
      req.until = data.until;
    }
    if (data.sort !== undefined) {
      check(req.site === 'hn' && ['new','top'].includes(data.sort));
      req.sort = data.sort;
    }
  } else {
    check(['read','comments','transcript'].includes(action));
    if (action === 'read') keys('action','url','context','provider','offset','metadataOnly');
    if (action === 'comments') keys('action','url','limit','provider','offset','sort','compare');
    if (action === 'transcript') keys('action','url','provider','lang','offset');
    const post = target(data.url);
    check(post);
    req = {action, ...post};
    if (data.context !== undefined) {
      check(Number.isInteger(data.context) && data.context >= 0 && data.context <= 100);
      if (data.context) req.action = 'comments';
    }
    if (req.action === 'comments') check(!req.comment && !req.id.startsWith('job:'));
    if (req.action === 'transcript') check(post.site === 'youtube' || post.site === 'tiktok');
    if (data.lang !== undefined) {
      check(post.site === 'youtube' && typeof data.lang === 'string' && /^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})?$/.test(data.lang));
      req.lang = data.lang;
    }
    if (data.sort !== undefined) {
      check(post.site === 'youtube' && ['newest','oldest','random'].includes(data.sort));
      req.sort = data.sort;
    }
    req.offset = data.offset === undefined ? 0 : data.offset;
    check(Number.isInteger(req.offset) && req.offset >= 0 && req.offset <= 500000);
  }
  if (data.compare !== undefined) {
    check(typeof data.compare === 'boolean');
    check(!data.compare || (provider === undefined && !req.sort && !req.offset &&
      ['x','linkedin','youtube','hn'].includes(req.site)));
    req.compare = data.compare;
  }
  const max = req.action === 'comments' ? 100 : 8;
  req.limit = data.limit === undefined ? data.context || (max === 100 ? 10 : 5) : data.limit;
  check(Number.isInteger(req.limit) && req.limit > 0 && req.limit <= max);
  const allowed = options(req);
  check(provider === undefined || allowed.includes(provider));
  req.providers = provider ? [provider] : routes(req);
  if (req.since && !provider) req.providers = ['algolia'];
  if (req.sort) {
    const specific = req.site === 'hn' ? 'algolia' : 'commentshark';
    check(req.providers.includes(specific));
    req.providers = [specific];
  }
  const fx = req.providers[0] === 'fxtwitter';
  if (fx) check(/^[1-9]\d{0,21}$/.test(req.id));
  if (data.metadataOnly !== undefined) {
    check(fx && req.action === 'read' && typeof data.metadataOnly === 'boolean');
    check(!data.metadataOnly || !req.offset);
    req.metadataOnly = data.metadataOnly;
  }
  // Offsets are character offsets into one provider's snapshot.
  if (req.offset) check(['exa', 'you', 'parallel'].includes(provider) ||
    (provider === 'wondel' && req.action === 'transcript') || (fx && req.action === 'read'));
  return req;
}
