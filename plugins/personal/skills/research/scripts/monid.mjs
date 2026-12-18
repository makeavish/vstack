// The only Monid network operations are a price/schema check and one explicit free run.
// No SDK, credentials from social sites, payment handling, discovery, retries or polling.
const routes = new Map([
  ["/free/reddit/search", "query"],
  ["/free/reddit/post", "post"],
  ["/free/reddit/comments", "post"],
  ["/free/tiktok/search", "query"],
  ["/free/tiktok/video", "video"],
  ["/free/tiktok/comments", "video"],
  ["/free/tiktok/transcript", "video"],
  ["/free/youtube/search", "query"],
  ["/free/youtube/video", "video"],
  ["/free/youtube/transcript", "video"],
  ["/free/youtube/comments", "video"],
]);

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const slug = value => typeof value === "string" && /^[a-z]+(?:-[a-z]+)?$/.test(value);
const forbidden = /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]|https?:|www\.|(?:^|\s)site:|[^\s@]+@[^\s@]+\.[^\s@]+|(?:api[_-]?key|token|password|cookie|authorization)\s*[:=]|bearer\s+\S+|(?:monid_|sk-|ghp_|github_pat_|xox[bpa]-)[A-Za-z0-9_-]{8,}/iu;

function parse(args) {
  if (![3,4].includes(args.length) || args[0] !== "monid") return;
  const site = args[1], action = args.length === 4 ? args[2] : "search", raw = args.at(-1);
  if (!slug(site) || !slug(action) || typeof raw !== "string" || raw.length > 180 || forbidden.test(raw)) return;
  const endpoint = "/free/" + site + "/" + action;
  const kind = routes.get(endpoint);
  if (!kind || !raw.trim()) return;
  const value = raw.trim();
  const patterns = {
    post: /^[a-z0-9]{3,16}$/,
    video: site === "youtube" ? /^[\w-]{11}$/ : /^\d{15,22}$/
  };
  if (kind !== "query" && !patterns[kind].test(value)) return;
  return {site, action, endpoint, kind, value};
}

// Accept a single known field from the authenticated inspection. Never follow suggested
// alternatives, supply other required fields, or forward arbitrary provider parameters.
function inputFor(req, input) {
  if (!isObject(input) || (input.bodyType != null && input.bodyType !== "json")) return;
  const {kind, value} = req;
  const names = {
    query: ["query", "keyword", "keywords", "q", "searchQuery"],
    post: ["postId", "id", "postIdOrUrl", "idOrUrl"],
    video: ["videoId", "id", "videoIdOrUrl", "idOrUrl"]
  }[kind];
  for (const part of ["pathParams","queryParams","body"]) {
    const schema=input[part];
    if (schema == null) continue;
    if (!isObject(schema) || ["oneOf","allOf","anyOf","if","$ref"].some(k => Object.hasOwn(schema,k)) ||
        (schema.required !== undefined && !Array.isArray(schema.required))) return;
  }
  if (input.pathParams?.required?.length) return;
  for (const location of ["body", "queryParams"]) {
    const schema = input[location];
    if (!isObject(schema?.properties) || (schema.type && schema.type !== "object")) continue;
    const required = schema.required ?? [];
    const other = input[location === "body" ? "queryParams" : "body"];
    if (other?.required?.length || !Array.isArray(required)) continue;
    const field = names.find(name => Object.hasOwn(schema.properties, name) && required.every(r => r === name));
    if (!field) continue;
    const property = schema.properties[field];
    if (!isObject(property) || property.type !== "string" || (property.format && property.format !== "string") ||
        (property.enum && (!Array.isArray(property.enum) || !property.enum.includes(value))) ||
        (property.const !== undefined && property.const !== value) ||
        property.minLength > value.length || property.maxLength < value.length) continue;
    return {[location]: {[field]: value}};
  }
}

function freePrice(price) {
  // Even a zero base rate is insufficient for metered, tiered or per-result tools.
  return price?.type === "PER_CALL" && price.amount?.currency === "USD" && price.amount.value === 0
    && Object.keys(price).every(k => ["type","amount","notes"].includes(k))
    && Object.keys(price.amount).every(k => ["currency","value"].includes(k));
}

