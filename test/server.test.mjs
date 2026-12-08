import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';

let dir, server, base, rev;

async function start(dataDir) {
  const app = createApp({ dataDir });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  return { server: app.server, base: `http://127.0.0.1:${app.server.address().port}` };
}
const put = (body, type = 'application/json') => fetch(`${base}/api/jobs`, {
  method: 'PUT', headers: { 'Content-Type': type }, body: typeof body === 'string' ? body : JSON.stringify(body),
});

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'job-tracker-'));
  ({ server, base } = await start(dir));
});
after(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

test('a missing data file starts with the sample jobs and writes them', async () => {
  const res = await fetch(`${base}/api/jobs`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.revision > 0, 'a fresh file gets a clock-based revision, never 0');
  rev = data.revision;
  assert.equal(data.jobs.length, 6);
  const saved = JSON.parse(await readFile(join(dir, 'jobs.json'), 'utf8'));
  assert.equal(saved.jobs.length, 6);
});

test('a save followed by a read gives the same jobs, and survives a restart', async () => {
  const jobs = [{ id: 'j1', title: 'Fit-out quote', client: 'Acme', status: 'waiting', updates: [{ id: 'u1', text: 'Sent', at: '2026-12-01T00:00:00.000Z' }] }];
  const res = await put({ revision: rev, jobs });
  assert.equal(res.status, 200);
  const saved = await res.json();
  assert.equal(saved.revision, rev + 1);
  const read = await (await fetch(`${base}/api/jobs`)).json();
  assert.deepEqual(read, saved);
  assert.equal(read.jobs[0].title, 'Fit-out quote');
  assert.equal(read.jobs[0].status, 'waiting');

  const again = await start(dir);
  const afterRestart = await (await fetch(`${again.base}/api/jobs`)).json();
  again.server.close();
  assert.deepEqual(afterRestart, saved);
  // No temporary files left behind; the version before the save is kept as a backup.
  assert.deepEqual((await readdir(dir)).sort(), ['jobs.json', 'jobs.json.bak']);
  assert.equal(JSON.parse(await readFile(join(dir, 'jobs.json.bak'), 'utf8')).jobs.length, 6);
});

test('a save from an out-of-date window is refused with the latest jobs', async () => {
  const res = await put({ revision: 0, jobs: [{ id: 'x', title: 'Stale' }] });
  assert.equal(res.status, 409, 'a window that never loaded (revision 0) cannot overwrite');
  const data = await res.json();
  assert.equal(data.revision, rev + 1);
  assert.equal(data.jobs[0].title, 'Fit-out quote');
});

test('bad requests are rejected and change nothing', async () => {
  assert.equal((await put('{not json')).status, 400);
  assert.equal((await put({ jobs: [] })).status, 400);
  assert.equal((await put({ revision: rev + 1, jobs: 'nope' })).status, 400);
  assert.equal((await put({ revision: rev + 1, jobs: [] }, 'text/plain')).status, 415);
  assert.equal((await fetch(`${base}/api/jobs`, { method: 'DELETE' })).status, 405);
  const data = await (await fetch(`${base}/api/jobs`)).json();
  assert.equal(data.revision, rev + 1);
  assert.equal(data.jobs.length, 1);
});

test('requests for another host name are refused (DNS rebinding)', async () => {
  const { request } = await import('node:http');
  const port = new URL(base).port;
  const call = headers => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: '/api/jobs', method: 'GET', headers }, res => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject); req.end();
  });
  assert.equal(await call({ Host: `evil.example:${port}` }), 403);
  assert.equal(await call({ Host: `localhost:${port}`, Origin: `http://evil.example:${port}` }), 403);
  assert.equal(await call({ Host: `localhost:${port}`, Origin: `http://localhost:${port}` }), 200);
  assert.equal(await call({ Host: `127.0.0.1:${port}` }), 200);
});

test('a bad address escape is a 400, not a crash', async () => {
  assert.equal((await fetch(`${base}/%E0%A4%A`)).status, 400);
});

test('windows opening at the same moment on first run all get the same jobs', async () => {
  const freshDir = await mkdtemp(join(tmpdir(), 'job-tracker-race-'));
  const fresh = await start(freshDir);
  const results = await Promise.all([1, 2, 3, 4].map(() => fetch(`${fresh.base}/api/jobs`).then(r => r.json())));
  fresh.server.close();
  const ids = results.map(r => r.jobs.map(j => j.id).join());
  assert.equal(new Set(ids).size, 1);
  const onDisk = JSON.parse(await readFile(join(freshDir, 'jobs.json'), 'utf8'));
  assert.equal(onDisk.jobs.map(j => j.id).join(), ids[0]);
  await rm(freshDir, { recursive: true, force: true });
});

test('an oversized save gets a clear 413 answer', async () => {
  const big = { revision: rev + 1, jobs: [{ id: 'big', title: 'Big', notes: 'x'.repeat(6 * 1024 * 1024) }] };
  const res = await put(big);
  assert.equal(res.status, 413);
});

test('a corrupt data file is reported, not overwritten', async () => {
  const badDir = await mkdtemp(join(tmpdir(), 'job-tracker-bad-'));
  await writeFile(join(badDir, 'jobs.json'), '{ half a file');
  const bad = await start(badDir);
  const res = await fetch(`${bad.base}/api/jobs`);
  bad.server.close();
  assert.equal(res.status, 500);
  assert.equal(await readFile(join(badDir, 'jobs.json'), 'utf8'), '{ half a file');
  await rm(badDir, { recursive: true, force: true });
});

test('serves the page and blocks paths outside public', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /id="view"/);
  assert.match((await fetch(`${base}/jobs.js`)).headers.get('content-type'), /javascript/);
  assert.equal((await fetch(`${base}/..%2fserver.mjs`)).status, 404);
  assert.equal((await fetch(`${base}/%2e%2e/package.json`)).status, 404);
  assert.equal((await fetch(`${base}/nope.html`)).status, 404);
});

test('the shipped config.json is valid and every listed view file exists', async () => {
  const { loadConfig } = await import('../server.mjs');
  const { existsSync } = await import('node:fs');
  const config = loadConfig();
  assert.ok(config.app && config.brand && config.jobs, 'config.json has app, brand and jobs');
  for (const id of config.app.views) assert.ok(existsSync(new URL(`../public/views/${id}.js`, import.meta.url)), `views/${id}.js exists`);
  assert.ok(config.app.views.includes(config.app.defaultView));
  for (const key of ['logo', 'favicon']) assert.ok(existsSync(new URL(`../public/${config.brand[key]}`, import.meta.url)), `${key} file exists`);
  assert.ok(existsSync(new URL(`../public/${config.brand.font.file}`, import.meta.url)), 'font file exists');
  const groups = new Set(config.jobs.statuses.map(s => s.group));
  for (const g of ['active', 'done']) assert.ok(groups.has(g), `a status in the ${g} group`);
});
