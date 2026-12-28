import test from 'node:test';
import assert from 'node:assert/strict';
import {callFree} from '../scripts/treg-http.mjs';

const tregToken = 'test-only';
const req = {endpoint:'treg.web.search',body:{q:'public research'}};
const headers = {'X-Treg-Cost-Micro':'0'};
const data = {output:{results:[]}};

test('Treg sends one free request, with the token confined to the Treg header', async()=>{
  const calls = [];
  const transport = async(url,options)=>{
    calls.push({url,...options});
    return Response.json(data,{headers});
  };
  assert.deepEqual(await callFree(req,{tregToken,transport}),data);
  await callFree({endpoint:'litescrape.app_store.reviews',query:{product_id:'123'}},{tregToken,transport});
  assert.equal(calls.length,2);
  const [post,get] = calls;
  assert.equal(post.url,'https://treg.to/call/treg.web.search:free');
  assert.equal(post.method,'POST');
  assert.equal(post.body,JSON.stringify(req.body));
  assert.equal(post.headers['X-Treg-Route-Waterfall'],'0');
  assert.equal(get.url,'https://treg.to/call/litescrape.app_store.reviews:free?product_id=123');
  assert.equal(get.method,'GET');
  assert.equal(get.body,undefined);
  for (const call of calls) {
    assert.equal(call.credentials,'omit');
    assert.equal(call.redirect,'error');
    assert.equal(call.referrerPolicy,'no-referrer');
    assert.equal(call.headers['X-Treg-Token'],tregToken);
  }
});

test('Treg rejects missing keys, credential echoes in requests and endpoint overrides offline', async()=>{
  let calls = 0;
  const transport = async()=>{calls++;};
  await assert.rejects(callFree(req,{tregToken:'',transport}),{status:'treg_not_configured'});
  for (const invalid of [
    {body:{q:tregToken}}, {body:undefined,query:{id:tregToken}},
    {endpoint:'treg.web.search?mode=pro'}, {endpoint:'../treg.web.search'}, {endpoint:'treg.web.search:pro'}
  ]) await assert.rejects(callFree({...req,...invalid},{tregToken,transport}),{status:'invalid_request'});
  assert.equal(calls,0);
});

test('Treg stops on refusals, unsafe responses and missing zero-cost receipts without retry or leakage', async()=>{
  for (const [res,status] of [
    [new Response('PRIVATE',{status:451}),'opted_out'],
    [new Response('PRIVATE',{status:403}),'restricted'],
    [new Response('PRIVATE',{status:402}),'cost_blocked'],
    [new Response('PRIVATE',{status:429,headers:{'Retry-After':'60'}}),'rate_limited'],
    [Response.redirect('https://example.org/PRIVATE'),'unavailable'],
    [Response.json(data),'cost_blocked'],
    [Response.json(data,{headers:{'X-Treg-Cost-Micro':'1'}}),'cost_blocked'],
    [Response.json({...data,_treg:{outcome:'miss'}},{headers}),'no_results'],
    [Response.json({...data,_treg:{outcome:'weak'}},{headers}),'unavailable'],
    [Response.json(data,{headers:{...headers,'X-Treg-Route-Stopped':'free_call_limit'}}),'rate_limited'],
    [Response.json({...data,_treg:{paid_retry:'PRIVATE'}},{headers}),'cost_blocked'],
    [Response.json(data,{headers:{...headers,'X-Treg-Upstream-Failed':'1'}}),'unavailable'],
    [Response.json({output:{error:'PRIVATE'}},{headers}),'unavailable'],
    [Response.json({output:{text:tregToken}},{headers}),'unreadable_response'],
    [new Response('PRIVATE',{headers}),'unreadable_response'],
    [Response.json({raw:'x'.repeat(3_000_000)},{headers}),'oversized'],
    [null,'unavailable']
  ]) {
    let calls = 0;
    const transport = async()=>{calls++; if (!res) throw new Error('PRIVATE'); return res;};
    await assert.rejects(callFree(req,{tregToken,transport}),error=>{
      assert.equal(error.status,status);
      assert.equal(error.message,status);
      if (res?.status===429) assert.equal(error.retryAfterSeconds,60);
      return true;
    });
    assert.equal(calls,1);
  }
});
