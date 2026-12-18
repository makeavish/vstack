import {fail} from './http.mjs';
import {comments, excerpt, leads, plain, text} from './evidence.mjs';

const base = 'https://hn.algolia.com/api/v1/';
const item = id => 'https://news.ycombinator.com/item?id=' + id;
const validId = id => /^[1-9]\d{0,9}$/.test(String(id));
const removed = data => data?.deleted || data?.dead;
const epoch = time => Number.isSafeInteger(time) && time > 0 && time < 1e11 ? new Date(time * 1000).toISOString() : '';

function validate(req, story) {
  if (!story || removed(story)) fail('unavailable');
  if (String(story.id) !== req.id) fail('unexpected_destination');
}

function tree(req, children, field, selection) {
  if (!Array.isArray(children)) fail('unreadable_response');
  const rows = [], queue = [{children,parent:req.id}];
  for (const level of queue) {
    for (const c of level.children) {
      if (!validId(c?.id) || String(c.id) === req.id || (c.parent_id != null && String(c.parent_id) !== level.parent))
        fail('unexpected_destination');
      if (Array.isArray(c[field])) queue.push({children:c[field],parent:String(c.id)});
      if (!removed(c) && (!c.type || c.type === 'comment'))
        rows.push({id:String(c.id), parent:level.parent, url:item(c.id), text:plain(c.text),
          author:c.author || c.by, date:c.created_at || c.time});
    }
  }
  return comments(req,rows,{selection});
}

export async function hackerNews(req, provider, {get,call}) {
  if (provider === 'sidetrip') {
    const d = await call(provider,'get_item_with_comments',{id:Number(req.id),depth:2,replies:4});
    validate(req,d.item);
    return tree(req,d.comments,'replies','two_levels_up_to_four_per_parent');
  }
  if (req.action === 'search') {
    const params = new URLSearchParams({query:req.query,tags:'story',hitsPerPage:req.limit});
    if (req.since) params.set('numericFilters','created_at_i>=' + Date.parse(req.since)/1000 +
      ',created_at_i<' + Date.parse(req.until)/1000);
    const route = req.sort === 'new' ? 'search_by_date' : 'search';
    const d = await get(base + route + '?' + params);
    if (!Array.isArray(d.hits)) fail('unreadable_response');
    return leads(req,d.hits.filter(x => validId(x?.objectID) && !removed(x)).map(x => ({
      url:item(x.objectID),title:x.title,excerpt:plain(x.story_text),date:x.created_at
    })));
  }
  const official = provider === 'hn';
  const story = await get(official ? 'https://hacker-news.firebaseio.com/v0/item/' + req.id + '.json' : base + 'items/' + req.id);
  validate(req,story);
  if (req.action === 'comments') return tree(req,story.children,'children','indexed_tree_breadth_first');
  const body = [story.title,plain(story.text)].filter(Boolean).join('\n');
  const result = excerpt(req,body,official ? 'hn_item' : 'indexed_item');
  const total = story.descendants;
  return {...result,author:text(story.by || story.author,60),date:epoch(story.time) || text(story.created_at,40),
    reportedTotal:Number.isSafeInteger(total) && total >= 0 ? total : undefined,
    directChildren:story.kids?.filter(validId).slice(0,8).map(item)};
}
