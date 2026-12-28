import {domains, identity, target} from './requests.mjs';
import {checkError, fail} from './http.mjs';
import {comments, excerpt, leads, plain, text} from './evidence.mjs';
import {screenXText,warning} from './x-text.mjs';

async function search(req, provider, {call}) {
  const domain = domains[req.site], {query} = req;
  if (provider === 'parallel') {
    const data = await call(provider,'web_search',{
      objective:'Find public discussions or posts on ' + domain + ' about this topic. Prefer original permalinks. Topic: ' + query,
      search_queries:[query + ' site:' + domain]
    });
    return leads(req,data.results);
  }
  if (provider === 'exa') {
    const data = await call(provider,'web_search_advanced_exa',{
      query,includeDomains:[domain],numResults:8,maxAgeHours:-1,textMaxCharacters:650,
      ...(req.since ? {startPublishedDate:req.since,endPublishedDate:req.until} : {}),
      enableSummary:false,enableHighlights:false
    });
    return leads(req, data.results ?? (data.requestId && typeof data.searchTime === 'number' ? [] : undefined));
  }
  const data = await call('you','you-search',{query:query + ' site:' + domain});
  const d = data.output ?? data;
  checkError(d);
  return leads(req, d.results?.web ?? d.web ?? d.hits ?? d.results);
}

