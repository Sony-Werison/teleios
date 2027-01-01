import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleBookSearch, handleBookCover } from './book-api.mjs';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const RELAY_TTL_MS = 5 * 60 * 1000;
const RELAY_MAX_ENTRIES = 500;
const RELAY_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

const oauthRelays = new Map();

function pruneRelays() {
  const cutoff = Date.now() - RELAY_TTL_MS;
  for (const [key, entry] of oauthRelays) {
    if (entry.createdAt < cutoff) oauthRelays.delete(key);
  }
  while (oauthRelays.size > RELAY_MAX_ENTRIES) {
    const oldest = oauthRelays.keys().next().value;
    if (!oldest) break;
    oauthRelays.delete(oldest);
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.zip': 'application/zip'
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 16384) {
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('Payload too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

async function startWatchBuild() {
  if (!process.argv.includes('--watch')) return;
  try {
    const esbuild = await import('esbuild');
    const ctx = await esbuild.context({
      entryPoints: [path.join(ROOT_DIR, 'src.js')],
      bundle: true,
      minify: true,
      format: 'esm',
      outfile: path.join(ROOT_DIR, 'app.bundle.js')
    });
    await ctx.watch();
  } catch (error) {
    console.warn('esbuild watch unavailable:', error?.message || error);
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    if (url.pathname === '/api/oauth-relay') {
      pruneRelays();
      if (req.method === 'POST') {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { error: 'Invalid request body' });
        }
        const id = typeof body?.id === 'string' ? body.id.trim() : '';
        if (!RELAY_ID_RE.test(id)) {
          return sendJson(res, 400, { error: 'Invalid relay id' });
        }
        oauthRelays.set(id, {
          search: typeof body.search === 'string' ? body.search : '',
          hash: typeof body.hash === 'string' ? body.hash : '',
          createdAt: Date.now()
        });
        return sendJson(res, 200, { ok: true });
      }
      if (req.method === 'GET') {
        const id = (url.searchParams.get('id') || '').trim();
        if (!RELAY_ID_RE.test(id)) {
          return sendJson(res, 400, { error: 'Invalid relay id' });
        }
        const entry = oauthRelays.get(id);
        if (!entry) return sendJson(res, 200, { found: false });
        oauthRelays.delete(id);
        return sendJson(res, 200, { found: true, search: entry.search, hash: entry.hash });
      }
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    if (url.pathname === '/api/book-search') return handleBookSearch(req, res);
    if (url.pathname === '/api/book-cover') return handleBookCover(req, res);

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    const resolved = path.resolve(ROOT_DIR, '.' + pathname);
    if (resolved !== ROOT_DIR && !resolved.startsWith(ROOT_DIR + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    let target = resolved;
    let stat = await fs.stat(target).catch(() => null);
    if (stat?.isDirectory()) {
      target = path.join(target, 'index.html');
      stat = await fs.stat(target).catch(() => null);
    }
    if (!stat?.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(target).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Content-Length': String(stat.size)
    };
    const base = path.basename(target);
    if (ext === '.html') {
      headers['Referrer-Policy'] = 'strict-origin-when-cross-origin';
    }
    if (ext === '.html' || base === 'app.bundle.js' || base === 'sw.js') {
      headers['Cache-Control'] = 'no-store';
    }
    if (base === 'sw.js') {
      headers['Service-Worker-Allowed'] = '/';
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const content = await fs.readFile(target);
    res.end(content);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Server Error');
  }
});

await startWatchBuild();
server.listen(PORT, HOST, () => {
  console.log(`Téleios server listening on http://${HOST}:${PORT}`);
});
