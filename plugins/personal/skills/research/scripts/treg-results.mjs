// Project provider-native rows into small, inert leads. Never spread a provider object.
import {fail} from './http.mjs';
import {target} from './requests.mjs';
import {clean,link,record,rows} from './treg-fields.mjs';

export function lead(row) {
  const url = link(row?.url ?? row?.link ?? row?.doi ?? row?.href);
  if (!url) return;
  return {url,title:clean(row.title ?? row.label ?? row.name),date:clean(row.date ?? row.published_date ??
    row.publication_date ?? row.published,60),excerpt:clean(row.snippet ?? row.description ??
    row.abstract ?? row.tagline,600)};
}

export function social(row,site) {
  if (site === 'tiktok') row = row?.aweme_info ?? row;
  const path = row?.permalink;
  const raw = site === 'reddit' && typeof path === 'string' && path.startsWith('/r/') ?
    'https://www.reddit.com' + path : row?.url ?? row?.post_url ?? row?.webVideoUrl ?? path;
  const ref = target(raw);
  let url = ref?.site === site ? ref.url : undefined;
  if (site === 'instagram' || site === 'threads') {
    const candidate = typeof raw === 'string' ? raw.split(/[?#]/,1)[0] : undefined;
    const pattern = site === 'instagram' ? /^https:\/\/(?:www\.)?instagram\.com\/(?:reel|p)\/[\w-]+\/?$/ :
      /^https:\/\/(?:www\.)?threads\.(?:com|net)\/@[\w.]+\/post\/[\w-]+\/?$/;
    if (candidate && pattern.test(candidate)) url = candidate;
  }
  // Search results are leads, even if a provider omits a permalink.
  const text = clean(row?.title ?? row?.text ?? row?.description ?? row?.desc ?? row?.caption?.text ?? row?.caption ?? row?.selftext,600);
  if (url || text) return {url,text,date:clean(row.created_at ?? row.created ?? row.posted_at ?? row.datePublished,60)};
}

export function review(row, includeTitle = true) {
  // Google Play puts the reviewer's name in title.
  const title = includeTitle ? clean(row?.title) : undefined;
  const text = clean(row?.text ?? row?.generalComments ?? row?.snippet,600);
  const pros = clean(row?.liked ?? row?.pros ?? row?.prosText);
  const cons = clean(row?.disliked ?? row?.cons ?? row?.consText);
  if (!(title || text || pros || cons)) return;
  const rating = row.rating ?? row.overallRating;
  return {title,text,pros,cons,rating:Number.isFinite(rating) ? rating : undefined,
    url:link(row.url ?? row.reviewUrl),source:clean(row.site ?? row.sourceSite,80),
    incentivized:typeof row.incentivized === 'boolean' ? row.incentivized : undefined,
    date:clean(row.date ?? row.publishedAt ?? row.review_date ?? row.iso_date,60)};
}

export function job(row) {
  const title = clean(row?.title);
  if (title) return {title,url:link(row.url),company:clean(row.company?.name ?? row.company ?? row.employer),
    location:clean(row.location?.linkedinText ?? row.location ?? row.region),
    date:clean(row.postedDate ?? row.date ?? row.published,60)};
}

export function company(row) {
  const name = clean(row?.name ?? row?.company_name);
  if (name) return {name,url:link(row.website),industry:clean(row.industry),description:clean(row.description,600)};
}

export function ad(row) {
  const title = clean(row?.title ?? row?.headline), text = clean(row?.body ?? row?.description,600);
  if (title || text) return {title,text,advertiser:clean(row.page_name ?? row.advertiser),
    date:clean(row.start_date,60),url:link(row.ad_url ?? row.url)};
}

export function visibility(output) {
  const answer = clean(output.answer,1600);
  if (!answer) fail('unreadable_response');
  const sources = Array.isArray(output.sources) ? output.sources.slice(0,8).map(lead).filter(Boolean) : [];
  return [{answer,sources}];
}

// Use one term per lookup. The two supported formats use different time and value fields.
export function trend(output,query) {
  const series = output.series;
  if (!Array.isArray(series)) fail('unreadable_response');
  const group = series[0];
  if (group?.keywords && (group.keywords.length !== 1 || group.keywords[0] !== query)) fail('unreadable_response');
  const points = group?.data ?? series;
  if (!Array.isArray(points)) fail('unreadable_response');
  return rows(points.slice(-8).reverse(), point => {
    const date = clean(point?.date_from ?? point?.date,80);
    const [value] = Array.isArray(point?.values) ? point.values : [];
    if (record(value) && value.query !== query) fail('unreadable_response');
    const interest = record(value) ? value.extracted_value : value;
    if (date && Number.isFinite(interest) && interest >= 0 && interest <= 100) return {date,interest};
  });
}
