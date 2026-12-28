#!/usr/bin/env node
// One public lookup, an offline plan, or an explicitly selected last-resort reader.
import {existsSync,readFileSync,realpathSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {runAside,prepare as prepareAside} from './aside.mjs';
import {prepare,check,domains} from './requests.mjs';
import {codexSearch,codexStatus} from './codex-search.mjs';
import {connection,Failure} from './http.mjs';
import {pages} from './pages.mjs';
import {comments,leads,mergeSamples} from './evidence.mjs';
import {hackerNews} from './hacker-news.mjs';
import {shark,wondel} from './video.mjs';
import {mastodon,bluesky,stackExchange} from './public-apis.mjs';
import {fxtwitter} from './fxtwitter.mjs';
import {treg} from './treg.mjs';
import {tregKeyConfigured} from './treg-key.mjs';
import {runMonid} from './monid.mjs';

const adapters = {bluesky,mastodon,stackexchange:stackExchange,commentshark:shark,wondel,fxtwitter};
const gaps = new Set(['no_results','not_indexed','no_comments_found','codex_missing','codex_not_configured','codex_auth_unsupported']);

async function monid(req, options) {
  const method = req.action === 'read' ? (req.site === 'reddit' ? 'post' : 'video') : req.action;
  const data = await runMonid(['monid',req.site,method,req.query ?? req.id],options);
  if (data.status !== 'ok') return {status:data.status};
  if (data.transcript) return {status:'ok',kind:'transcript_excerpt',url:req.url,text:data.transcript,truncated:data.truncated};
  if (data.comments) return comments(req,data.comments.map(c=>({text:c.text,date:c.published})),{selection:'first_page_up_to_eight'});
  return leads(req,data.leads);
}

async function lookup(provider,req,options) {
  if (provider === 'codex') return codexSearch(req,options.spawn);
  if (provider === 'monid') return monid(req,options);
  const signal = AbortSignal.timeout(25000);
  const io = connection(options.transport ?? globalThis.fetch,signal);
  try {
    if (Object.hasOwn(adapters,provider)) return await adapters[provider](req,io);
    if (['hn','algolia','sidetrip'].includes(provider)) return await hackerNews(req,provider,io);
    return await pages(req,provider,io);
  } catch (error) {
    if (signal.aborted) return {status:'timeout'};
    if (error instanceof Failure) return {status:error.status,retryAfterSeconds:error.retryAfterSeconds};
    return {status:'unavailable'};
  }
}

export async function run(data, options = {}) {
  try {
    check(data && typeof data === 'object' && !Array.isArray(data));
    const {dryRun = false,...input} = data;
    check(typeof dryRun === 'boolean');
    if (input.provider === 'treg') return await treg(input,dryRun,options);
    if (input.provider === 'aside') {
      check(['public_gap','user_requested'].includes(input.reason));
      const {provider,reason,...lookup} = input;
      const req = prepareAside(lookup);
      if (dryRun) return {status:'plan',site:req.site,action:req.action,providers:[provider],browser:true,reason};
      return {provider,site:req.site,action:req.action,...runAside(input,options.spawn)};
    }
    const req = prepare(input);
    if (req.action === 'doctor') {
      if (dryRun) return {status:'plan',action:'doctor',providers:[],browser:false};
      return {status:'ok',sites:Object.keys(domains),codexCli:codexStatus(options.spawn),
        tregKeyConfigured:tregKeyConfigured(options),
        monidKeyConfigured:!!(options.key ?? process.env.MONID_API_KEY),
        browser:'explicit_only',network:'not_probed'};
    }
    const {site,action,providers} = req;
    if (dryRun) return {status:'plan',site,action,providers,browser:false};
    if (!providers.length) return {status:'opt_in_required',site,action,available:['monid']};
    const attempts = [], samples = [];
    for (const provider of providers) {
      const result = await lookup(provider,req,options);
      const {status,commentsStatus,retryAfterSeconds} = result;
      attempts.push({provider,status,commentsStatus,retryAfterSeconds});
      if (req.compare && result.commentsStatus === 'unstructured_or_missing' && provider !== providers.at(-1)) continue;
      if (req.compare && result.kind === 'comment_sample' && result.status === 'ok') {
        samples.push({provider,...result});
        if (provider !== providers.at(-1)) continue;
      }
      if (gaps.has(result.status) && provider !== providers.at(-1)) continue;
      if (samples.length) return mergeSamples(req,samples,attempts);
      return {site,action,provider,...result,attempts};
    }
  } catch {
    return {status:'invalid_request'};
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  let out;
  try {
    check(process.argv.length === 2);
    const raw = readFileSync(0,'utf8');
    check(raw.length <= 5500);
    out = await run(JSON.parse(raw));
  } catch { out = {status:'invalid_request'}; }
  console.log(JSON.stringify(out));
  if (!['ok','plan','partial'].includes(out.status)) process.exitCode = 1;
}
