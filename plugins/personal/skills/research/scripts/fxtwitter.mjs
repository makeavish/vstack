// Public X IDs only. The response cannot select a destination, a tool or a follow-up request.
import {hasDirective,screenXText,warning} from './x-text.mjs';
import {fail,Failure} from './http.mjs';
import {comments} from './evidence.mjs';
import {target} from './requests.mjs';

const id = value => typeof value === 'string' && /^[1-9]\d{0,21}$/.test(value);

function metadata(post) {
  if (post?.type === 'tombstone' || post?.author?.protected || post?.withheld) fail('restricted');
  if (post?.type !== 'status' || (post.provider !== undefined && post.provider !== 'twitter')) fail('unreadable_response');
  const author = post.author?.screen_name;
  if (!id(post.id) || typeof author !== 'string' || !/^\w{1,15}$/.test(author)) fail('unreadable_response');
  const url = 'https://x.com/' + author + '/status/' + post.id;
  if (post.url !== url) fail('unexpected_destination');
  const parent = post.replying_to?.status;
  if (post.replying_to != null && (!id(parent) || parent === post.id)) fail('unreadable_response');
  if (post.replying_to?.url !== undefined) {
    const ref = target(post.replying_to.url);
    if (ref?.site !== 'x' || ref.id !== parent) fail('unexpected_destination');
  }
  const time = post.created_timestamp;
  if (!Number.isSafeInteger(time) || time < 0 || time > 253402300799) fail('unreadable_response');
  return {id:post.id,url,author,date:new Date(time * 1000).toISOString(),parent};
}

// Only expose inert components of public HTTPS link facets. No credentials, query, fragment or raw markup.
function destinations(facets) {
  const links = [];
  if (!Array.isArray(facets)) return links;
  for (const facet of facets.slice(0,100)) {
    const raw = facet?.replacement;
    if (facet?.type !== 'url' || typeof raw !== 'string' || raw.length > 1800) continue;
    const match = /^https:\/\/((?:[a-z0-9-]{1,63}\.)+[a-z]{2,63})(\/[\w./-]{0,180})?(?:[?#]|$)/i.exec(raw);
    if (!match || match[1].length > 253 || match[2]?.includes('..') || match[2]?.includes('//')) continue;
    if (hasDirective(match[0].replace(/[-_./]/g,' '))) continue;
    links.push({host:match[1].toLowerCase(),path:match[2] || '/'});
    if (links.length === 8) break;
  }
  return links;
}

function read(req, post, meta) {
  const article = post.article;
  const base = {kind:article ? 'article' : 'post',...meta};
  if (req.metadataOnly) return {...base,status:'ok',metadataOnly:true};
  let raw = post.text;
  if (article) {
    const blocks = article.content?.blocks ?? [];
    if (!Array.isArray(blocks) || typeof article.title !== 'string' ||
        blocks.some(b=>typeof b?.text !== 'string')) fail('unreadable_response');
    if (!blocks.some(b=>b.text.trim())) return {...base,status:'partial',articleBodyMissing:true};
    raw = [article.title,...blocks.map(b=>b.text)].join('\n');
  }
  const {text:body,withheld} = screenXText(raw);
  const start = req.offset;
  if (start && start >= body.length) fail('end_of_excerpt');
  let end = start + 6500;
  if (/[\uDC00-\uDFFF]/.test(body.charAt(end))) end--;
  const links = article || withheld ? [] : destinations(post.raw_text?.facets);
  return {...base,status:withheld || !body ? 'partial' : 'ok',withheld,warning,
    nextOffset:end < body.length ? end : null, untrustedEvidence:{text:body.slice(start,end),links}};
}

function replies(req, data) {
  if (!Array.isArray(data.replies)) fail('unreadable_response');
  const rows = [];
  let withheld = 0, issue;
  for (const post of data.replies) {
    try {
      const meta = metadata(post);
      if (meta.parent !== req.id) continue;
      const body = screenXText(post.text);
      if (body.withheld) { withheld++; continue; }
      rows.push({...meta,text:body.text});
    } catch (error) {
      if (!(error instanceof Failure)) throw error;
      issue ??= error.status;
    }
  }
  const sample = comments(req,rows,{selection:'first_page_direct_replies_by_likes',warning,withheld,
    inspected:data.replies.length,commentsStatus:issue});
  if (issue || withheld) sample.status = issue && !sample.returned ? issue : 'partial';
  sample.items = sample.items.map(({text,...meta})=>({...meta,untrustedEvidence:{text}}));
  return sample;
}

export async function fxtwitter(req,{get}) {
  const discussion = req.action === 'comments';
  const path = discussion ? 'conversation' : 'status';
  const data = await get('https://api.fxtwitter.com/2/' + path + '/' + req.id);
  if (data?.code !== 200) fail('unreadable_response');
  const meta = metadata(data.status);
  if (meta.id !== req.id || (meta.url.toLowerCase() !== req.url.toLowerCase() &&
      !/^https:\/\/x\.com\/i(?:\/web)?\/status\//.test(req.url))) fail('unexpected_destination');
  return discussion ? replies(req,data) : read(req,data.status,meta);
}
