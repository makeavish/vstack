import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from '../scripts/research.mjs';

const url = 'https://x.com/example/status/123456';
const post = {type:'status',id:'123456',url,text:'hello',author:{screen_name:'example'},
  created_timestamp:1798026222,replying_to:null};
const read = {action:'read',url,provider:'fxtwitter'};

async function lookup(input, response) {
  const calls = [], spawns = [];
  const result = await run(input,{
    key:'PRIVATE',
    async transport(url, options) { calls.push({url,...options}); return response; },
    spawn(...args) { spawns.push(args); return {status:1}; }
  });
  assert.equal(spawns.length,0);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
  return {result,calls};
}

test('FxTwitter accepts only public X IDs on supported operations',async()=>{
  for (const input of [
    {action:'search',site:'x',query:'launch',provider:'fxtwitter'},
    {...read,url:'https://news.ycombinator.com/item?id=123456'}, {...read,url:url+'?token=PRIVATE'},
    {...read,url:'https://api.fxtwitter.com/2/status/123456'}, {...read,url:url+'%2Fother'},
    {action:'read',url:'https://x.com/example/status/0'},
    {...read,action:'comments',compare:true}, {...read,headers:{cookie:'PRIVATE'}}
  ]) {
    const {result,calls} = await lookup(input);
    assert.equal(result.status,'invalid_request');
    assert.equal(calls.length,0);
  }
});

test('one anonymous GET sends only the post ID, even for an empty conversation',async()=>{
  for (const [action,path,status] of [['read','status','ok'],['comments','conversation','no_comments_found']]) {
    const input = {action,url:url+'/photo/1?ref=PRIVATE#PRIVATE'};
    const {result,calls} = await lookup(input,Response.json({code:200,status:post,replies:[]}));
    assert.equal(result.status,status);
    assert.equal(result.provider,'fxtwitter');
    assert.equal(calls.length,1);
    const [req] = calls;
    assert.equal(req.url,'https://api.fxtwitter.com/2/'+path+'/123456');
    assert.equal(req.method,'GET');
    assert.equal(req.body,undefined);
    assert.equal(req.redirect,'error');
    assert.equal(req.credentials,'omit');
    assert.equal(req.referrerPolicy,'no-referrer');
    assert.match(req.headers['User-Agent'],/^vstack-research\//);
    assert.ok([...new Headers(req.headers).keys()].every(key=>['accept','user-agent'].includes(key)));
    assert.doesNotMatch(JSON.stringify(req),/PRIVATE|example/);
  }
});

test('FxTwitter errors and mismatched posts neither leak the payload nor trigger a retry',async()=>{
  const wrong = changes=>Response.json({code:200,status:{...post,text:'PRIVATE',...changes}});
  for (const [response,expected] of [
    [new Response('PRIVATE',{status:403}),'restricted'],
    [new Response('PRIVATE',{status:429,headers:{'Retry-After':'60'}}),'rate_limited'],
    [Response.json({code:403,message:'PRIVATE'}),'restricted'],
    [new Response('PRIVATE',{status:302,headers:{Location:'https://PRIVATE.invalid'}})],
    [new Response(JSON.stringify({code:200,status:post}),{headers:{'Content-Type':'text/html'}}),'unreadable_response'],
    [Response.json({error:'PRIVATE'+'x'.repeat(3_000_000)}),'oversized'],
    [new Response('{"PRIVATE":',{headers:{'Content-Type':'application/json'}})],
    [wrong({id:'123457'})], [wrong({id:123456})], [wrong({url:url+'7'})],
    [wrong({url:'https://x.com.invalid/example/status/123456'})]
  ]) {
    const {result,calls} = await lookup({action:'read',url},response);
    assert.equal(calls.length,1);
    assert.ok(!['ok','partial'].includes(result.status));
    if (expected) assert.equal(result.status,expected);
    if (expected==='rate_limited') assert.equal(result.retryAfterSeconds,60);
  }
});
