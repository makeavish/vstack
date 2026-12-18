// Offline fixtures only. No access to a real key, Aside, a social login or Monid.
import test from "node:test";
import assert from "node:assert/strict";
import {runMonid} from "../scripts/monid.mjs";

const key = "monid_fixture_never_use";
const price = {type:"PER_CALL",amount:{value:0,currency:"USD"}};
const samples = {
  reddit:["1s9orq4","https://www.reddit.com/r/nasa/comments/1s9orq4/launch/"],
  youtube:["Tf_UjBMIzNo","https://www.youtube.com/watch?v=Tf_UjBMIzNo"],
  tiktok:["1234567890123456789","https://www.tiktok.com/@example/video/1234567890123456789"]
};
const cases = [
  ["reddit","search","query","Artemis II"],
  ["reddit","post","postId",samples.reddit[0]],
  ["reddit","comments","postId",samples.reddit[0]],
  ["tiktok","search","keyword","Artemis II"],
  ["tiktok","video","videoId",samples.tiktok[0]],
  ["tiktok","comments","id",samples.tiktok[0]],
  ["tiktok","transcript","videoId",samples.tiktok[0]],
  ["youtube","search","query","Artemis II"],
  ["youtube","video","videoId",samples.youtube[0]],
  ["youtube","comments","videoId",samples.youtube[0]],
  ["youtube","transcript","videoId",samples.youtube[0]],
];
const fieldSchema = field => ({type:"object",required:[field],properties:{[field]:{type:"string"},limit:{type:"integer"}}});
const json = (data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
function example(site,action) {
  const [id,url]=samples[site], item={url,id,title:"Launch",postedAt:"2026-04-01",likes:33};
  if (["user","profile","channel"].includes(action)) return {handle:"example",displayName:"Example"};
  if (action==="comments") return {comments:[{text:"Public comment"}]};
  if (action==="transcript") return {videoId:id,text:"Public transcript"};
  if (["post","video"].includes(action)) return item;
  return {data:{[site==="reddit"?"posts":"videos"]:[item]}};
}
async function fixture({entry=cases[0], args, inspect={}, complete={}, reply, token=key, location="body"}={}) {
  const [site,action,field,value]=entry, calls=[];
  const scope={provider:"sft",endpoint:"/free/"+site+"/"+action};
  const meta={...scope,price,method:"POST",input:{[location]:fieldSchema(field),bodyType:"json"},...inspect};
  const done={...scope,price,runId:"sample",status:"COMPLETED",providerResponse:{httpStatus:200},
    billing:{reportedCost:{value:0,currency:"USD",unit:"MICRO_DOLLAR"}},output:example(site,action),...complete};
  const transport=async (url,options)=>{
    calls.push({url,...options,payload:JSON.parse(options.body)});
    const custom=reply?.(calls.length);
    return custom ?? json(calls.length===1?meta:done);
  };
  const result=await runMonid(args??["monid",site,action,value],{key:token,transport});
  assert.ok(calls.length<=2);
  assert.equal(JSON.stringify(result).includes(key),false);
  for (const [index,c] of calls.entries()) {
    assert.equal(c.url,"https://api.monid.ai/v1/"+(index?"run":"inspect"));
    assert.equal(c.method,"POST");assert.equal(c.redirect,"error");assert.equal(c.credentials,"omit");
    assert.equal(c.cache,"no-store");assert.equal(c.referrerPolicy,"no-referrer");
    assert.equal(c.headers.Authorization,"Bearer "+key);
    assert.equal(c.body.includes(key),false);
    assert.deepEqual(c.payload,index?{...scope,input:{[location]:{[field]:value}},maxCost:0}:scope);
    assert.equal(c.signal,calls[0].signal);
  }
  return {result,count:calls.length};
}
test("all 11 explicit routes inspect without search terms, then run once under the zero cap", async ()=>{
  for(const entry of cases) {
    const {result,count}=await fixture({entry});
    assert.equal(count,2);assert.equal(result.status,"ok",entry.join(" "));
    assert.equal(result.site,entry[0]);assert.equal(result.action,entry[1]);
    if(result.leads) assert.equal(result.leads[0].url,samples[entry[0]][1]);
    else assert.ok(result.transcript||result.comments);
  }
  const {result}=await fixture({args:["monid","reddit","Artemis II"],location:"queryParams"});
  assert.equal(result.status,"ok");
});
test("no credentials, invalid inputs and non-allowlisted endpoints cause zero requests",async ()=>{
  for(const args of [
    ["monid","x","test"],["monid","linkedin","test"],["monid","all","test"],
    ["monid","reddit","search/../costly","test"],["monid","youtube","paid","test"],
    ["monid","tiktok","comments","abc"],["monid","youtube","video","bad"],
    ["monid","reddit","user","u/example"],["monid","reddit","secret@example.com"],
    ["monid","reddit","https://reddit.com"],["monid","reddit","cookie:foo"],["monid","reddit",key],
    ["monid","reddit","a\nb"],["monid","reddit","x".repeat(181)],["monid","reddit",""],
    ["monid","reddit","search","test","--bill"]
  ]) {
    const {result,count}=await fixture({args});
    assert.equal(result.status,"invalid_request");assert.equal(count,0);
  }
  for(const token of ["","a-foreign-key","monid_bad\nheader"]) {
    const {result,count}=await fixture({token});
    assert.equal(result.status,token?"invalid_request":"key_required");assert.equal(count,0);
  }
});
test("any paid, variable, ambiguous, redirected or out-of-scope inspection blocks the run",async ()=>{
  const prices=[null,{}, {...price,type:"PER_RESULT"},{...price,type:"METERED"},
    ...[1,-1,null,"0"].map(value=>({...price,amount:{value,currency:"USD"}})),
    {...price,amount:{value:0,currency:"EUR"}},...["tiers","per","variants","flatFee","selectors","unit"].map(k=>({...price,[k]:[]}))];
  for(const inspect of [...prices.map(price=>({price})),{provider:"other"},{endpoint:"/paid/reddit/search"},
    {endpoint:"/free/youtube/search"},{method:"GET"},{deprecation:{replacement:"other"}},{fallbackReason:"AUTH"},
    {status:"FAILED"},{success:false},{byok:{enabled:true}}]) {
    const {count,result}=await fixture({inspect});
    assert.equal(count,1);assert.ok(["unavailable","cost_blocked"].includes(result.status));
  }
});
test("schema drift, additional mandatory inputs and URL-only fields stop before the run",async ()=>{
  const body=fieldSchema("query");
  for(const input of [null,{}, {body:fieldSchema("token")},{body,bodyType:"form"},
    {body:{...body,required:["query","password"]}},{body,queryParams:fieldSchema("password")},
    {body,pathParams:fieldSchema("token")},{body:{...body,oneOf:[]}},
    ...[{type:"number"},{type:"string",format:"uri"},{type:"string",maxLength:2}].map(query=>({body:{...body,properties:{query}}}))]) {
    const {count,result}=await fixture({inspect:{input}});
    assert.equal(count,1);assert.equal(result.status,"schema_mismatch");
  }
});
test("quota, payment, denial, pending, missing and failed responses never trigger a fallback or polling",async ()=>{
  for (const [http,body,expected] of [
    [429,{},"limit"],[402,{},"cost_blocked"],[401,{},"restricted"],[403,{},"restricted"],
    [200,{status:"BLOCKED"},"blocked"],[400,{errorCode:"MAX_COST_EXCEEDED"},"cost_blocked"],
    [200,{errorCode:"FREE_LOOKUPS_USED"},"limit"],[502,{providerResponse:{httpStatus:429}},"limit"],
    [200,{output:{data:{errorCode:"FORBIDDEN"}}},"restricted"],
    [200,{providerResponse:{error:{code:402}}},"cost_blocked"],
    [404,{},"not_found"],[202,{},"pending"],[307,{},"unavailable"],[500,{},"unavailable"]
  ]) for(const stage of [1,2]) {
    const {count,result}=await fixture({reply:n=>n===stage?json({...body,alternatives:[{endpoint:"/paid/other"}],message:key},http):null});
    assert.equal(count,stage);assert.equal(result.status,expected);
  }
});
test("invalid or costly completions are not reported as free results",async ()=>{
  for(const complete of [{providerResponse:{}},{providerResponse:{httpStatus:503}},{status:"FAILED"},
    {price:{...price,amount:{value:5,currency:"USD"}}},{billing:{reportedCost:{value:1,currency:"USD"}}},
    {fallbackEstimate:{value:1}},{credentialSource:"workspace"},{output:{error:"blocked"}},
    {output:{posts:[{url:samples.reddit[1],title:key}]}}]) {
    const {count,result}=await fixture({complete});
    assert.equal(count,2);assert.ok(["cost_blocked","unavailable"].includes(result.status));assert.ok(!result.leads);
  }
});
test("malformed, excessive and thrown responses stop without raw diagnostics",async ()=>{
  for (const reply of [()=>new Response("not JSON"),()=>new Response("x".repeat(128001)),
    n=>n===2?new Response("x".repeat(1500001)):null,()=>{throw Error(key)}]) {
    const {result}=await fixture({reply});
    assert.ok(["unavailable","oversized"].includes(result.status));
  }
});
test("public rows are bounded, normalized and deduplicated without visiting links",async ()=>{
  const url=samples.youtube[1],row={url:url+"&tracking=1",text:"Link https://example.com/a",postedAt:"2026-02-30",title:"x".repeat(1000)};
  const output={videos:[{url:"https://evil.example/video"},{url:"https://youtube.com.evil.example/watch?v=Tf_UjBMIzNo"},
    {url:"https://www.youtube.com/watch?v=abcdefg1234",private:true},row,{url}]};
  const {result}=await fixture({entry:cases[7],complete:{output}});
  assert.equal(result.leads.length,1);assert.equal(result.leads[0].url,url);
  assert.equal(result.leads[0].title.length,280);assert.equal(result.leads[0].published,null);
  assert.equal(result.leads[0].excerpt,"Link [link]");
  assert.equal((await fixture({entry:cases[10],complete:{output:{videoId:"wrong",text:"x"}}})).result.status,"unavailable");
  const transcript=(await fixture({entry:cases[10],complete:{output:{text:"x".repeat(10000)}}})).result;
  assert.equal(transcript.truncated,true);assert.equal(transcript.transcript.length,8000);
});
