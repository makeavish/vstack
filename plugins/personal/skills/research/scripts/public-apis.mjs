import {comments, excerpt, plain, text} from './evidence.mjs';
import {fail} from './http.mjs';

const id = value => /^\d{1,24}$/.test(String(value));

export async function stackExchange(req, {get}) {
  const suffix = req.action === 'comments' ? '/comments' : '';
  const url = 'https://api.stackexchange.com/2.3/posts/' + req.id + suffix +
    '?site=stackoverflow&filter=withbody&pagesize=' + (suffix ? req.limit : 1);
  const data = await get(url);
  if (!Array.isArray(data.items)) fail('unreadable_response');
  if (data.items.some(x => String(x.post_id) !== req.id)) fail('unexpected_destination');
  const nonnegative = n => Number.isSafeInteger(n) && n >= 0 ? n : undefined;
  const extra = {hasMore:data.has_more === true, backoffSeconds:nonnegative(data.backoff), quotaRemaining:nonnegative(data.quota_remaining)};
  if (suffix) {
    const rows = data.items.filter(x => id(x.comment_id)).map(x => ({
      text:plain(x.body),id:String(x.comment_id),parent:req.id,
      url:req.url + '#comment' + x.comment_id + '_' + req.id,author:x.owner?.display_name
    }));
    return comments(req,rows,{...extra,selection:'comments_on_this_post_only'});
  }
  if (!data.items.length) fail('unavailable');
  return {...excerpt(req,plain(data.items[0].body),'post'),...extra};
}

export async function mastodon(req,{get}) {
  const replies = req.action === 'comments';
  const data = await get('https://mastodon.social/api/v1/statuses/' + req.id + (replies ? '/context' : ''));
  if (!replies) {
    if (data.id !== req.id) fail('unexpected_destination');
    if (data.visibility !== 'public' || data.reblog) fail('unavailable');
    return {...excerpt(req,plain(data.content),'post'),date:text(data.created_at,40)};
  }
  if (!Array.isArray(data.descendants)) fail('unreadable_response');
  const linked = new Set([req.id]), rows = [];
  for (const c of data.descendants) {
    if (c?.visibility !== 'public' || !id(c.id) || c.reblog || !linked.has(c.in_reply_to_id)) continue;
    linked.add(c.id);
    const user = c.account?.acct;
    if (typeof user !== 'string' || !/^[\w.-]+(?:@[\w.-]+)?$/.test(user)) continue;
    rows.push({id:c.id,parent:c.in_reply_to_id,url:'https://mastodon.social/@' + user + '/' + c.id,
      text:plain(c.content),date:c.created_at});
  }
  return comments(req,rows,{selection:'public_descendants_visible_to_mastodon.social'});
}

export async function bluesky(req,{get}) {
  const rpc = 'https://public.api.bsky.app/xrpc/';
  const did = req.actor.startsWith('did:') ? req.actor
    : (await get(rpc+'com.atproto.identity.resolveHandle?handle='+encodeURIComponent(req.actor))).did;
  if (!/^did:plc:[a-z2-7]{24}$/.test(did)) fail('unexpected_destination');
  const uri = 'at://' + did + '/app.bsky.feed.post/' + req.id;
  const params = new URLSearchParams({uri,depth:req.action === 'comments' ? 8 : 0,parentHeight:0});
  const {thread} = await get(rpc+'app.bsky.feed.getPostThread?'+params);
  if (thread?.blocked || thread?.notFound) fail('restricted');
  if (thread?.post?.uri !== uri || thread.post.author?.did !== did) fail('unexpected_destination');
  if (req.action !== 'comments') return {...excerpt(req,thread.post.record?.text,'post'),date:text(thread.post.record?.createdAt,40)};
  const queue = [thread], rows = [];
  for (const node of queue) {
    for (const child of node.replies ?? []) {
      const p = child?.post;
      const m = /^at:\/\/(did:plc:[a-z2-7]{24})\/app\.bsky\.feed\.post\/([a-z2-7]{13})$/.exec(p?.uri);
      if (!m || child.blocked || child.notFound || p.author?.did !== m[1] || p.record?.reply?.parent?.uri !== node.post.uri) continue;
      queue.push(child);
      rows.push({id:p.uri,parent:node.post.uri,url:'https://bsky.app/profile/' + m[1] + '/post/' + m[2],
        text:p.record.text,date:p.record.createdAt});
    }
  }
  return comments(req,rows,{selection:'public_thread_up_to_eight_levels'});
}
