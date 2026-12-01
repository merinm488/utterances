import assert from 'node:assert/strict';
import { request as httpRequest, createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const origin = 'http://utterances.holm.localhost:4698';
const host = new URL(origin).host;
const config = JSON.parse(await readFile(join(root, 'holm/holm.json'), 'utf8'));
const staticHeaders = config.web.headers[0].set;
const output = join(root, 'holm/test-results/local-deployment');
await mkdir(output, { recursive: true });
const report = { origin, checkedAt: new Date().toISOString(), phase: 'Unconfigured local app; no GitHub credentials',
  assets: 'Real HTTP from the local Holm node, not intercepted', github: 'Browser fixture responses only; writes denied', checks: [] };

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest('http://127.0.0.1:4698' + path, {
      method: options.method || 'GET', headers: { Host: host, ...(options.headers || {}) },
      signal: AbortSignal.timeout(15000),
    }, response => {
      const chunks = [];
      let length = 0;
      response.on('data', chunk => {
        length += chunk.length;
        if (length > 2 * 1024 * 1024) response.destroy(new Error('Unexpectedly large test response'));
        else chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers,
        body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end(options.body);
  });
}
async function check(name, run) {
  try {
    const detail = await run();
    report.checks.push({ name, passed: true, detail });
    console.log('PASS', name);
    return true;
  } catch (error) {
    report.checks.push({ name, passed: false, error: error.message });
    console.error('FAIL', name, error.message);
    return false;
  }
}

let browser, blog;
try {
  const verified = await check('Actual app handler executes on the intended local route', async () => {
    const response = await request('/api/health');
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.body), { ok: true, adapter: 'utterances-oauth-holm' });
    assert.equal(response.headers['x-frame-options'], 'DENY');
    assert.equal(response.headers['access-control-allow-origin'], undefined);
    assert.match(response.headers['cache-control'], /no-store/);
  });
  if (!verified) throw new Error('Refusing further tests: the target is not the expected adapter');

  await check('Served homepage equals build output, with no injected UI', async () => {
    const response = await request('/');
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /^text\/html/);
    assert.deepEqual(response.body, await readFile(join(root, 'holm/web/index.html')));
    for (const [name, value] of Object.entries(staticHeaders)) assert.equal(response.headers[name.toLowerCase()], value);
    assert.equal(response.headers['x-frame-options'], undefined);
  });
  await check('Client script is intact and can load anonymously across origins', async () => {
    const response = await request('/client.js', { headers: { Origin: 'http://localhost:4000' } });
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /javascript/);
    assert.equal(response.headers['access-control-allow-origin'], '*');
    assert.deepEqual(response.body, await readFile(join(root, 'holm/web/client.js')));
  });
  await check('Every theme stylesheet is served without changes', async () => {
    const themes = await readdir(join(root, 'holm/web/stylesheets/themes'));
    assert.equal(themes.length, 8);
    for (const theme of themes) for (const name of ['index.css', 'utterances.css']) {
      const path = `/stylesheets/themes/${theme}/${name}`;
      const response = await request(path);
      assert.equal(response.status, 200, path);
      assert.match(response.headers['content-type'], /^text\/css/);
      assert.deepEqual(response.body, await readFile(join(root, 'holm/web', path.slice(1))), path);
    }
    return { themes: themes.length, files: themes.length * 2 };
  });
  await check('Iframe canonical redirect preserves its query parameters', async () => {
    const query = '?repo=fixture-owner%2Ffixture-comments&issue-term=pathname&origin=http%3A%2F%2Flocalhost%3A4000';
    const response = await request('/utterances.html' + query);
    assert.equal(response.status, 308);
    const location = new URL(response.headers.location, origin);
    assert.equal(location.pathname, '/utterances');
    assert.equal(location.search, query);
    const frame = await request(location.pathname + location.search);
    assert.equal(frame.status, 200);
    assert.equal(frame.headers['x-frame-options'], undefined);
    assert.equal(frame.headers['content-security-policy'], staticHeaders['Content-Security-Policy']);
    assert.deepEqual(frame.body, await readFile(join(root, 'holm/web/utterances.html')));
  });
  await check('Private code, config, tests and missing pages are not public', async () => {
    for (const path of ['/api/main.js', '/holm.json', '/src/deployment.ts', '/tests/ui-parity.mjs', '/missing-local-test-page']) {
      assert.equal((await request(path)).status, 404, path);
    }
    assert.equal((await request('/api%2Fmain.js')).status, 400);
  });
  await check('Homepage configuration is safe while no demo is configured', async () => {
    const response = await request('/api/widget-config');
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.body), { repository: null });
  });
  await check('Unconfigured auth and install routes fail closed without redirecting', async () => {
    for (const path of ['/authorize?redirect_uri=http://localhost:4000/article', '/install']) {
      const response = await request(path);
      assert.equal(response.status, 503);
      assert.equal(JSON.parse(response.body).error, 'CONFIGURATION_REQUIRED');
      assert.equal(response.headers.location, undefined);
      assert.equal(response.headers['access-control-allow-origin'], undefined);
    }
  });
  await check('Method guards and inert webhook execute on Holm', async () => {
    assert.equal((await request('/token')).status, 405);
    const response = await request('/webhook', { method: 'POST', body: '{}' });
    assert.equal(response.status, 204);
    assert.equal(response.body.length, 0);
  });

  // A separate, disposable loopback blog tests a real cross-origin embed. It
  // serves only this harness; all app HTML, JS, CSS and API health come from Holm.
  const themes = (await readdir(join(root, 'holm/web/stylesheets/themes'))).sort();
  blog = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname !== '/article') { res.writeHead(404).end(); return; }
    const theme = themes.includes(url.searchParams.get('theme')) ? url.searchParams.get('theme') : 'github-light';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><html><head><title>Local embed test</title></head><body><script src="${origin}/client.js" repo="fixture-owner/fixture-comments" issue-term="pathname" theme="${theme}" crossorigin="anonymous" async></script></body></html>`);
  });
  await new Promise(resolve => blog.listen(0, '127.0.0.1', resolve));
  const blogOrigin = `http://127.0.0.1:${blog.address().port}`;
  report.blogOrigin = blogOrigin;
  const require = createRequire(import.meta.url);
  const puppeteer = (await import(require.resolve(process.env.PUPPETEER_MODULE || 'puppeteer-core'))).default;
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--host-resolver-rules=MAP utterances.holm.localhost 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'] });
  report.browser = await browser.version();

  async function openPage(width = 1000) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
    const errors = [], liveResponses = [], apiFixtures = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && /Content Security Policy|Refused to/.test(message.text())) errors.push(message.text());
    });
    page.on('response', response => {
      if (new URL(response.url()).origin === origin) liveResponses.push({ path: new URL(response.url()).pathname, status: response.status() });
    });
    await page.setRequestInterception(true);
    page.on('request', req => {
      (async () => {
        const url = new URL(req.url());
        if (url.protocol === 'data:' || url.protocol === 'blob:') return req.continue();
        if (url.origin === origin || url.origin === blogOrigin) {
          assert(['GET', 'HEAD', 'OPTIONS'].includes(req.method()), 'Live browser writes are forbidden in this test');
          return req.continue(); // Crucially: no fake local HTML, assets or response headers.
        }
        const headers = { 'Access-Control-Allow-Origin': req.headers().origin || '*',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
        if (url.hostname === 'api.github.com') {
          if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers });
          assert.equal(req.method(), 'GET', 'GitHub mutations are forbidden');
          apiFixtures.push(url.pathname);
          const issue = { number: 1, title: 'article', comments: 1, locked: false, html_url: 'https://github.com/fixture-owner/fixture-comments/issues/1' };
          let data;
          if (url.pathname === '/search/issues') data = { total_count: 1, items: [issue] };
          else if (url.pathname.endsWith('/issues/1/comments')) data = [{
            id: 1, html_url: issue.html_url + '#issuecomment-1',
            user: { login: 'fixture-reader', html_url: 'https://github.com/fixture-reader', avatar_url: 'https://avatars.githubusercontent.com/u/1' },
            created_at: '2026-12-01T08:00:00Z', body_html: '<p>A fixture comment displayed by the <strong>locally hosted widget</strong>.</p>',
            author_association: 'NONE',
            reactions: { url: 'https://api.github.com/repos/fixture-owner/fixture-comments/issues/comments/1/reactions', '+1': 1, '-1': 0, laugh: 0, hooray: 0, confused: 0, heart: 0, rocket: 0, eyes: 0 },
          }];
          else throw new Error('Unexpected GitHub request: ' + url.pathname);
          return req.respond({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(data) });
        }
        if (url.hostname.startsWith('avatars') && url.hostname.endsWith('.githubusercontent.com')) {
          return req.respond({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><rect width="44" height="44" fill="#4263eb"/></svg>' });
        }
        throw new Error('External network request blocked: ' + url.href);
      })().catch(async error => { errors.push(error.message); try { await req.abort(); } catch {} });
    });
    return { context, page, errors, liveResponses, apiFixtures };
  }

  await check('Real homepage loads original controls without CSP errors or a demo', async () => {
    const current = await openPage();
    try {
      const response = await current.page.goto(origin + '/', { waitUntil: 'networkidle0' });
      assert.equal(response.status(), 200);
      await current.page.waitForSelector('#repo');
      assert.equal(await current.page.$('iframe'), null);
      assert((await current.page.$eval('#script', node => node.textContent)).includes(origin + '/client.js'));
      await current.page.select('#theme', 'github-dark');
      await current.page.waitForFunction(() => document.querySelector('#theme-stylesheet').href.includes('github-dark'));
      await current.page.screenshot({ path: join(output, 'homepage.png'), fullPage: true });
      assert.deepEqual(current.errors, []);
      assert(current.liveResponses.some(r => r.path === '/api/widget-config' && r.status === 200));
      return { liveResponses: current.liveResponses };
    } finally { await current.context.close(); }
  });

  for (const width of [1000, 390]) {
    await check(`Real cross-origin embed and all eight themes at ${width}px`, async () => {
      const current = await openPage(width);
      try {
        await current.page.goto(blogOrigin + '/article', { waitUntil: 'networkidle0' });
        const element = await current.page.waitForSelector('iframe.utterances-frame');
        const frame = await element.contentFrame();
        assert(frame);
        await frame.waitForSelector('.new-comment-header', { timeout: 10000 });
        await frame.waitForFunction(() => document.querySelector('.timeline-header a').textContent === '1 Comment');
        assert.equal(new URL(frame.url()).origin, origin);
        assert.equal(new URL(frame.url()).pathname, '/utterances');
        assert.equal(new URL(frame.url()).searchParams.get('origin'), blogOrigin);
        for (const theme of themes) {
          await current.page.evaluate(({ theme, origin }) => document.querySelector('iframe').contentWindow.postMessage({ type: 'set-theme', theme }, origin), { theme, origin });
          await frame.waitForFunction(theme => document.querySelector('link[rel="stylesheet"]').href.includes('/' + theme + '/'), {}, theme);
          await frame.evaluate(async () => {
            const link = document.querySelector('link[rel="stylesheet"]');
            if (!link.sheet) await new Promise((resolve, reject) => { link.onload = resolve; link.onerror = reject; });
            await document.fonts.ready;
            await Promise.all(Array.from(document.images).map(img => img.complete ? Promise.resolve() : new Promise(resolve => { img.onload = resolve; img.onerror = resolve; })));
          });
          const height = await frame.evaluate(() => document.body.scrollHeight);
          await current.page.waitForFunction(height => Math.abs(document.querySelector('.utterances').getBoundingClientRect().height - height) <= 1, {}, height);
          await element.screenshot({ path: join(output, `${theme}-${width}.png`) });
        }
        const signIn = await frame.$eval('a.btn-primary', a => a.href);
        assert.equal(new URL(signIn).origin, origin);
        assert.equal(new URL(signIn).pathname, '/authorize');
        assert.deepEqual(current.errors, []);
        assert(current.liveResponses.some(r => r.path === '/client.js' && r.status === 200));
        assert(current.liveResponses.some(r => r.path === '/utterances.html' && r.status === 308));
        assert(current.liveResponses.some(r => r.path === '/utterances' && r.status === 200));
        assert(current.apiFixtures.includes('/search/issues'));
        return { liveResponses: current.liveResponses, githubFixtures: current.apiFixtures };
      } catch (error) {
        error.message += '\nBrowser errors: ' + JSON.stringify(current.errors)
          + '\nLive responses: ' + JSON.stringify(current.liveResponses)
          + '\nGitHub fixtures: ' + JSON.stringify(current.apiFixtures)
          + '\nFrames: ' + JSON.stringify(current.page.frames().map(frame => frame.url()));
        throw error;
      } finally { await current.context.close(); }
    });
  }
} catch (error) {
  report.checks.push({ name: 'Test runner', passed: false, error: error.message });
  console.error(error);
} finally {
  if (browser) await browser.close();
  if (blog) await new Promise(resolve => blog.close(resolve));
  report.passed = report.checks.every(result => result.passed);
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`${report.checks.filter(result => result.passed).length}/${report.checks.length} local deployment checks passed`);
  if (!report.passed) process.exitCode = 1;
}
