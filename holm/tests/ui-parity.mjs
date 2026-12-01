import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const browserModule = process.env.PUPPETEER_MODULE || 'puppeteer-core';
const puppeteer = (await import(require.resolve(browserModule))).default;
const roots = { baseline: resolve(process.env.BASELINE_DIST || join(root, 'dist')),
  default: join(root, 'dist'), holm: join(root, 'holm/web') };
const origins = { baseline: 'http://localhost:4000', default: 'http://localhost:4000', holm: 'http://utterances-ui.holm.localhost:4698' };
const blog = 'https://blog.ui-test.invalid';
const output = join(root, 'holm/test-results');
await mkdir(output, { recursive: true });
const config = JSON.parse(await readFile(join(root, 'holm/holm.json'), 'utf8'));
const holmHeaders = config.web.headers[0].set;
const report = { baseline: roots.baseline, github: 'All HTTP requests intercepted; fixtures only', cases: [] };
const themes = (await readdir(join(roots.baseline, 'stylesheets/themes'))).sort();
const matrixThemes = process.env.UI_QUICK === '1' ? ['github-light'] : themes;
const matrixWidths = process.env.UI_QUICK === '1' ? [1000] : [1000, 390];
report.quick = process.env.UI_QUICK === '1';
const hash = value => createHash('sha256').update(value).digest('hex');
const now = Date.parse('2026-12-01T12:00:00Z');
const avatar = '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44"><rect width="44" height="44" rx="8" fill="#4263eb"/><circle cx="22" cy="17" r="8" fill="#fff"/><path d="M8 40c0-18 28-18 28 0" fill="#fff"/></svg>';
const user = { login: 'sample-reader', id: 1, html_url: 'https://github.com/sample-reader', avatar_url: 'https://avatars.githubusercontent.com/u/1' };
function reactions(id) {
  return { url: `https://api.github.com/repos/owner/comments/issues/comments/${id}/reactions`, total_count: 3,
    '+1': 2, '-1': 0, laugh: 0, hooray: 0, confused: 0, heart: 1, rocket: 0, eyes: 0 };
}
function comment(id, body = '<p>A sample comment with <strong>Markdown</strong>, <code>code</code> and a <a href="https://example.com">link</a>.</p>') {
  return { id, user, html_url: `https://github.com/owner/comments/issues/1#issuecomment-${id}`,
    created_at: new Date(now - 300000).toISOString(), body_html: body,
    author_association: id === 1 ? 'OWNER' : 'NONE', reactions: reactions(id) };
}
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.xml': 'text/xml' };

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  // No personal browser profile. DNS is denied as a second guard behind interception.
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
});
report.browser = await browser.version();

