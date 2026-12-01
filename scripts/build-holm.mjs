import { cp, mkdir, mkdtemp, readFile, writeFile, readdir, rename, rm, lstat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = resolve(process.env.HOLM_OAUTH_DIR || join(root, '..', 'utterances-oauth'));
const packageInfo = JSON.parse(await readFile(join(backend, 'package.json'), 'utf8'));
if (packageInfo.name !== 'utterances-oauth') throw new Error('HOLM_OAUTH_DIR must point to the reviewed utterances-oauth checkout.');

// App-authored non-secret configuration is a supported deployment surface. This
// does not write operator environment settings or grant any network/secret access.
const configPath = resolve(process.env.HOLM_PUBLIC_CONFIG || join(root, 'holm/public-config.local.json'));
let publicConfig;
try {
  const text = await readFile(configPath, 'utf8');
  try { publicConfig = JSON.parse(text); }
  catch { throw new Error('Non-secret config is invalid JSON; its contents were not printed.'); }
  const { validatePublicConfig } = await import(pathToFileURL(join(backend, 'holm/src/config.js')));
  validatePublicConfig(publicConfig);
} catch (error) {
  if (error.code !== 'ENOENT' || process.env.HOLM_PUBLIC_CONFIG) throw error;
}

function run(args, cwd, env = process.env) {
  const result = spawnSync(process.execPath, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Build command failed: ' + args[0]);
}
async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const found = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...await files(path));
    else if (entry.isFile()) found.push(path);
    else throw new Error('Unexpected file type in build output: ' + path);
  }
  return found;
}
async function replaceGenerated(source, destination) {
  try {
    if ((await lstat(destination)).isSymbolicLink()) throw new Error('Refusing to replace a symlink: ' + destination);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await rm(destination, { recursive: true, force: true });
  await rename(source, destination);
}

const stage = await mkdtemp(join(root, '.holm-build-'));
try {
  // Use the same Parcel entries and locked compiler as the default build. Do not
  // invoke its preparcel script: that would delete the original dist/ baseline.
  run([join(root, 'node_modules/parcel/lib/bin.js'), 'build', 'src/*.html', 'src/client.ts',
    'src/stylesheets/themes/*/{index,utterances}.scss', '--dist-dir', join(stage, 'web'), '--no-cache'],
  root, { ...process.env, UTTERANCES_BACKEND: 'holm' });

  // Independently compiled theme entry URLs must remain stable. The marker was
  // deliberately external during Parcel's asset discovery; final URLs are relative
  // to the deployed app, not tied to this machine or any release author's hostname.
  for (const path of await files(join(stage, 'web'))) {
    if (path.endsWith('.html')) {
      const html = await readFile(path, 'utf8');
      await writeFile(path, html.split('https://utterances-holm.invalid').join(''));
    }
  }
  run([join(backend, 'scripts/build-holm.mjs')], backend);
  await mkdir(join(stage, 'api'));
  await cp(join(backend, 'holm/api/main.js'), join(stage, 'api/main.js'));
  if (publicConfig !== undefined) {
    await writeFile(join(stage, 'api/public-config.json'), JSON.stringify(publicConfig, null, 2) + '\n');
  }
  await mkdir(join(root, 'holm'), { recursive: true });
  await replaceGenerated(join(stage, 'web'), join(root, 'holm/web'));
  await replaceGenerated(join(stage, 'api'), join(root, 'holm/api'));
  console.log('Assembled holm/web/ and holm/api/main.js. The original dist/ was not changed.');
} finally {
  await rm(stage, { recursive: true, force: true });
}
