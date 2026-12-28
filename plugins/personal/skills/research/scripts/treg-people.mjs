// Each professional lookup stands alone. Never turn a role search into an email lookup.
import {check,keywords} from './requests.mjs';
import {fail} from './http.mjs';
import {clean,publicDomain,rows} from './treg-fields.mjs';

const phone = /\d(?:[ ().+-]*\d){6}/;
const matchesDomain = (value,domain)=>value == null || typeof value === 'string' && value.toLowerCase() === domain;

function profileLink(value) {
  const slug = typeof value === 'string' && /^https:\/\/(?:www\.)?linkedin\.com\/in\/([a-z0-9][a-z0-9-]{0,99})\/?$/i.exec(value)?.[1];
  return slug ? 'https://www.linkedin.com/in/'+slug.toLowerCase() : undefined;
}

// A domain alone cannot prove a mailbox is used for work. Reject common consumer services too.
function workDomain(value) {
  const domain = publicDomain(value);
  check(!/(?:^|\.)(?:gmail|googlemail|yahoo|hotmail|live|outlook|icloud|protonmail|proton|aol|me|gmx|fastmail)\.(?:com|net|me|co\.uk)$/i.test(domain));
  return domain;
}

function mailbox(value) {
  if (typeof value !== 'string' || value.length > 254) return;
  const [local,domain,...extra] = value.split('@');
  if (!domain || extra.length || local.length > 64 || !/^[a-z\d_+-]+(?:\.[a-z\d_+-]+)*$/i.test(local)) return;
  return {local,domain:domain.toLowerCase()};
}

// Match the complete requested name. Allow extra middle initials, never a different supplied name.
function matchesName(actual,expected) {
  const normalize = name=>name.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().split(/\s+/);
  const a = normalize(actual), b = normalize(expected);
  if (a.join(' ') === b.join(' ')) return true;
  return b.length === 2 && a.length > 2 && a[0] === b[0] && a.at(-1) === b[1] &&
    a.slice(1,-1).every(part=>/^\p{L}\.?$/u.test(part));
}

function professional(row,name,url) {
  name = clean(name,120);
  const title = clean(row?.title,150), company = clean(row?.company,150);
  if (!name || [name,title,company].some(s=>phone.test(s))) fail('unreadable_response');
  return {name,title,company,url};
}

export function peopleRequest(input) {
  const keys = (...fields)=>check(Object.keys(input).every(k=>['provider','site','action',...fields].includes(k)));
  const {action} = input;
  if (action === 'search') {
    keys('domain','title','limit');
    const company_domain = publicDomain(input.domain), title = keywords(input.title), limit = input.limit ?? 5;
    check(/\p{L}/u.test(title) && !phone.test(title));
    return {endpoint:'treg.people.search',body:{company_domain,title,limit},project(output) {
      return rows(output.people,row=>{
        if (!row?.name) return;
        if (row.title_until || row.title_match === 'past' || !matchesDomain(row.company_domain,company_domain)) return null;
        return professional(row,row.name,profileLink(row.profile_url));
      });
    }};
  }
  if (action === 'profile') {
    keys('url');
    const url = profileLink(input.url);
    check(url);
    keywords(url.split('/').at(-1));
    return {endpoint:'treg.linkedin.user.profile',body:{linkedin_url:url},project(output) {
      if (output.full_name === null) return [];
      if (!output.full_name || (output.linkedin_url != null && profileLink(output.linkedin_url) !== url)) fail('unreadable_response');
      return [professional(output,output.full_name,url)];
    }};
  }
  if (action === 'verify') {
    keys('email');
    const address = mailbox(input.email);
    check(address);
    const email = keywords(address.local)+'@'+workDomain(address.domain);
    return {endpoint:'treg.people.email.verify',body:{email},project({valid,status}) {
      if (status === null) return [];
      if (typeof valid !== 'boolean' || typeof status !== 'string' || !/^[a-z][a-z _-]{0,39}$/i.test(status)) fail('unreadable_response');
      return [{valid,status:clean(status)}];
    }};
  }
  check(action === 'enrich' || action === 'email');
  keys('domain','name');
  const full_name = keywords(input.name);
  check(/^\p{L}[\p{L}\p{M} .’'-]{0,119}$/u.test(full_name));
  const domain = action === 'email' ? workDomain(input.domain) : publicDomain(input.domain);
  if (action === 'enrich') {
    return {endpoint:'treg.people.enrich',body:{full_name,domain},project(output) {
      if (output.full_name === null) return [];
      const person = professional(output,output.full_name,profileLink(output.linkedin_url));
      if (!matchesName(person.name,full_name) || !matchesDomain(output.company_domain,domain)) fail('unreadable_response');
      return [person];
    }};
  }
  return {endpoint:'treg.people.email.find',body:{full_name,domain},project({email,verified}) {
    if (email === null) return [];
    if (mailbox(email)?.domain !== domain) fail('unreadable_response');
    return [{email,verified:typeof verified === 'boolean' ? verified : undefined}];
  }};
}