async function openPage(kind, { theme = 'github-light', signedIn = false, width = 1000, count = 3, homepage = false, demo = true } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await page.evaluateOnNewDocument(timestamp => { Date.now = () => timestamp; }, now);
  const errors = [], calls = [];
  const state = { reaction: false, posted: 0, created: 0 };
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /Content Security Policy|Refused to/.test(message.text())) errors.push(message.text());
  });
  await page.setRequestInterception(true);
  page.on('request', req => {
    (async () => {
      const url = new URL(req.url());
      if (url.protocol === 'data:' || url.protocol === 'blob:') return req.continue();
      const headers = { 'Access-Control-Allow-Origin': req.headers().origin || '*', 'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS' };
      const json = (body, status = 200) => req.respond({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.origin === blog) {
        return req.respond({ status: 200, contentType: 'text/html', body: `<!doctype html><html><head><title>Sample article</title></head><body><script src="${origins[kind]}/client.js" repo="owner/comments" issue-term="pathname" theme="${theme}" crossorigin="anonymous" async></script></body></html>` });
      }
      if (url.hostname.startsWith('avatars') && url.hostname.endsWith('.githubusercontent.com')) {
        return req.respond({ status: 200, contentType: 'image/svg+xml', headers, body: avatar });
      }
      if (url.hostname === 'www.google-analytics.com') {
        assert.notEqual(kind, 'holm', 'Holm must not load upstream analytics');
        return req.respond({ status: 200, contentType: 'text/javascript', body: '' });
      }
      if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers });
      if (url.pathname === '/token' && ['https://api.utteranc.es', origins.holm].includes(url.origin)) {
        calls.push({ endpoint: 'token', origin: url.origin });
        assert.equal(url.origin, kind === 'holm' ? origins.holm : 'https://api.utteranc.es');
        return json('dummy-browser-user-token');
      }
      if (url.pathname === '/api/widget-config' && url.origin === origins.holm) return json({ repository: demo ? 'owner/comments' : null });
      const issue = { number: 1, comments: count, locked: false, html_url: 'https://github.com/owner/comments/issues/1', title: 'Sample article' };
      if (url.hostname === 'api.github.com') {
        calls.push({ endpoint: url.pathname, method: req.method() });
        if (url.pathname === '/search/issues') return json({ total_count: count ? 1 : 0, items: count ? [issue] : [] });
        if (url.pathname === '/user') return json(user);
        if (url.pathname.endsWith('/contents/utterances.json')) return json({ content: Buffer.from(JSON.stringify({ origins: [blog, origins[kind], 'https://utteranc.es'] })).toString('base64') });
        if (url.pathname === '/markdown') return req.respond({ status: 200, headers, contentType: 'text/html', body: '<p><strong>Preview</strong></p>' });
        if (/\/issues\/1\/comments$/.test(url.pathname)) {
          if (req.method() === 'POST') { state.posted++; return json(comment(999, '<p>A mocked comment.</p>'), 201); }
          const start = (Number(url.searchParams.get('page') || 1) - 1) * 25;
          return json(Array.from({ length: Math.max(0, Math.min(25, count - start)) }, (_, i) => comment(start + i + 1)));
        }
        if (/\/reactions(?:\/501)?$/.test(url.pathname)) {
          if (req.method() === 'DELETE') { state.reaction = false; return req.respond({ status: 204, headers }); }
          const status = state.reaction ? 200 : 201;
          state.reaction = true;
          return json({ id: 501, content: '+1' }, status);
        }
        throw new Error('Unexpected GitHub fixture request: ' + url.pathname);
      }
      if (/^\/repos\/[^/]+\/[^/]+\/issues$/.test(url.pathname) && req.method() === 'POST') {
        assert.equal(url.origin, kind === 'holm' ? origins.holm : 'https://api.utteranc.es');
        state.created++; return json({ ...issue, comments: 0 }, 201);
      }
      if ([origins[kind], ...(kind === 'holm' ? [] : ['https://utteranc.es'])].includes(url.origin)) {
        if (kind === 'holm' && url.pathname === '/utterances.html') {
          return req.respond({ status: 308, headers: { Location: '/utterances' + url.search } });
        }
        let relative = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        if (kind === 'holm' && relative === 'utterances') relative = 'utterances.html';
        const path = resolve(roots[kind], relative);
        assert(path.startsWith(roots[kind] + '/'), 'Static fixture path escaped build root');
        const bytes = await readFile(path);
        return req.respond({ status: 200, headers: kind === 'holm' ? holmHeaders : { 'Access-Control-Allow-Origin': '*' }, contentType: mime[extname(path)] || 'application/octet-stream', body: bytes });
      }
      throw new Error('Unmocked URL (network blocked): ' + url.href);
    })().catch(async error => { errors.push(error.message); try { await req.abort(); } catch {} });
  });
  const target = homepage ? origins[kind] + '/' : blog + '/article' + (signedIn ? '?utterances=dummy-session' : '');
  try {
    await page.goto(target, { waitUntil: 'networkidle0' });
    if (kind === 'holm' && homepage && !demo) {
      await page.waitForSelector('#repo');
      assert.deepEqual(errors, []);
      return { context, page, frame: null, element: null, errors, calls, state };
    }
    await page.waitForSelector('iframe.utterances-frame', { timeout: 10000 });
    const element = await page.$('iframe.utterances-frame');
    let frame = await element.contentFrame();
    for (let attempt = 0; !frame && attempt < 40; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 50));
      frame = await element.contentFrame();
    }
    assert(frame, 'The cross-origin iframe did not attach');
    await frame.waitForSelector('.new-comment-header', { timeout: 10000 });
    await frame.waitForFunction(expected => document.querySelectorAll('.timeline-comment').length === expected + 1, {}, Math.min(count, 25) + (count > 25 ? Math.min(count % 25 || 25, 25) : 0));
    await frame.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images).map(img => img.complete ? Promise.resolve() : new Promise(resolve => { img.onload = resolve; img.onerror = resolve; })));
    });
    const expectedHeight = await frame.evaluate(() => document.body.scrollHeight);
    await page.waitForFunction(height => Math.abs(document.querySelector('.utterances').getBoundingClientRect().height - height) <= 1, {}, expectedHeight);
    assert.deepEqual(errors, []);
    return { context, page, frame, element, errors, calls, state };
  } catch (error) { await context.close(); throw new Error(error.message + '\n' + errors.join('\n')); }
}

