// Reproducible synthetic snapshots. No real provider or browser can be contacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from '../scripts/research.mjs';
import {connection} from '../scripts/http.mjs';
import {readFileSync} from 'node:fs';

const x='https://x.com/example/status/123456';
const yt='https://www.youtube.com/watch?v=jNQXAC9IVRw', videoId='jNQXAC9IVRw';
const li='https://www.linkedin.com/posts/example_launch-activity-7445239834580836353-wcRF';
const hn='https://news.ycombinator.com/item?id=47603657';
const mastodon='https://mastodon.social/@Mastodon/117746010667745733';
const stack='https://stackoverflow.com/questions/11227809';
const bsky='https://bsky.app/profile/bsky.app/post/3n4nsllwo622v';
const request = (url,options={})=>({action:'comments',url,...options});
const json = data=>Response.json(data);
const ok = data=>json({jsonrpc:'2.0',id:1,result:typeof data==='string' ?
    {content:[{type:'text',text:data}]} : {structuredContent:data}});
const parallel = (url,body)=>ok({results:[{url,full_content:body,acquired_at:'2026-11-02'}]});
const exa = (url,body)=>ok('Page title\nURL: '+url+'\n'+body);
const video = data=>ok({query:{v:videoId},...data});
const actor = author=>'[' + author + '](https://www.linkedin.com/in/name?trk=public_post_comment_actor-name)';
const first = () => exa(li,'## Comments\n**Alice** 2026-11-01\n> Equal text\n\n**Jane**\n> Different text\n## More\n**Spurious**\n> Ignore me');
const second = () => parallel(li,actor('Bob')+'\nEqual text\n[Reply](https://www.linkedin.com/signup/)\n'+actor('Eve')+'\nA third comment\n## Other\n');
function sandbox(...responses) {
  const calls=[],spawned=[];
  const opts={key:'',transport:async(url,opts)=>{
    calls.push([new URL(url),opts.body && JSON.parse(opts.body).params]);
    return responses.shift();
  },spawn(cmd,...a){spawned.push(cmd);return {error:{code:'ETIMEDOUT'}}}};
  return {calls,spawned,run:input=>run(input,opts)};
}

test('the full set of documented examples validates offline, including every browser recipe',async()=>{
  const fake=sandbox();
  for (const name of ['SKILL.md','references/sources.md','references/aside.md','references/treg.md']) {
    const doc=readFileSync(new URL('../'+name,import.meta.url),'utf8');
    const snippets=doc.split('\n').filter(line=>line.startsWith('{'));
    assert.ok(snippets.length);
    for (const snippet of snippets) {
      const result=await fake.run({...JSON.parse(snippet),dryRun:true});
      assert.equal(result.status,'plan',name+' '+snippet);
      assert.equal(result.browser,name==='references/aside.md');
    }
  }
  assert.equal((await fake.run({action:'doctor',dryRun:true})).status,'plan');
  assert.equal(fake.calls.length+fake.spawned.length,0);
});

test('MCP methods are allowlisted per host and incomplete frames cannot become empty results',async()=>{
  const io=connection(()=>assert.fail('unknown endpoint'),AbortSignal.timeout(1000));
  for (const [server,name] of [['you','web_fetch'],['parallel','run_task'],['constructor','test']])
    await assert.rejects(io.call(server,name,{}),/invalid_request/);
  for(const res of [json({jsonrpc:'2.0',id:2,result:{structuredContent:{results:[]}}}),ok({}),ok({results:'oops'})]){
    const s=sandbox(res);
    const result=await s.run({action:'search',site:'linkedin',query:'launch'});
    assert.equal(result.status,'unreadable_response');assert.equal(s.calls.length,1);
  }
});

test('Codex preflight timeouts, unexpected login states and sign-in errors never trigger a reader or Aside',async()=>{
  const s=sandbox();
  assert.equal((await s.run({action:'search',site:'reddit',query:'launch'})).status,'timeout');
  assert.deepEqual(s.spawned,['codex']);assert.equal(s.calls.length,0);
  for(const status of [0,1]){
    const r=await run({action:'search',site:'reddit',query:'launch'},{spawn:()=>({status,stderr:'unknown configuration'}),
      transport:()=>assert.fail('no external reader')});
    assert.equal(r.status,'codex_error');assert.equal(r.attempts.length,1);
  }
});

test('even explicit Aside inputs reject tokens, unsafe links and credential-shaped queries',async()=>{
  const s=sandbox();
  for(const data of [
    {action:'search',site:'x',query:'Authorization: Bearer PRIVATE'},
    {action:'search',site:'x',query:'user@example.invalid'},
    {action:'read',url:x+'?access_token=PRIVATE'},{action:'read',url:yt+'&v=abcdefgh123'}
  ]) assert.equal((await s.run({...data,provider:'aside',reason:'user_requested'})).status,'invalid_request');
  assert.equal(s.calls.length+s.spawned.length,0);
});

