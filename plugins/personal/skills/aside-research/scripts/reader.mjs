// This entire function runs inside Aside. Keep it self-contained and read-only.
export async function readSource(req) {
  const compact = (value, cap = 300) => typeof value === 'string' ? value.trim().slice(0, cap) : '';
  const excerpt = (value, cap) => {
    const text = compact(value, cap + 1);
    return { text: text.slice(0, cap), truncated: text.length > cap };
  };
  const results = items => items.length ? { status: 'ok', items } : { status: 'no_results' };
  function failure(error) {
    // Raw exceptions may contain signed URLs or account details.
    const message = String(error?.message || '');
    if (/\b429\b|rate limit|too many requests/i.test(message)) return 'rate_limited';
    if (/\b(?:403|999)\b|captcha|checkpoint|access denied|blocked/i.test(message)) return 'blocked';
    if (/\b401\b|sign in|log in|not logged in/i.test(message)) return 'login_required';
    if (/timed? ?out/i.test(message)) return 'timeout';
    return 'unavailable';
  }
  const linkPath = (value, origin, pattern) => {
    try {
      const url = new URL(value, origin);
      if (url.origin === origin && !url.username && !url.password && pattern.test(url.pathname)) {
        return url.origin + url.pathname;
      }
    } catch {}
    return null;
  };

  async function video() {
    if (req.action === 'search') {
      const rows = await youtube.search(req.query, { limit: req.limit });
      return results(rows.filter(row => /^[\w-]{11}$/.test(row.videoId)).slice(0, req.limit).map(row => ({
        url: 'https://www.youtube.com/watch?v=' + row.videoId,
        title: compact(row.title), author: compact(row.channelName),
      })));
    }
    if (req.action === 'transcript') {
      const text = await youtube.getTranscript(req.id, { lang: req.lang, includeTimestamp: true });
      if (!text || req.offset >= text.length) return { status: 'no_transcript_at_offset' };
      const end = req.offset + 5500;
      return { status: 'ok', url: req.url, text: text.slice(req.offset, end), nextOffset: text.length > end ? end : null };
    }
    const row = await youtube.getMetadata(req.id);
    if (row.videoId !== req.id) return { status: 'unexpected_destination' };
    const item = { url: req.url, title: compact(row.title), author: compact(row.channelName),
      date: compact(row.publishDate), ...excerpt(row.description, 3000) };
    if (req.context) {
      try {
        const response = await youtube.getComments(req.id, { limit: req.context });
        if (response.videoId !== req.id) return { status: 'unexpected_destination' };
        item.comments = response.comments.slice(0, req.context).map(comment => {
          const lc = /[?&]lc=([\w-]+)/.exec(comment.url || '')?.[1];
          return { url: lc ? req.url + '&lc=' + lc : req.url, author: compact(comment.authorName),
            date: compact(comment.publishedAtText), ...excerpt(comment.text, 900) };
        });
      } catch (error) {
        return { status: 'partial', items: [item], commentsStatus: failure(error) };
      }
    }
    return results([item]);
  }

  async function professional() {
    const origin = 'https://www.linkedin.com';
    if (req.action === 'search') {
      const rows = await linkedin.searchCompanies(req.query, { limit: req.limit });
      return results(rows.results.slice(0, req.limit).map(row => ({
        title: compact(row.title), headline: compact(row.headline),
        url: linkPath(row.navigationUrl, origin, /^\/company\/[\w%-]+\/?$/),
      })));
    }
    if (req.action === 'posts') {
      const rows = await linkedin.getUserPosts(req.person, { count: req.limit });
      return results(rows.slice(0, req.limit).map(row => ({
        author: compact(row.authorName), date: compact(row.publishedAt),
        url: linkPath(row.postUrl, origin, /^\/(?:posts\/[\w%-]+|feed\/update\/urn:li:(?:activity|share|ugcPost):\d+)\/?$/),
        ...excerpt(row.text, 1800),
      })));
    }
    const job = await linkedin.getJob(req.id);
    if (!job?.title) return { status: 'unavailable' };
    return results([{ url: req.url, title: compact(job.title), location: compact(job.formattedLocation),
      ...excerpt(job.description?.text ?? job.description, 4500) }]);
  }

  // Check that a search stayed a search and a permalink stayed on the requested item.
  function destination(tab) {
    const here = new URL(tab.url());
    const target = new URL(req.url);
    if (here.origin !== target.origin || here.username || here.password) return 'unexpected_destination';
    if (/^\/(?:i\/flow\/login|login|account\/login|register)(?:\/|$)/.test(here.pathname)) return 'login_required';
    if (/^\/(?:account\/access|challenge|captcha|checkpoint)(?:\/|$)/.test(here.pathname)) return 'blocked';
    if (req.action === 'search') {
      if (here.pathname.replace(/\/$/, '') !== '/search') return 'unexpected_destination';
      for (const [key, value] of target.searchParams) {
        if (here.searchParams.get(key) !== value) return 'unexpected_destination';
      }
    } else if (req.site === 'reddit') {
      const root = target.pathname.split('/comments/')[0] + '/comments/' + req.id + '/';
      if (!here.pathname.toLowerCase().startsWith(root.toLowerCase())) return 'unexpected_destination';
    } else if (!here.pathname.endsWith('/status/' + req.id)) return 'unexpected_destination';
    return null;
  }

  async function barrier(tab) {
    // Inspect site UI, never infer a block from text inside an untrusted post.
    const visible = async selector => tab.locator(selector).first().isVisible();
    if (await visible('iframe[src*="captcha"], #challenge-running, [data-testid="challenge"]')) return 'blocked';
    if (await visible('input[autocomplete="username"], input[type="password"]')) return 'login_required';
    const notices = await tab.locator('[role="alert"], [role="dialog"] h1, main > h1, [data-testid="error-detail"]').allInnerTexts();
    const notice = notices.join(' ');
    if (/rate limit|too many requests/i.test(notice)) return 'rate_limited';
    if (/blocked|access denied|verify you are human|forbidden/i.test(notice)) return 'blocked';
    if (/sign in to continue|log in to continue/i.test(notice)) return 'login_required';
    return null;
  }

  async function microblog(tab) {
    const search = req.action === 'search';
    // Read only visible post text and timestamp links. A repost can have a different author.
    const selector = search || req.context ? 'main article' : 'main article:has(a[href$="/status/' + req.id + '"])';
    const rows = await tab.locator(selector).evaluateAll((nodes, limit) => (
      nodes.slice(0, limit).map(node => {
        const anchors = [...node.querySelectorAll('a[href*="/status/"]')];
        const stamp = anchors.find(a => /\/status\/\d+\/?$/.test(a.pathname) && a.innerText.trim() && a.getClientRects().length);
        const body = node.querySelector('[data-testid="tweetText"], div[lang]');
        return {
          href: stamp?.getAttribute('href'),
          date: stamp?.querySelector('time')?.getAttribute('datetime') || stamp?.innerText,
          text: body?.getClientRects().length ? body.innerText : '',
          partial: !!node.querySelector('[data-testid="tweet-text-show-more-link"]'),
        };
      })
    ), search ? req.limit + 3 : 20);
    const posts = [];
    for (const row of rows) {
      const url = linkPath(row.href, 'https://x.com', /^\/\w{1,15}\/status\/\d+\/?$/)?.replace(/\/$/, '');
      if (!url || posts.some(post => post.url === url)) continue;
      const isTarget = !search && url.endsWith('/status/' + req.id);
      const post = { url, author: '@' + url.split('/')[3], date: compact(row.date, 100),
        ...excerpt(row.text, isTarget ? 4500 : 1000) };
      post.truncated ||= row.partial;
      posts.push(post);
    }
    if (search) return posts.length ? results(posts.slice(0, req.limit)) : { status: 'unavailable' };
    const target = posts.find(post => post.url.endsWith('/status/' + req.id));
    if (!target) return { status: 'unavailable' };
    if (req.context) target.nearby = posts.filter(post => post !== target).slice(0, req.context);
    return results([target]);
  }

  async function forum(tab) {
    const origin = 'https://www.reddit.com';
    const discussion = /^\/r\/\w+\/comments\/[a-z0-9]+(?:\/[\w%-]+)?\/?$/i;
    if (req.action === 'search') {
      const rows = await tab.locator('main h2 a[href*="/comments/"], main a[data-testid="post-title"]').evaluateAll(
        (anchors, limit) => anchors.slice(0, limit).map(a => ({ href: a.getAttribute('href'), title: a.innerText })), req.limit);
      const posts = [];
      for (const row of rows) {
        const url = linkPath(row.href, origin, discussion);
        if (url && row.title && !posts.some(post => post.url === url)) posts.push({ url, title: compact(row.title, 500) });
      }
      return posts.length ? results(posts) : { status: 'unavailable' };
    }
    async function comments() {
      const selector = req.comment ? 'main shreddit-comment[thingid="t1_' + req.comment + '"]' : 'main shreddit-comment';
      const rows = await tab.locator(selector).evaluateAll((nodes, limit) => (
        nodes.slice(0, limit).map(node => {
          const body = node.querySelector('[slot="comment"]');
          const own = body?.closest('shreddit-comment') === node && body.getClientRects().length;
          return { href: node.getAttribute('permalink'), author: node.getAttribute('author'),
            date: node.getAttribute('created'), text: own ? body.innerText : '' };
        })
      ), req.comment ? 1 : req.context);
      return rows.filter(row => row.text).map(row => ({
        url: linkPath(row.href, origin, /^\/r\/\w+\/comments\/[a-z0-9]+\/(?:[\w%-]+\/)?[a-z0-9]+\/?$/i),
        author: compact(row.author), date: compact(row.date, 100), ...excerpt(row.text, req.comment ? 4500 : 900),
      }));
    }
    if (req.comment) {
      const matches = await comments();
      return matches.length ? results(matches) : { status: 'unavailable' };
    }
    const post = tab.locator('main shreddit-post').first();
    if (!await post.count() || await post.getAttribute('id') !== 't3_' + req.id) return { status: 'unavailable' };
    const read = async selector => {
      const node = post.locator(selector).first();
      return await node.isVisible() ? node.innerText({ timeout: 2000 }) : '';
    };
    const time = post.locator('time').first();
    const item = {
      title: compact(await read('h1'), 500), author: compact(await post.getAttribute('author')),
      url: linkPath(tab.url(), origin, discussion) || req.url,
      date: await time.count() ? compact(await time.getAttribute('datetime')) : '',
      ...excerpt(await read('[slot="text-body"]'), 4500),
    };
    if (req.context) item.comments = await comments();
    return results([item]);
  }

  async function browse() {
    const tab = await openTab(req.url, { waitUntil: 'domcontentloaded' });
    try {
      const initial = destination(tab);
      if (initial) return { status: initial };
      let ready;
      if (req.site === 'x') {
        ready = req.id ? 'main article a[href$="/status/' + req.id + '"]' : 'main article a[href*="/status/"]';
      } else if (req.action === 'search') {
        ready = 'main h2 a[href*="/comments/"], main a[data-testid="post-title"]';
      } else if (req.comment) {
        ready = 'main shreddit-comment[thingid="t1_' + req.comment + '"] [slot="comment"]';
      } else {
        ready = req.context ? 'main shreddit-comment [slot="comment"]' : 'main shreddit-post h1';
      }
      let timedOut = false;
      try {
        await tab.waitForSelector(ready + ', [data-testid="emptyState"], input[type="password"], iframe[src*="captcha"]',
          { timeout: 10000 });
      } catch (error) {
        if (failure(error) !== 'timeout') throw error;
        timedOut = true;
      }
      const stop = destination(tab) || await barrier(tab);
      if (stop) return { status: stop };
      if (req.action === 'search' && await tab.locator('[data-testid="emptyState"]').first().isVisible()) {
        return { status: 'no_results' };
      }
      const optionalComments = req.site === 'reddit' && req.context;
      if (timedOut && !optionalComments) return { status: 'timeout' };
      const data = req.site === 'x' ? await microblog(tab) : await forum(tab);
      const changed = destination(tab);
      if (changed) return { status: changed };
      if (timedOut && data.status === 'ok' && !data.items[0].comments.length) {
        return { status: 'partial', items: data.items, commentsStatus: 'timeout' };
      }
      return data;
    } finally {
      try {
        await closeTab(tab);
      } catch {
        throw new Error('cleanup_failed');
      }
    }
  }

  try {
    if (req.site === 'youtube') return await video();
    if (req.site === 'linkedin') return await professional();
    return await browse();
  } catch (error) {
    return { status: error?.message === 'cleanup_failed' ? 'cleanup_failed' : failure(error) };
  }
}