function stopReason(http, data) {
  const status = data?.providerResponse?.httpStatus;
  const parts = [data, data?.error, data?.providerResponse?.error, data?.output, data?.output?.error, data?.output?.data];
  const codes = [http,status,...parts.flatMap(p=>[p?.code,p?.statusCode])].map(String);
  const reason = parts.flatMap(p=>[p?.errorCode,p?.reason,p?.code]).filter(s => typeof s === "string").join(" ");
  if (codes.includes("429") || /RATE_LIMIT|QUOTA|FREE_LOOKUPS_USED|TOO_MANY_REQUESTS/i.test(reason)) return "limit";
  if (codes.includes("402") || /PAYMENT|MAX_COST|BUDGET|BALANCE|WALLET|X402|MPP_|INSUFFICIENT_FUNDS/i.test(reason)) return "cost_blocked";
  if (codes.some(code => ["401","403"].includes(code)) || /FORBIDDEN|SCOPE|UNAUTHENTICATED|ACCOUNT_RESTRICTED/i.test(reason)) return "restricted";
  if (data?.status === "BLOCKED") return "blocked";
  if (http === 202) return "pending";
  if (http === 404 || status === 404) return "not_found";
  if (http !== 200 || !isObject(data) || data.success === false || data.errorCode || data.error || data.providerResponse?.error ||
      (data.code != null && data.code !== 200) || (status != null && status !== 200)) return "unavailable";
}

async function post(path, payload, key, transport, signal) {
  const response = await transport("https://api.monid.ai/v1/" + path, {
    method:"POST", redirect:"error", credentials:"omit", cache:"no-store", referrerPolicy:"no-referrer", signal,
    headers:{"Content-Type":"application/json", Accept:"application/json", Authorization:"Bearer " + key},
    body:JSON.stringify(payload)
  });
  if (response.redirected || !response.body) return {stop:stopReason(response.status, null)};
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let text = "", bytes = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > (path === "inspect" ? 128000 : 1500000)) {
      await reader.cancel();
      return {stop:"oversized"};
    }
    text += decoder.decode(value, {stream:true});
  }
  let data;
  try {data = JSON.parse(text + decoder.decode())} catch {return {stop:stopReason(response.status,null)}}
  const stop = stopReason(response.status, data);
  if (stop) return {stop};
  if (data.provider !== payload.provider || data.endpoint !== payload.endpoint || data.deprecation ||
      data.fallbackReason || data.fallbackEstimate || data.byok || data.credentialSource === "workspace" ||
      !freePrice(data.price)) return {stop:"cost_blocked"};
  return {data};
}

function clean(value, limit) {
  if (typeof value !== "string") return "";
  return value.slice(0, limit + 1).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, " ")
    .replace(/https?:\/\/\S+/gi, "[link]").replace(/\s+/gu, " ").trim().slice(0,limit);
}

function isoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d(?:T|$)/.test(value)) return null;
  const date = value.slice(0,10);
  return Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date) ? date : null;
}

