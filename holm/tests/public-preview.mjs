// Read-only smoke test for the public preview; OAuth credentials may be pending.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const origin = 'https://mer-utterances.fazt.sh';
const root = fileURLToPath(new URL('../', import.meta.url));
const output = root + 'test-results/public-preview';
await mkdir(output, { recursive: true });
const report = { origin, checkedAt: new Date().toISOString(), checks: [] };
async function check(name, run) {
  try {
    const detail = await run();
    report.checks.push({ name, passed: true, detail });
    console.log('PASS', name);
  } catch (error) {
    report.checks.push({ name, passed: false, error: error.message });
    console.error('FAIL', name, error.message);
  }
}
const get = path => fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(20000) });

await check('Public HTTPS homepage matches reviewed build', async () => {
  const response = await get('/');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), await readFile(root + 'web/index.html', 'utf8'));
  assert.equal(response.headers.get('x-frame-options'), null);
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors \*/);
});
await check('Public client script matches build and permits embedding', async () => {
  const response = await get('/client.js');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), await readFile(root + 'web/client.js', 'utf8'));
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
});
await check('Backend health and private-file protection', async () => {
  const response = await get('/api/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, adapter: 'utterances-oauth-holm' });
  for (const path of ['/api/main.js', '/api/public-config.json', '/holm.json', '/tests/ui-parity.mjs']) {
    assert.equal((await get(path)).status, 404);
  }
});
await check('Non-secret app config selects the public discussion', async () => {
  const response = await get('/api/widget-config');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { repository: 'merinm488/utterances-holm-comments' });
});
await check('Missing OAuth credentials still fail closed', async () => {
  const response = await get('/authorize?' + new URLSearchParams({ redirect_uri: origin + '/' }));
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error, 'CONFIGURATION_REQUIRED');
  assert.equal(response.headers.get('location'), null);
  return { code: body.error, missingSetting: body.message };
});

const require = createRequire(import.meta.url);
const puppeteer = (await import(require.resolve(process.env.PUPPETEER_MODULE || 'puppeteer-core'))).default;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
});
try {
  report.browser = await browser.version();
  await check('Public configuration page renders in a clean Chrome session', async () => {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    const errors = [];
    try {
      await page.setViewport({ width: 1000, height: 900, deviceScaleFactor: 1 });
      page.on('pageerror', error => errors.push(error.message));
      await page.setRequestInterception(true);
      page.on('request', request => {
        const url = new URL(request.url());
        const allowed = url.protocol === 'data:' || (['GET', 'HEAD', 'OPTIONS'].includes(request.method())
          && (url.origin === origin || url.origin === 'https://api.github.com'
            || (url.protocol === 'https:' && /^avatars[0-9]*\.githubusercontent\.com$/.test(url.hostname))));
        if (allowed) request.continue().catch(() => {});
        else {
          errors.push('Blocked unexpected browser request to ' + url.origin);
          request.abort().catch(() => {});
        }
      });
      const response = await page.goto(origin + '/', { waitUntil: 'networkidle0' });
      assert.equal(response.status(), 200);
      await page.waitForSelector('#repo');
      assert((await page.$eval('#script', node => node.textContent)).includes(origin + '/client.js'));
      const element = await page.waitForSelector('iframe.utterances-frame');
      const frame = await element.contentFrame();
      assert(frame);
      await frame.waitForSelector('.new-comment-header');
      await frame.waitForFunction(() => document.body.innerText.includes('First live test: Utterances running on my local Holm node.')
        && document.body.innerText.includes('Second test: this comment was added directly on GitHub.'));
      assert.equal(await frame.$eval('textarea', node => node.disabled), true);
      report.visibleDiscussion = await frame.$eval('.timeline-header a', node => node.textContent);
      await page.screenshot({ path: output + '/homepage.png', fullPage: true });
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
} finally {
  await browser.close();
  report.passed = report.checks.every(check => check.passed);
  await writeFile(output + '/report.json', JSON.stringify(report, null, 2) + '\n');
  console.log(`${report.checks.filter(check => check.passed).length}/${report.checks.length} public preview checks passed`);
  if (!report.passed) process.exitCode = 1;
}
