// Serves the job tracker and saves its jobs to data/jobs.json. Node built-ins only.
//   node server.mjs            then open http://localhost:4173
//   PORT=5000 DATA_DIR=/somewhere node server.mjs
import { createServer } from 'node:http';
import { copyFile, mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanJobs, configure, sampleJobs } from './public/jobs.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, 'public');
const MAX_BODY = 5 * 1024 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

// A revision for a file that has none (a fresh start, or an export copied in by hand). It is
// based on the clock so it never matches the 0 a browser window holds when it failed to load.
const freshRevision = () => Date.now();

export function createStore(dataDir) {
  const file = join(dataDir, 'jobs.json');
  let cache = null;
  let loading = null;
  let queue = Promise.resolve();

  // Every caller shares one load, so windows opening at the same moment get the same jobs.
  function load() {
    if (cache) return Promise.resolve(cache);
    loading ||= (async () => {
      try {
        const saved = JSON.parse(await readFile(file, 'utf8'));
        cache = { revision: Number.isInteger(saved.revision) && saved.revision > 0 ? saved.revision : freshRevision(), jobs: cleanJobs(saved) };
      } catch (error) {
        if (error.code !== 'ENOENT') throw new Error(`Could not read ${file}: ${error.message}`);
        const fresh = { revision: freshRevision(), jobs: sampleJobs() };
        await write(fresh);
        cache = fresh;
      }
      return cache;
    })().finally(() => { loading = null; });
    return loading;
  }

  // Written to a temporary file and flushed to disk, then renamed over the old one, so a crash
  // never leaves half a file. The version before each save is kept as jobs.json.bak.
  async function write(state) {
    await mkdir(dataDir, { recursive: true });
    const temp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      const handle = await open(temp, 'w');
      try {
        await handle.writeFile(JSON.stringify({ version: 1, revision: state.revision, jobs: state.jobs }, null, 2) + '\n');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await copyFile(file, `${file}.bak`).catch(error => { if (error.code !== 'ENOENT') throw error; });
      await rename(temp, file);
      const dir = await open(dataDir, 'r').catch(() => null);
      if (dir) { await dir.sync().catch(() => {}); await dir.close(); }
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }

  // Saves run one at a time. A save based on an older revision is refused so two windows can't
  // silently overwrite each other.
  function save(jobs, baseRevision) {
    const run = queue.then(async () => {
      const current = await load();
      if (baseRevision !== current.revision) return { conflict: true, ...current };
      const next = { revision: current.revision + 1, jobs: cleanJobs(jobs) };
      await write(next);
      cache = next;
      return next;
    });
    queue = run.catch(() => {});
    return run;
  }

  return { load, save, file };
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'",
  });
  res.end(data);
}

// Reads the whole body. Past the size limit it keeps draining but stops keeping the data, so
// the 413 still reaches the browser instead of a dropped connection.
function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= MAX_BODY) chunks.push(chunk);
    });
    req.on('end', () => (size > MAX_BODY
      ? reject(Object.assign(new Error('Too much data to save in one go.'), { status: 413 }))
      : resolveBody(Buffer.concat(chunks).toString('utf8'))));
    req.on('error', reject);
  });
}

// Only this computer's own addresses are served. This stops another website from reaching the
// tracker by pointing its own domain name at this computer (DNS rebinding).
function isLocal(req, port) {
  const allowed = LOCAL_HOSTS.map(host => `${host}:${port}`);
  if (!allowed.includes((req.headers.host || '').toLowerCase())) return false;
  const origin = req.headers.origin;
  return !origin || allowed.some(host => origin.toLowerCase() === `http://${host}`);
}

// The same config.json the browser reads, so statuses and thresholds match on both sides.
export function loadConfig(file = join(PUBLIC, 'config.json')) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(`config.json could not be read (${error.message}), so the defaults are used.`);
    return {};
  }
}

export function createApp({ dataDir = join(ROOT, 'data'), config = loadConfig() } = {}) {
  configure(config.jobs);
  const store = createStore(dataDir);
  const server = createServer(async (req, res) => {
    try {
      if (!isLocal(req, server.address().port)) return send(res, 403, 'Open the job tracker at http://localhost:' + server.address().port, 'text/plain; charset=utf-8');
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/jobs') {
        if (req.method === 'GET') { const { revision, jobs } = await store.load(); return send(res, 200, { revision, jobs }); }
        if (req.method === 'PUT') {
          if (!(req.headers['content-type'] || '').includes('application/json')) return send(res, 415, { error: 'Send JSON.' });
          let body;
          try { body = JSON.parse(await readBody(req)); } catch (error) { return send(res, error.status || 400, { error: error.status ? error.message : 'That is not valid JSON.' }); }
          if (!body || !Number.isInteger(body.revision)) return send(res, 400, { error: 'A revision number is needed.' });
          let jobs;
          try { jobs = cleanJobs(body.jobs); } catch (error) { return send(res, 400, { error: error.message }); }
          const result = await store.save(jobs, body.revision);
          if (result.conflict) return send(res, 409, { error: 'The jobs were changed somewhere else.', revision: result.revision, jobs: result.jobs });
          return send(res, 200, { revision: result.revision, jobs: result.jobs });
        }
        return send(res, 405, { error: 'Method not allowed.' });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed.' });
      let decoded;
      try { decoded = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname); } catch { return send(res, 400, 'Bad address', 'text/plain; charset=utf-8'); }
      const path = resolve(PUBLIC, '.' + normalize(decoded));
      if (path !== PUBLIC && !path.startsWith(PUBLIC + sep)) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      try {
        const data = await readFile(path);
        return send(res, 200, req.method === 'HEAD' ? '' : data, TYPES[extname(path)] || 'application/octet-stream');
      } catch {
        return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      }
    } catch (error) {
      console.error(error);
      if (!res.headersSent) send(res, 500, { error: error.message.startsWith('Could not read') ? `${error.message}. Fix or move that file, then restart the server.` : 'Something went wrong on the server.' });
    }
  });
  return { server, store };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4173;
  const { server, store } = createApp({ dataDir: process.env.DATA_DIR || join(ROOT, 'data') });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Job tracker running at http://localhost:${port}`);
    console.log(`Jobs are saved in ${store.file}`);
  });
}