function linkFor(site, raw) {
  if (typeof raw !== "string" || raw.length > 1500 || !/^https:\/\//i.test(raw) || /[\\\s<>]/.test(raw)) return;
  let url;
  try {url = new URL(raw)} catch {return}
  if (url.username || url.password || url.port) return;
  const host = url.hostname.replace(/^(www|m)\./,""), p = url.pathname;
  if (site === "reddit" && host === "reddit.com") {
    const m = p.match(/^\/r\/[\w]{2,24}\/comments\/([a-z0-9]{3,16})(?:\/[\w-]+)?\/?$/i);
    if (m) return {id:m[1], url:"https://www.reddit.com" + p};
  }
  if (site === "tiktok" && host === "tiktok.com") {
    const m = p.match(/^\/@[\w.]{1,24}\/video\/(\d{15,22})\/?$/);
    if (m) return {id:m[1], url:"https://www.tiktok.com" + p};
  }
  if (site === "youtube") {
    let id;
    if (host === "youtube.com") id = p === "/watch" ? url.searchParams.get("v") : p.match(/^\/(?:live|shorts)\/([\w-]{11})\/?$/)?.[1];
    if (host === "youtu.be") id = p.match(/^\/([\w-]{11})\/?$/)?.[1];
    if (id && /^[\w-]{11}$/.test(id)) return {id, url:"https://www.youtube.com/watch?v=" + id};
  }
}

function summarize(req, output) {
  const {site,action,kind,value} = req;
  const data = output?.data ?? output;
  if (!data || output?.error || output?.errorCode || output?.success === false || data.error ||
      data.errorCode || data.success === false || data.private === true) return {status:"unavailable"};
  if (action === "transcript") {
    const transcript = data.transcript ?? data;
    const text = typeof transcript === "string" ? transcript : transcript.text;
    if (!text || typeof text !== "string" || (data.videoId && data.videoId !== value)) return {status:"unavailable"};
    return {status:"ok",videoId:value,transcript:clean(text,8000),truncated:text.length>8000};
  }
  if (action === "comments") {
    if ((data.videoId != null && data.videoId !== value) || (data.postId != null && data.postId !== value)) return {status:"unavailable"};
    const rows = Array.isArray(data) ? data : data.comments ?? data.items ?? data.results;
    if (!Array.isArray(rows)) return {status:"unavailable"};
    const comments = rows.slice(0,50).filter(r => !r?.private && typeof r?.text === "string" && r.text.trim()).slice(0,8)
      .map(r => ({text:clean(r.text,500),published:isoDate(r.postedAt)}));
    return {status:comments.length?"ok":"no_leads",targetId:value,comments};
  }
  const detail = ["post","video"].includes(kind);
  const rows = detail ? [data[action] ?? data] : Array.isArray(data) ? data : data.posts ?? data.videos ?? data.items ?? data.results;
  if (!Array.isArray(rows)) return {status:"unavailable"};
  const seen = new Set(), leads = [];
  for (const row of rows.slice(0,50)) {
    const ref = linkFor(site,row?.url);
    if (!ref || row.private === true || seen.has(ref.id) || (detail && ref.id !== value)) continue;
    seen.add(ref.id);
    const title = clean(row.title,280) || (site === "tiktok" ? "TikTok video" : site === "reddit" ? "Reddit post" : "YouTube video");
    const lead = {site,...ref,title,published:isoDate(row.postedAt),excerpt:clean(row.text,500)};
    for (const metric of ["views","likes","comments"]) {
      if (Number.isSafeInteger(row[metric])) lead[metric] = row[metric];
    }
    leads.push(lead);
    if (leads.length === 8) break;
  }
  return {status:leads.length?"ok":rows.length?"unavailable":"no_leads",leads};
}

export async function runMonid(args, {key, transport = globalThis.fetch} = {}) {
  const req = parse(args);
  if (!req) return {status:"invalid_request"};
  const {site,action,endpoint} = req;
  const context = {provider:"monid",site,action};
  const stop = status => ({...context,status});
  if (key === undefined) key = process.env.MONID_API_KEY;
  if (!key) return {...stop("key_required"),message:"Set MONID_API_KEY locally to opt in. No request sent."};
  if (typeof key !== "string" || !/^monid_[A-Za-z0-9._~-]{8,500}$/.test(key) || req.value.includes(key)) return stop("invalid_request");
  const scope = {provider:"sft",endpoint};
  const signal = AbortSignal.timeout(22000);
  try {
    const check = await post("inspect",scope,key,transport,signal);
    if (check.stop) return stop(check.stop);
    if (check.data.method !== "POST" || check.data.status != null) return stop("unavailable");
    const input = inputFor(req,check.data.input);
    if (!input) return stop("schema_mismatch");
    signal.throwIfAborted();
    const run = await post("run",{...scope,input,maxCost:0},key,transport,signal);
    if (run.stop) return stop(run.stop);
    const {status,providerResponse,billing,output} = run.data;
    if (status !== "COMPLETED" || providerResponse?.httpStatus !== 200 || output?.billingBasis === "ESTIMATED") return stop("unavailable");
    if (billing != null && (billing.reportedCost?.currency !== "USD" || billing.reportedCost?.value !== 0)) return stop("cost_blocked");
    const result = summarize(req,output);
    if (JSON.stringify(result).includes(key)) return stop("unavailable");
    return {...context,sourceType:"Unverified public data via Monid sft",...result};
  } catch {
    return stop(signal.aborted ? "timeout" : "unavailable");
  }
}