// Only use markers emitted by the reader. Never infer replies from engagement counters.
function markedComments(req, body, provider) {
  const rows = [];
  if (req.site === 'linkedin') {
    const section = body.split(/^## Comments\s*$/im)[1]?.split(/^## /m)[0] ?? '';
    if (provider === 'exa') {
      for (const match of section.matchAll(/^\*\*(.+?)\*\*([^\n]*)\n+((?:>[^\n]*(?:\n|$))+)/gm))
        rows.push({author:match[1],date:match[2].match(/\d{4}-\d\d-\d\d/)?.[0],text:match[3].replace(/^>\s?/gm,'')});
    } else if (provider === 'parallel') {
      let current;
      for (const line of body.split(/\r?\n/)) {
        const header = /^\[([^\]]+)\]\(https:\/\/(?:www|[a-z]{2})\.linkedin\.com\/(?:in|company|showcase)\/[^)]*public_post_comment_actor-name[^)]*\)/.exec(line);
        if (header) {
          current = {author:header[1],text:''};
          rows.push(current);
        } else if (/^\s*(?:\[.*?\]\(https:\/\/www\.linkedin\.com\/signup\/|## )/.test(line)) {
          current = undefined;
        } else if (current && !/^\s*(?:!\[|No more (?:previous|next) content|…more)/.test(line)) {
          current.text += ' ' + line;
        }
      }
    } else if (provider === 'you') {
      for (const m of section.matchAll(/^- \*\*(.+?)\*\*: (.+)$/gm)) rows.push({author:m[1],text:m[2]});
    }
  } else if (req.site === 'x') {
    const parts = body.split(/^## See all the replies|^## What.s happening/m)[0].split(/^\s*[*-] /m);
    let past = false;
    for (const part of parts) {
      const stamp = /\[([^\]\n]{1,80})\]\((https:\/\/(?:x|twitter)\.com\/\w+\/status\/\d+)\)/.exec(part);
      const ref = target(stamp?.[2]);
      if (!ref) continue;
      if (ref.id === req.id) { past = true; continue; }
      if (!past) continue;
      const rest = part.slice(stamp.index + stamp[0].length).split(/\n\s*(?:!?\[.*?\]\(https:\/\/x\.com\/(?:compose|[^/]+\/status))/)[0];
      rows.push({url:ref.url,id:ref.id,date:stamp[1],text:rest});
    }
    if (rows.length) return comments(req,rows,{relationship:'nearby_posts_verify_reply_parent'});
  } else if (req.site === 'hn') {
    for (const line of body.split('\n')) {
      const match = /\bago\]\(https:\/\/news\.ycombinator\.com\/item\?id=(\d+)\).*?<br\s*\/?>(.+)/.exec(line);
      if (match && match[1] !== req.id) rows.push({id:match[1],url:'https://news.ycombinator.com/item?id='+match[1],
        text:plain(match[2].replace(/[\s|]+$/,'').replace(/\\([\[\]])/g,'$1'))});
    }
  }
  if (rows.length) return comments(req,rows,{selection:'visible_in_snapshot'});
}

// Readers return a mixture of UI, parent posts and user text. Keep ambiguous pages as excerpts.
function page(req, provider, raw) {
  if (typeof raw !== 'string') fail('unreadable_response');
  if (!raw.trim()) fail('not_indexed');
  const top = raw.slice(0,900);
  if (/^(?:#+\s*)?(?:too many requests|rate limit (?:exceeded|reached))\b/im.test(top)) fail('rate_limited');
  if (/^(?:#+\s*)?(?:access denied|forbidden|(?:sign|log) in to continue|verify (?:that )?you are human|just a moment\.\.\.|this video is private)/im.test(top)) fail('restricted');
  if (req.action === 'transcript') {
    const block = raw.split(/^## Transcript[ \t]*\r?$/im)[1]?.split(/^## /m)[0]?.trim();
    if (!block) fail('not_indexed');
    return excerpt(req,block,'transcript_excerpt');
  }
  if (req.action === 'comments') {
    if (/^Comments are turned off\./mi.test(raw)) fail('comments_disabled');
    const result = markedComments(req, raw, provider);
    if (result) return result;
    return {...excerpt(req,raw), status:'partial', commentsStatus:'unstructured_or_missing'};
  }
  if (req.site === 'x') {
    const part = raw.split(/^\s*[*-] /m).find(s => s.includes('/status/' + req.id + ')'));
    if (part) return excerpt(req,part.split(/\]\(https:\/\/x.com\/compose\//)[0]);
  }
  return excerpt(req,raw);
}

export async function pages(req, provider, io) {
  if (req.action === 'search') return search(req,provider,io);
  if (provider === 'oembed') {
    const data = await io.get('https://publish.x.com/oembed?' + new URLSearchParams({
      url:req.url,omit_script:'true',hide_thread:'true',dnt:'true'}));
    if (target(data.url)?.id !== req.id || target(data.url)?.site !== 'x') fail('unexpected_destination');
    const body = data.html?.match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1];
    const raw = plain(body);
    if (!raw.trim()) fail('not_indexed');
    const content = screenXText(raw), author = screenXText(data.author_name ?? '');
    const withheld = content.withheld || author.withheld;
    const possibleTruncation = content.text.length > 6500 ||
      /(?:…|\.{3})(?:\s+(?:pic\.(?:twitter|x)\.com\/\S+|\[link\]))*$/iu.test(content.text);
    return {kind:'post_embed',url:req.url,author:author.text.slice(0,90),warning,withheld,possibleTruncation,
      status:withheld || possibleTruncation || !content.text ? 'partial' : 'ok',
      text:content.text.slice(0,6500),nextOffset:null};
  }
  let url, content, acquired;
  if (provider === 'parallel') {
    const data = await io.call(provider,'web_fetch',{urls:[req.url],full_content:true,allow_live_fetch:false});
    const row = data.results?.[0];
    if (!row && Array.isArray(data.results)) fail('not_indexed');
    checkError(row);
    url = row?.url; content = row?.full_content; acquired = row?.acquired_at;
  } else if (provider === 'exa') {
    const raw = await io.call(provider,'crawling_exa',{urls:[req.url],maxCharacters:40000});
    if (typeof raw !== 'string') fail('unreadable_response');
    url = raw.slice(0,2800).match(/^URL: (https:\/\/[^\s]+)$/m)?.[1];
    content = raw;
  } else {
    const {output} = await io.call('you','you-extract',{url:req.url,extraction_source:'cache'});
    checkError(output);
    url = output?.url; content = output?.contents?.full_page?.markdown;
  }
  const ref = target(url);
  if (!ref || identity(ref) !== identity(req)) fail('unexpected_destination');
  const result = page(req,provider,content);
  return {...result, ...(acquired ? {acquired:text(acquired,50)} : {})};
}
