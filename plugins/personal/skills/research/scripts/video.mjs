import {checkError, fail} from './http.mjs';
import {comments, excerpt, leads, text} from './evidence.mjs';
import {target} from './requests.mjs';

const valid = value => typeof value === 'string' && /^[A-Za-z0-9_-]{3,180}$/.test(value);
function comment(req, id, body, parent, date) {
  if (!valid(id)) return {text:''};
  return {id, url:req.url + '&lc=' + id, text:body, parent:valid(parent) ? parent : undefined, date};
}

export async function shark(req,{get}) {
  const sort = req.sort ?? 'newest';
  const options = new URLSearchParams({sort,limit:req.limit,maxComments:req.limit,includeReplies:'true'});
  const data = await get('https://www.commentshark.com/api/v1/public/videos/' + req.id + '/comments?' + options);
  if (data.videoId !== req.id) fail('unexpected_destination');
  if (data.commentsDisabled === true || data.comments_disabled === true) fail('comments_disabled');
  if (!Array.isArray(data.comments)) fail('unreadable_response');
  const rows = data.comments.map(c => comment(req,c.commentId,c.textOriginal,c.parentCommentId,c.publishedAt));
  return comments(req, rows, {selection:sort, inlineRepliesOnly:true, capped:!!(data.reachedCap || data.reachedSizeLimit)});
}

export async function wondel(req, {call}) {
  if (req.action === 'search') {
    const data = await call('wondel','youtube_search',{search_query:req.query});
    if (!Array.isArray(data.video_results)) fail('unreadable_response');
    return leads(req, data.video_results.map(v => ({url:v.link,title:v.title,date:v.published_date,excerpt:v.description})));
  }
  async function fetchVideo(method, args = {}) {
    const result = await call('wondel',method,{v:req.id,...args});
    checkError(result.search_metadata);
    if (result.query?.v !== req.id || (result.video_id && result.video_id !== req.id) ||
        (result.search_parameters?.v && result.search_parameters.v !== req.id)) fail('unexpected_destination');
    return result;
  }
  if (req.action === 'transcript') {
    const data = await fetchVideo('youtube_transcript',req.lang ? {language_code:req.lang} : {});
    if (!Array.isArray(data.transcript) || !data.transcript.length) fail('no_transcript');
    const lines = data.transcript.filter(t => typeof t.snippet === 'string' && t.snippet.trim()).map(t => {
      const stamp = Number.isFinite(t.start_ms) && t.start_ms >= 0 ? '[' + Math.floor(t.start_ms / 1000) + 's] ' : '';
      return stamp + t.snippet;
    });
    const clip = excerpt(req,lines.join(' '),'transcript_excerpt');
    return {...clip,languageRequested:req.lang, providerNote:text(data.note,220) || undefined};
  }
  const video = await fetchVideo('youtube_video');
  if (req.action === 'read') return {...excerpt(req,[video.title,video.description].filter(Boolean).join('\n'),'video_metadata'),
    published:text(video.published_date,50)};
  if (video.comments_disabled === true) fail('comments_disabled');
  const token = video.comments_next_page_token;
  if (typeof token !== 'string' || !token || token.length > 8192) fail('comments_unavailable');
  const data = await fetchVideo('youtube_video',{next_page_token:token});
  if (data.commentsDisabled === true || data.comments_disabled === true) fail('comments_disabled');
  if (!Array.isArray(data.comments)) fail('unreadable_response');
  const rows = data.comments.map(c => {
    if (c.link) {
      const ref = target(c.link);
      if (ref?.site !== 'youtube' || ref.id !== req.id || new URL(c.link).searchParams.get('lc') !== c.comment_id)
        fail('unexpected_destination');
    }
    return comment(req,c.comment_id,c.content,undefined,c.published_date);
  });
  const count = data.extracted_comment_count;
  return comments(req,rows,{selection:'first_page', reportedTotal:Number.isSafeInteger(count) && count >= 0 ? count : undefined});
}