test('LinkedIn comparison deduplicates normalized text and withholds disputed authors',async()=>{
  const s=sandbox(first(),second());
  const r=await s.run(request(li,{compare:true}));
  assert.equal(r.kind,'combined_comment_sample');assert.equal(r.distinctSampled,3);
  assert.equal(r.items[0].author,undefined);assert.equal(r.items[0].authorUncertain,true);
  assert.deepEqual(r.items[0].providers,['exa','parallel']);assert.equal(r.items[1].author,'Jane');
  assert.equal(r.items[2].text,'A third comment');assert.equal(r.compared[0].readable,2);
  assert.equal(s.calls[1][1].arguments.allow_live_fetch,false);
  assert.ok(!JSON.stringify(r).includes('Ignore me'));
});

test('identical excerpts do not collapse different long LinkedIn comments',async()=>{
  const prefix='long '.repeat(240);
  const s=sandbox(exa(li,'## Comments\n**Alice**\n> '+prefix+'A'),parallel(li,actor('Bob')+'\n'+prefix+'B'));
  const r=await s.run(request(li,{compare:true}));
  assert.equal(r.items[0].text,r.items[1].text);assert.equal(r.distinctSampled,2);
});

test('comparison can read past an unstructured page and retains usable comments when the second reader stops',async()=>{
  const a=sandbox(exa(li,'Article but no comment headers'),second());
  const partial=await a.run(request(li,{compare:true}));
  assert.equal(partial.status,'partial');assert.equal(partial.returned,2);assert.equal(a.calls.length,2);
  assert.equal(partial.attempts[0].commentsStatus,'unstructured_or_missing');
  const b=sandbox(first(),new Response('',{status:429}));
  const limited=await b.run(request(li,{compare:true}));
  assert.equal(limited.status,'partial');assert.equal(limited.returned,2);
  assert.equal(limited.attempts[1].status,'rate_limited');assert.equal(b.spawned.length,0);
  const c=sandbox(exa(li,'# Log in to continue'),second());
  assert.equal((await c.run(request(li,{compare:true}))).status,'restricted');
  assert.equal(c.calls.length,1);
});

test('X oEmbed confirms the requested post and discussions omit earlier and suggested items',async()=>{
  const o=sandbox(json({url:x,html:'<p>Original &amp; source</p><script>PRIVATE</script>',author_name:'NASA'}));
  const post=await o.run({action:'read',url:x,provider:'oembed'});
  assert.equal(post.text,'Original & source');assert.equal(o.calls[0][0].hostname,'publish.x.com');
  const s=sandbox(parallel(x,'* [Yesterday]('+x+'1) Prior\n* [Yesterday]('+x+') Original\n* [Today]('+x+'2) Nearby\n* [Today]('+x+'2) Repeated\n## See all the replies\n* [Today]('+x+'3) Other'));
  const r=await s.run(request(x,{provider:'parallel'}));
  assert.equal(r.items.length,1);assert.equal(r.items[0].text,'Nearby');assert.match(r.relationship,/verify_reply_parent/);
});

test('You.com page and search samples validate the source and retain boundaries',async()=>{
  const s=sandbox(ok({output:{contents:{full_page:{markdown:'## Comments\n- **A**: Good work'}},url:li}}),
    ok({results:{web:[{url:x,title:'A',snippets:['First','second']} ]}}));
  const r=await s.run(request(li,{provider:'you'}));
  assert.equal(r.items.length,1);assert.equal(r.items[0].author,'A');
  assert.equal(s.calls[0][0].href,'https://api.you.com/mcp/free');
  assert.equal(s.calls[0][1].arguments.extraction_source,'cache');
  const query=await s.run({action:'search',site:'x',query:'Tech',provider:'you'});
  assert.equal(query.items[0].excerpt,'First second');
});

test('CommentShark counts nonempty distinct IDs and preserves inline parents and selection',async()=>{
  const rows=[
    {commentId:'one',textOriginal:'Hello'}, {commentId:'two',textOriginal:'Hello',parentCommentId:'one'},
    {commentId:'two',textOriginal:'Duplicate'}, {commentId:'three',textOriginal:'  '},
    {commentId:'four',textOriginal:'[deleted]'}, {commentId:'bad:',textOriginal:'Invalid ID'}
  ];
  const s=sandbox(json({videoId,comments:rows,reachedCap:true}));
  const r=await s.run(request(yt,{sort:'random',limit:6}));
  assert.deepEqual([r.inspected,r.readable,r.returned],[6,2,2]);
  assert.equal(r.items[1].parent,'one');assert.equal(r.items[1].url,yt+'&lc=two');assert.equal(r.capped,true);
  assert.equal(s.calls[0][0].searchParams.get('sort'),'random');assert.equal(s.calls[0][0].searchParams.get('maxComments'),'6');
});

