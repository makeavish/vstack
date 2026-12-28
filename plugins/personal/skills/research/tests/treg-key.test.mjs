import assert from 'node:assert/strict';
import {userInfo} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {run} from '../scripts/research.mjs';

// Node runs each test file in its own process. Never use the host's Treg token.
delete process.env.TREG_TOKEN;
const request = {provider:'treg',site:'news',action:'search',query:'OpenTelemetry'};
function fixture(result = {status:0,stdout:'fixture-key\n'}) {
  const calls = [], tokens = [];
  const options = {
    platform:'darwin',
    spawn(command,args,opts) {
      if (command === 'codex') return {status:1};
      calls.push({command,args,opts});
      return result;
    },
    async transport(url,{headers}) {
      tokens.push(headers['X-Treg-Token']);
      return Response.json({output:{results:[]}},{headers:{'X-Treg-Cost-Micro':'0'}});
    }
  };
  return {calls,tokens,options};
}

test('doctor checks the login item without requesting the password, then a Treg lookup uses it',async()=>{
  const {options,calls,tokens} = fixture();
  const report = await run({action:'doctor'},options);
  assert.equal(report.tregKeyConfigured,true);
  assert.equal(calls.length,1);
  assert.equal(calls[0].args.includes('-w'),false);
  assert.equal(calls[0].opts.stdio[1],'ignore');
  const result = await run(request,options);
  assert.equal(result.status,'no_results');
  assert.deepEqual(tokens,['fixture-key']);
  assert.equal(calls.length,2);
  assert.equal(calls[1].command,'/usr/bin/security');
  const {username,homedir} = userInfo();
  assert.deepEqual(calls[1].args,['find-generic-password','-s','vstack.research.treg','-a',username,
    '-w',join(homedir,'Library','Keychains','login.keychain-db')]);
  assert.doesNotMatch(JSON.stringify([report,result]),/fixture-key/);
});

test('only a validated live Treg lookup on macOS without an override reads the key',async()=>{
  const {options,calls,tokens} = fixture();
  await run({...request,dryRun:true},options);
  await run({action:'doctor',dryRun:true},options);
  await run({...request,endpoint:'custom'},options);
  await run({action:'read',url:'https://x.com/example/status/123456',provider:'oembed'},options);
  assert.equal((await run(request,{...options,platform:'linux'})).status,'treg_not_configured');
  process.env.TREG_TOKEN = 'env-key';
  try {
    await run(request,options);
    await run(request,{...options,tregToken:'explicit-key'});
    process.env.TREG_TOKEN = '';
    assert.equal((await run(request,options)).status,'treg_not_configured');
  } finally { delete process.env.TREG_TOKEN; }
  assert.deepEqual(tokens,[undefined,'env-key','explicit-key']);
  assert.deepEqual(calls,[]);
});

test('a denied or timed out Keychain lookup returns no details and sends nothing',async()=>{
  for (const failure of [{status:44},{status:null,error:new Error('timeout')}]) {
    const {options,tokens} = fixture({...failure,stdout:'PRIVATE',stderr:'PRIVATE'});
    const result = await run(request,options);
    assert.equal(result.status,'treg_not_configured');
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
    assert.deepEqual(tokens,[]);
  }
});
