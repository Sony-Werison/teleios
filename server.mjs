import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

function cleanBookText(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function safeCoverUrl(raw) {
  if (typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw.replace(/^http:/i, 'https:'));
    if (parsed.protocol !== 'https:') return '';
    if (parsed.hostname === 'covers.openlibrary.org' || parsed.hostname === 'books.google.com' || parsed.hostname === 'books.googleusercontent.com') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function buildAmazonSearchUrl({ title = '', author = '', isbn = '' }) {
  const query = cleanBookText(isbn || [title, author].filter(Boolean).join(' '), 120);
  if (!query) return '';
  return `https://www.amazon.com.br/s?k=${encodeURIComponent(query)}&i=stripbooks`;
}

function cleanIsbn(list) {
  const arr = Array.isArray(list) ? list : [list];
  const valid = arr
    .map(v => String(v || '').replace(/[^0-9Xx]/g, '').toUpperCase())
    .filter(v => v.length === 13 || v.length === 10);
  return valid.find(v => v.length === 13) || valid[0] || '';
}

function normalizeOpenLibraryDoc(doc) {
  const title = cleanBookText(doc?.title, 180);
  if (!title) return null;
  const authors = Array.isArray(doc?.author_name)
    ? doc.author_name.map(a => cleanBookText(a, 100)).filter(Boolean).slice(0, 4)
    : [];
  const rawYear = Number(doc?.first_publish_year);
  const year = Number.isInteger(rawYear) && rawYear >= 1000 && rawYear <= 2100 ? rawYear : null;
  const rawPages = Number(doc?.number_of_pages_median);
  const pages = Number.isInteger(rawPages) && rawPages >= 1 && rawPages <= 20000 ? rawPages : null;
  const publisher = Array.isArray(doc?.publisher) ? cleanBookText(doc.publisher[0], 120) : '';
  const isbn = cleanIsbn(doc?.isbn);
  const coverId = Number(doc?.cover_i);
  const coverUrl = Number.isInteger(coverId) && coverId > 0
    ? safeCoverUrl(`https://covers.openlibrary.org/b/id/${coverId}-M.jpg`)
    : '';
  const author = authors.join(', ');
  const key = cleanBookText(doc?.key, 80) || `${title}-${author}-${year || ''}`;
  return {
    id: `ol:${key}`,
    title,
    author,
    authors,
    year,
    publisher,
    pages,
    isbn,
    coverUrl,
    source: 'Open Library',
    amazonUrl: buildAmazonSearchUrl({ title, author, isbn })
  };
}

function normalizeGoogleBooksItem(item) {
  const info = item?.volumeInfo;
  const title = cleanBookText(info?.title, 180);
  if (!title) return null;
  const authors = Array.isArray(info?.authors)
    ? info.authors.map(a => cleanBookText(a, 100)).filter(Boolean).slice(0, 4)
    : [];
  const yearMatch = String(info?.publishedDate || '').match(/^(\d{4})/);
  const parsedYear = yearMatch ? Number(yearMatch[1]) : NaN;
  const year = Number.isInteger(parsedYear) && parsedYear >= 1000 && parsedYear <= 2100 ? parsedYear : null;
  const rawPages = Number(info?.pageCount);
  const pages = Number.isInteger(rawPages) && rawPages >= 1 && rawPages <= 20000 ? rawPages : null;
  const publisher = cleanBookText(info?.publisher, 120);
  const ids = Array.isArray(info?.industryIdentifiers) ? info.industryIdentifiers.map(x => x?.identifier) : [];
  const isbn = cleanIsbn(ids);
  const coverUrl = safeCoverUrl(info?.imageLinks?.thumbnail || info?.imageLinks?.smallThumbnail || '');
  const author = authors.join(', ');
  const id = cleanBookText(item?.id, 80) || `${title}-${author}-${year || ''}`;
  return {
    id: `gb:${id}`,
    title,
    author,
    authors,
    year,
    publisher,
    pages,
    isbn,
    coverUrl,
    source: 'Google Books',
    amazonUrl: buildAmazonSearchUrl({ title, author, isbn })
  };
}

async function searchBookMetadata(query) {
  const fields = 'key,title,author_name,first_publish_year,cover_i,isbn,publisher,number_of_pages_median';
  const olUrl = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=12&fields=${fields}`;
  let results = [];
  let source = 'Open Library';

  const olRes = await fetch(olUrl, {
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'TeleiosApp/1.0 (https://teleios.local)'
    },
    signal: AbortSignal.timeout(6000)
  });

  if (olRes.ok) {
    const data = await olRes.json();
    const seen = new Set();
    for (const doc of Array.isArray(data?.docs) ? data.docs : []) {
      const normalized = normalizeOpenLibraryDoc(doc);
      if (!normalized) continue;
      const sig = `${normalized.title.toLowerCase()}|${normalized.author.toLowerCase()}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      results.push(normalized);
      if (results.length >= 10) break;
    }
  }

  if (!results.length) {
    try {
      const gbUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=8`;
      const gbRes = await fetch(gbUrl, {
        headers: { 'Accept': 'application/json' },
        signal: AbortSignal.timeout(5000)
      });
      if (gbRes.ok) {
        const gbData = await gbRes.json();
        const seen = new Set();
        for (const item of Array.isArray(gbData?.items) ? gbData.items : []) {
          const normalized = normalizeGoogleBooksItem(item);
          if (!normalized) continue;
          const sig = `${normalized.title.toLowerCase()}|${normalized.author.toLowerCase()}`;
          if (seen.has(sig)) continue;
          seen.add(sig);
          results.push(normalized);
          if (results.length >= 10) break;
        }
        if (results.length) source = 'Google Books';
      }
    } catch {
      // Optional fallback only — return empty array cleanly.
    }
  }

  return { query, source, results };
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

    if (url.pathname === '/api/book-search') {
      if (req.method !== 'GET') {
        return sendJson(res, 405, { error: 'Method not allowed' });
      }
      const rawQuery = (url.searchParams.get('q') || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
      if (rawQuery.length < 2 || rawQuery.length > 120) {
        return sendJson(res, 400, { error: 'Informe entre 2 e 120 caracteres para pesquisar.' });
      }
      try {
        const payload = await searchBookMetadata(rawQuery);
        return sendJson(res, 200, payload);
      } catch (error) {
        console.error('book-search error:', error?.message || error);
        return sendJson(res, 502, { error: 'Não foi possível consultar o catálogo de livros agora. Tente novamente ou preencha manualmente.' });
      }
    }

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