test('Wondel follows only the first comments token for the same video when the primary sample is empty',async()=>{
  const s=sandbox(json({videoId,comments:[]}),video({comments_next_page_token:'PRIVATE'}),
    video({extracted_comment_count:1000,comments:[{comment_id:'one',link:yt+'&lc=one',content:'Text'}],
      comments_next_page_token:'MORE'}));
  const r=await s.run(request(yt));
  assert.equal(s.calls.length,3);assert.equal(r.provider,'wondel');assert.equal(r.returned,1);assert.equal(r.reportedTotal,1000);
  assert.equal(s.calls[1][0].href,s.calls[2][0].href);
  assert.deepEqual(s.calls[2][1].arguments,{v:videoId,next_page_token:'PRIVATE'});
  assert.doesNotMatch(JSON.stringify(r),/PRIVATE|MORE/);
});

test('disabled comments, wrong video IDs, mismatched continuation and comments halt the lookup',async()=>{
  for(const [list,expected] of [
    [[json({videoId,commentsDisabled:true,comments:[]})],'comments_disabled'],
    [[json({videoId:'abcdefgh123',comments:[]})],'unexpected_destination'],
    [[json({videoId,comments:[]}),video({video_id:'abcdefgh123'})],'unexpected_destination'],
    [[json({videoId,comments:[]}),video({comments_next_page_token:'PRIVATE'}),video({comments:[
       {comment_id:'abc',content:'Text',link:yt+'&lc=xyz'}]})],'unexpected_destination']
  ]) {
    const s=sandbox(...list);const r=await s.run(request(yt));
    assert.equal(r.status,expected);assert.equal(s.calls.length,list.length);assert.equal(s.spawned.length,0);
  }
});

test('captions do not count as comments and offsets are scoped to one reader',async()=>{
  const body='## Description\nNot captions\n## Transcript\n'+'a'.repeat(6500)+'final words\n## Suggested\nOther';
  const s=sandbox(exa(yt,body),exa(yt,body),exa(yt,body),video({transcript:[{snippet:'Hola',start_ms:2500}]}));
  const req={action:'transcript',url:yt,provider:'exa'};
  const part=await s.run(req);
  assert.equal(part.kind,'transcript_excerpt');assert.equal(part.nextOffset,6500);
  assert.equal((await s.run({...req,offset:part.nextOffset})).text,'final words');
  const comments=await s.run(request(yt,{provider:'exa'}));
  assert.equal(comments.status,'partial');assert.equal(comments.readable,undefined);
  const lang=await s.run({action:'transcript',url:yt,lang:'es'});
  assert.equal(lang.text,'[2s] Hola');assert.equal(s.calls[3][1].arguments.language_code,'es');
});

test('HN uses the official item for metadata and preserves IDs and nesting from Algolia, including replies under deleted comments',async()=>{
  const story={id:47603657,title:'Launch',kids:[1,2],descendants:999};
  const s=sandbox(json(story),json({...story,children:[
    {id:1,text:'<p>Root</p>',parent_id:story.id,children:[{id:3,parent_id:1,text:'[flagged]'}]},
    {id:2,deleted:true,children:[{id:4,parent_id:2,text:'Nested'}]},
    {id:5,parent_id:story.id,text:'Root'}
  ]}),json({...story,children:[{id:7,parent_id:9,text:'Other'}]}));
  const item=await s.run({action:'read',url:hn});
  assert.equal(item.reportedTotal,999);assert.equal(item.directChildren.length,2);
  assert.equal(s.calls[0][0].hostname,'hacker-news.firebaseio.com');
  const r=await s.run(request(hn,{limit:2}));
  assert.equal(r.readable,3);assert.equal(r.returned,2);assert.deepEqual(r.items.map(c=>c.id),['1','5']);
  assert.equal(r.items[0].parent,String(story.id));assert.equal(r.items[0].text,'Root');
  assert.equal((await s.run(request(hn))).status,'unexpected_destination');
});