async function screenshot(kind, options, name) {
  const current = await openPage(kind, options);
  try {
    const buffer = await current.element.screenshot({ path: join(output, name + '.png') });
    const signIn = await current.frame.$eval('.new-comment-header', node => node.parentElement.querySelector('a.btn-primary').href);
    assert.equal(new URL(signIn).origin, kind === 'holm' ? origins.holm : 'https://api.utteranc.es');
    if (options.signedIn) assert(current.calls.some(call => call.endpoint === 'token'));
    assert.deepEqual(current.errors, []);
    return buffer;
  } finally { await current.context.close(); }
}
async function check(name, fn) {
  try { const detail = await fn(); report.cases.push({ name, passed: true, detail }); console.log('PASS', name); }
  catch (error) { report.cases.push({ name, passed: false, error: error.message }); console.error('FAIL', name, error.message); }
}

try {
  await check('All eight theme stylesheets are byte-identical to the baseline', async () => {
    assert.equal(themes.length, 8);
    for (const theme of themes) for (const file of ['index.css', 'utterances.css']) {
      const relative = `stylesheets/themes/${theme}/${file}`;
      assert.deepEqual(await readFile(join(roots.holm, relative)), await readFile(join(roots.baseline, relative)), relative);
    }
  });
  for (const theme of matrixThemes) for (const width of matrixWidths) for (const signedIn of [false, true]) {
    const name = `${theme}-${width}-${signedIn ? 'signed-in' : 'signed-out'}`;
    await check('Pixel parity: ' + name, async () => {
      const options = { theme, width, signedIn };
      const before = await screenshot('baseline', options, name + '-original');
      const after = await screenshot('holm', options, name + '-holm');
      assert(before.equals(after), 'Screenshot PNG bytes differ; inspect saved pair');
      return { sha256: hash(after) };
    });
  }
  await check('Default build remains visually identical and uses the public backend', async () => {
    const options = { theme: 'github-light', signedIn: true, width: 1000 };
    const before = await screenshot('baseline', options, 'default-regression-original');
    const after = await screenshot('default', options, 'default-regression-current');
    assert(before.equals(after));
  });
  await check('Configuration form controls preserved; generated embed URL is self-hosted', async () => {
    const before = await openPage('baseline', { homepage: true });
    const after = await openPage('holm', { homepage: true });
    try {
      const structure = page => page.$eval('#repo', node => node.closest('form').innerText.replace(/https?:\/\/[^\s"<>]+\/client\.js/g, 'WIDGET/client.js'));
      assert.equal(await structure(after.page), await structure(before.page));
      assert.equal(await after.page.$eval('a[href$="/install"]', a => a.href), origins.holm + '/install');
      assert((await after.page.$eval('#script', node => node.textContent)).includes(origins.holm + '/client.js'));
      await before.page.screenshot({ path: join(output, 'configuration-original.png'), fullPage: true });
      await after.page.screenshot({ path: join(output, 'configuration-holm.png'), fullPage: true });
    } finally { await before.context.close(); await after.context.close(); }
  });
  await check('Unconfigured homepage keeps the original form usable without a demo', async () => {
    const current = await openPage('holm', { homepage: true, demo: false });
    try {
      assert.equal(await current.page.$('iframe'), null);
      await current.page.select('#theme', 'github-dark');
      await current.page.waitForFunction(() => document.querySelector('#theme-stylesheet').href.includes('github-dark'));
      assert.deepEqual(current.errors, []);
    } finally { await current.context.close(); }
  });
  await check('Holm preview, comment submission and reaction toggle use mocked APIs', async () => {
    const current = await openPage('holm', { signedIn: true });
    try {
      await current.frame.type('textarea', '**Preview**');
      await current.frame.click('.tab-preview');
      await current.frame.waitForFunction(() => document.querySelector('.new-comment-header').parentElement.querySelector('.markdown-body strong')?.textContent === 'Preview');
      await current.frame.click('.tab-write');
      await current.frame.$eval('textarea', node => { node.value = 'A mocked comment.'; node.dispatchEvent(new Event('input', { bubbles: true })); });
      await current.frame.click('button[type="submit"].btn-primary');
      await current.frame.waitForFunction(() => document.querySelector('.timeline-header a').textContent === '4 Comments');
      assert.equal(current.state.posted, 1);
      const selector = '.timeline-comment .reaction-list button[reaction][value="+1"]';
      const initial = await current.frame.$eval(selector, node => Number(node.getAttribute('reaction-count')));
      await current.frame.click(selector);
      await current.frame.waitForFunction((s, n) => document.querySelector(s).getAttribute('reaction-count') === String(n), {}, selector, initial + 1);
      await current.frame.click(selector);
      await current.frame.waitForFunction((s, n) => document.querySelector(s).getAttribute('reaction-count') === String(n), {}, selector, initial);
      assert.deepEqual(current.errors, []);
    } finally { await current.context.close(); }
  });
  await check('First comment creates its issue through the same-origin backend', async () => {
    const current = await openPage('holm', { signedIn: true, count: 0 });
    try {
      await current.frame.type('textarea', 'A mocked comment.');
      await current.frame.click('button[type="submit"].btn-primary');
      await current.frame.waitForFunction(() => document.querySelector('.timeline-header a').textContent === '1 Comment');
      assert.equal(current.state.created, 1); assert.equal(current.state.posted, 1);
      assert.deepEqual(current.errors, []);
    } finally { await current.context.close(); }
  });
  await check('Pagination keeps the original load-more behaviour', async () => {
    const current = await openPage('holm', { count: 80 });
    try {
      await current.frame.click('.page-loader button');
      await current.frame.waitForFunction(() => document.querySelectorAll('.timeline-comment').length === 56);
      await current.frame.click('.page-loader button');
      await current.frame.waitForFunction(() => document.querySelectorAll('.timeline-comment').length === 81 && !document.querySelector('.page-loader'));
      assert.deepEqual(current.errors, []);
    } finally { await current.context.close(); }
  });
  await check('Preferred colour scheme, theme messages and session namespace', async () => {
    const current = await openPage('holm', { theme: 'preferred-color-scheme', signedIn: true });
    try {
      assert((await current.frame.$eval('link[rel="stylesheet"]', node => node.href)).includes('github-dark'));
      await current.page.evaluate(target => document.querySelector('iframe').contentWindow.postMessage({ type: 'set-theme', theme: 'github-light' }, target), origins.holm);
      await current.frame.waitForFunction(() => document.querySelector('link[rel="stylesheet"]').href.includes('github-light'));
      assert.equal(await current.page.evaluate(origin => localStorage.getItem('utterances-session:' + origin), origins.holm), 'dummy-session');
      assert.equal(await current.page.evaluate(() => localStorage.getItem('utterances-session')), null);
      assert.deepEqual(current.errors, []);
    } finally { await current.context.close(); }
  });
} finally {
  await browser.close();
  report.passed = report.cases.every(item => item.passed);
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`${report.cases.filter(item => item.passed).length}/${report.cases.length} UI checks passed`);
  if (!report.passed) process.exitCode = 1;
}