test('HN by date restricts to stories, and Sidetrip stays at two levels and four replies',async()=>{
  const s=sandbox(json({hits:[{objectID:'47603657',title:'Post'}]}),ok({item:{id:47603657},
    comments:[{id:1,text:'Root',replies:[{id:2,text:'Nested'}]}]}));
  assert.equal((await s.run({action:'search',site:'hn',query:'launch',sort:'new'})).items[0].url,hn);
  assert.equal(s.calls[0][0].pathname,'/api/v1/search_by_date');
  assert.equal(s.calls[0][0].searchParams.get('tags'),'story');
  const r=await s.run(request(hn,{provider:'sidetrip'}));
  assert.equal(r.items[1].parent,'1');assert.deepEqual(s.calls[1][1].arguments,{id:47603657,depth:2,replies:4});
});

test('Bluesky resolves public handles and verifies parent and child URIs',async()=>{
  const did='did:plc:'+'a'.repeat(24);
  const post=id=>({uri:'at://'+did+'/app.bsky.feed.post/'+id,author:{did}});
  const root=post('3n4nsllwo622v'),child=post('3n4nsllwo622w');
  const reply=uri=>({post:{...child,record:{text:'Ok',reply:{parent:{uri}}}}});
  const s=sandbox(json({did}),json({thread:{post:root,replies:[reply(root.uri),reply('other'),{blocked:true}]}}));
  const r=await s.run(request(bsky));
  assert.equal(r.returned,1);assert.equal(r.items[0].parent,root.uri);
  assert.equal(s.calls[1][0].searchParams.get('depth'),'8');
});

test('Mastodon only returns public, linked descendants and Stack Overflow exposes quota and backoff',async()=>{
  const row={id:'111',visibility:'public',content:'<p>Yes</p>',in_reply_to_id:'117746010667745733',account:{acct:'test'}};
  const s=sandbox(json({descendants:[row,{...row,id:'222',visibility:'unlisted'},{...row,id:'333',in_reply_to_id:'999'}]}),
    json({items:[{post_id:11227809,comment_id:7,body:'Hello'}],has_more:true,backoff:20,quota_remaining:12}));
  const result=await s.run(request(mastodon));
  assert.equal(result.returned,1);assert.equal(result.items[0].text,'Yes');
  const r=await s.run(request(stack));
  assert.equal(r.hasMore,true);assert.equal(r.backoffSeconds,20);assert.equal(r.quotaRemaining,12);
  assert.ok(r.items[0].url.endsWith('#comment7_11227809'));
});

test('Hacker News and Exa searches apply a UTC publication window and never broaden it on a gap',async()=>{
  const dates={since:'2026-04-01',until:'2026-05-01'};
  const input={action:'search',site:'hn',query:'launch',...dates};
  const s=sandbox(json({hits:[
    {objectID:'123',title:'Start',created_at:'2026-04-01T00:00:00Z'},
    {objectID:'124',title:'Excluded',created_at:'2026-05-01T00:00:00Z'},
    {objectID:'125',title:'Unknown'}
  ]}),ok({results:[{url:li,publishedDate:'2026-04-12',title:'Post'}]}),
  json({hits:[{objectID:'111',title:'Unknown',created_at:'2026-04-31'}]}));
  const r=await s.run(input);
  assert.equal(r.items.length,1);assert.equal(r.items[0].title,'Start');
  assert.deepEqual(r.window,{...dates,undated:1,outsideWindow:1});
  assert.equal(s.calls[0][0].searchParams.get('numericFilters'),
    'created_at_i>='+Date.parse(dates.since)/1000+',created_at_i<'+Date.parse(dates.until)/1000);
  assert.equal((await s.run({...input,site:'linkedin',provider:'exa'})).items[0].url,li);
  assert.equal(s.calls[1][1].arguments.startPublishedDate,dates.since);
  assert.equal(s.calls[1][1].arguments.endPublishedDate,dates.until);
  assert.equal((await s.run(input)).status,'unverified_dates');
  for(const bad of [{since:'2026-02-29'},{until:undefined},{until:'2026-01-01'},{site:'x'},{provider:'parallel'}])
    assert.equal((await s.run({...input,...bad})).status,'invalid_request');
  assert.equal(s.calls.length,3);assert.equal(s.spawned.length,0);
});

test('rate-limit guidance is sanitized, including on a partial comparison, and never triggers a retry',async()=>{
  const s=sandbox(first(),new Response('PRIVATE',{status:429,headers:{'retry-after':'900'}}),
    new Response('PRIVATE',{status:429,headers:{'retry-after':'PRIVATE'}}));
  const r=await s.run(request(li,{compare:true}));
  assert.equal(r.status,'partial');assert.equal(r.attempts[1].retryAfterSeconds,900);
  const xResult=await s.run(request(x));
  assert.equal(xResult.status,'rate_limited');assert.equal(xResult.retryAfterSeconds,undefined);
  assert.doesNotMatch(JSON.stringify([r,xResult]),/PRIVATE/);
  assert.equal(s.calls.length,3);assert.equal(s.spawned.length,0);
});
