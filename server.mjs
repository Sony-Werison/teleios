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

function cleanBookText(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function safeCoverUrl(raw) {
  if (typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw.replace(/^http:/i, 'https:'));
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'covers.openlibrary.org' ||
      host === 'books.google.com' ||
      host === 'books.googleusercontent.com' ||
      /^is\d+-ssl\.mzstatic\.com$/.test(host)
    ) {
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

function extractIsbnQuery(query) {
  const compact = String(query || '').replace(/[\s-]+/g, '').toUpperCase();
  if (/^(?:\d{13}|\d{9}[\dX])$/.test(compact)) return compact;
  return '';
}

function normalizeBookKey(title, author) {
  const norm = value => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const baseTitle = norm(String(title || '').split(/[:—–-]/)[0]);
  const primaryAuthor = norm(String(author || '').split(/[,&;]/)[0]);
  return `${baseTitle || norm(title)}|${primaryAuthor}`;
}

function upgradeGoogleCoverUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const parsed = new URL(raw.replace(/^http:/i, 'https:'));
    parsed.searchParams.delete('edge');
    if (parsed.searchParams.get('zoom') === '5') {
      parsed.searchParams.set('zoom', '1');
    }
    return safeCoverUrl(parsed.toString());
  } catch {
    return safeCoverUrl(raw);
  }
}

function upgradeAppleCoverUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  return safeCoverUrl(raw.replace(/\/\d+x\d+bb\.jpg$/i, '/600x600bb.jpg'));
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
    ? safeCoverUrl(`https://covers.openlibrary.org/b/id/${coverId}-L.jpg`)
    : (isbn ? safeCoverUrl(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`) : '');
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
  const rawCover = info?.imageLinks?.medium || info?.imageLinks?.small || info?.imageLinks?.thumbnail || info?.imageLinks?.smallThumbnail || '';
  const coverUrl = upgradeGoogleCoverUrl(rawCover);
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

function safeAppleBookUrl(raw) {
  if (typeof raw !== 'string') return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.hostname.toLowerCase() !== 'books.apple.com') return '';
    if (!/\/book\//i.test(parsed.pathname)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function normalizeAppleBooksItem(item) {
  const title = cleanBookText(item?.trackName || item?.collectionName, 180);
  if (!title) return null;
  const rawAuthor = cleanBookText(item?.artistName, 180);
  const authors = rawAuthor
    ? rawAuthor.split(/\s*(?:&|,|;|\be\b|\band\b)\s*/i).map(a => cleanBookText(a, 100)).filter(Boolean).slice(0, 4)
    : [];
  const yearMatch = String(item?.releaseDate || '').match(/^(\d{4})/);
  const parsedYear = yearMatch ? Number(yearMatch[1]) : NaN;
  const year = Number.isInteger(parsedYear) && parsedYear >= 1000 && parsedYear <= 2100 ? parsedYear : null;
  const rawThumb = String(item?.artworkUrl100 || item?.artworkUrl60 || '');
  const coverUrl = upgradeAppleCoverUrl(rawThumb);
  const isbnMatch = rawThumb.match(/(97[89]\d{10})/);
  const isbn = isbnMatch ? isbnMatch[1] : '';
  const author = rawAuthor || authors.join(', ');
  const id = cleanBookText(String(item?.trackId || ''), 40) || `${title}-${author}-${year || ''}`;
  return {
    id: `ab:${id}`,
    title,
    author,
    authors,
    year,
    publisher: '',
    pages: null,
    isbn,
    coverUrl,
    source: 'Apple Books',
    amazonUrl: buildAmazonSearchUrl({ title, author, isbn }),
    _infoUrl: safeAppleBookUrl(item?.trackViewUrl || '')
  };
}

async function enrichAppleBookItem(item) {
  const infoUrl = safeAppleBookUrl(item?._infoUrl || '');
  if (!infoUrl || (item.pages && item.publisher && item.isbn)) return;
  try {
    const res = await fetch(infoUrl, {
      headers: {
        'Accept': 'text/html',
        'User-Agent': 'Mozilla/5.0 (compatible; TeleiosApp/1.0)'
      },
      signal: AbortSignal.timeout(3000)
    });
    if (!res.ok) return;
    const html = await res.text();
    const scripts = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    for (const match of scripts) {
      let parsed;
      try {
        parsed = JSON.parse(match[1].trim());
      } catch {
        continue;
      }
      const candidates = Array.isArray(parsed) ? parsed : [parsed];
      const bookLd = candidates.find(entry => entry && (entry['@type'] === 'Book' || (Array.isArray(entry['@type']) && entry['@type'].includes('Book'))));
      if (!bookLd) continue;
      if (!item.publisher && bookLd.publisher) {
        const pub = typeof bookLd.publisher === 'string' ? bookLd.publisher : bookLd.publisher?.name;
        const cleaned = cleanBookText(pub, 120);
        if (cleaned) item.publisher = cleaned;
      }
      if (!item.pages && bookLd.numberOfPages != null) {
        const p = Number(bookLd.numberOfPages);
        if (Number.isInteger(p) && p >= 1 && p <= 20000) item.pages = p;
      }
      if (!item.isbn && bookLd.isbn) {
        const cleanedIsbn = cleanIsbn(bookLd.isbn);
        if (cleanedIsbn) item.isbn = cleanedIsbn;
      }
      if (!item.year && bookLd.datePublished) {
        const ym = String(bookLd.datePublished).match(/^(\d{4})/);
        if (ym) {
          const y = Number(ym[1]);
          if (Number.isInteger(y) && y >= 1000 && y <= 2100) item.year = y;
        }
      }
      item.amazonUrl = buildAmazonSearchUrl(item);
      break;
    }
  } catch {
    // Non-fatal enrichment timeout or network error
  }
}

function normalizeBrasilApiBook(data) {
  const baseTitle = cleanBookText(data?.title, 180);
  const subtitle = cleanBookText(data?.subtitle, 100);
  const title = baseTitle
    ? (subtitle && !baseTitle.toLowerCase().includes(subtitle.toLowerCase()) ? cleanBookText(`${baseTitle}: ${subtitle}`, 180) : baseTitle)
    : '';
  if (!title) return null;
  const authors = Array.isArray(data?.authors)
    ? data.authors.map(a => cleanBookText(a, 100)).filter(Boolean).slice(0, 4)
    : [];
  const rawYear = Number(data?.year);
  const year = Number.isInteger(rawYear) && rawYear >= 1000 && rawYear <= 2100 ? rawYear : null;
  const rawPages = Number(data?.page_count);
  const pages = Number.isInteger(rawPages) && rawPages >= 1 && rawPages <= 20000 ? rawPages : null;
  const publisher = cleanBookText(data?.publisher, 120);
  const isbn = cleanIsbn(data?.isbn);
  const coverUrl = upgradeGoogleCoverUrl(data?.cover_url || '') || (isbn ? safeCoverUrl(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`) : '');
  const author = authors.join(', ');
  return {
    id: `br:${isbn || title}`,
    title,
    author,
    authors,
    year,
    publisher,
    pages,
    isbn,
    coverUrl,
    source: 'BrasilAPI',
    amazonUrl: buildAmazonSearchUrl({ title, author, isbn })
  };
}

async function fetchGoogleBooks(query, isIsbn) {
  const params = new URLSearchParams({
    q: isIsbn ? `isbn:${isIsbn}` : query,
    maxResults: isIsbn ? '5' : '12',
    printType: 'books'
  });
  const apiKey = (process.env.GOOGLE_BOOKS_API_KEY || '').trim();
  if (apiKey) params.set('key', apiKey);
  const res = await fetch(`https://www.googleapis.com/books/v1/volumes?${params}`, {
    headers: { 'Accept': 'application/json' },
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (Array.isArray(data?.items) ? data.items : []).map(normalizeGoogleBooksItem).filter(Boolean);
}

async function fetchAppleBooks(query, country) {
  const params = new URLSearchParams({
    term: query,
    media: 'ebook',
    country,
    limit: '8'
  });
  const res = await fetch(`https://itunes.apple.com/search?${params}`, {
    headers: { 'Accept': 'application/json' },
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (Array.isArray(data?.results) ? data.results : []).map(normalizeAppleBooksItem).filter(Boolean);
}

async function fetchOpenLibrary(query, isIsbn) {
  const fields = 'key,title,author_name,first_publish_year,cover_i,isbn,publisher,number_of_pages_median';
  const url = isIsbn
    ? `https://openlibrary.org/search.json?isbn=${encodeURIComponent(isIsbn)}&limit=5&fields=${fields}`
    : `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=10&fields=${fields}`;
  const res = await fetch(url, {
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'TeleiosApp/1.0 (https://teleios.local)'
    },
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (Array.isArray(data?.docs) ? data.docs : []).map(normalizeOpenLibraryDoc).filter(Boolean);
}

async function fetchBrasilApiIsbn(isbn) {
  const res = await fetch(`https://brasilapi.com.br/api/isbn/v1/${encodeURIComponent(isbn)}`, {
    headers: { 'Accept': 'application/json' },
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) return [];
  const data = await res.json();
  const normalized = normalizeBrasilApiBook(data);
  return normalized ? [normalized] : [];
}

function mergeBookEntries(target, incoming) {
  if (!target.coverUrl && incoming.coverUrl) {
    target.coverUrl = incoming.coverUrl;
  } else if (
    incoming.coverUrl &&
    /^https:\/\/is\d+-ssl\.mzstatic\.com\//.test(incoming.coverUrl) &&
    !/^https:\/\/is\d+-ssl\.mzstatic\.com\//.test(target.coverUrl)
  ) {
    target.coverUrl = incoming.coverUrl;
  }
  if (!target.isbn && incoming.isbn) target.isbn = incoming.isbn;
  if (!target.pages && incoming.pages) target.pages = incoming.pages;
  if (!target.publisher && incoming.publisher) target.publisher = incoming.publisher;
  if (!target.year && incoming.year) target.year = incoming.year;
  if (!target.author && incoming.author) {
    target.author = incoming.author;
    target.authors = incoming.authors;
  }
  if (!target._infoUrl && incoming._infoUrl) target._infoUrl = incoming._infoUrl;
  target.amazonUrl = buildAmazonSearchUrl(target);
}

async function searchBookMetadata(query) {
  const isbnQuery = extractIsbnQuery(query);
  const requests = isbnQuery
    ? [
        fetchBrasilApiIsbn(isbnQuery),
        fetchGoogleBooks(query, isbnQuery),
        fetchOpenLibrary(query, isbnQuery),
        fetchAppleBooks(isbnQuery, 'br')
      ]
    : [
        fetchGoogleBooks(query, ''),
        fetchAppleBooks(query, 'br'),
        fetchAppleBooks(query, 'us'),
        fetchOpenLibrary(query, '')
      ];

  const settled = await Promise.allSettled(requests);
  const lists = settled.map(entry => entry.status === 'fulfilled' ? entry.value : []);

  const merged = [];
  const byIsbn = new Map();
  const byKey = new Map();
  const usedSources = new Set();

  for (const list of lists) {
    for (const item of list) {
      if (!item) continue;
      const key = normalizeBookKey(item.title, item.author);
      const existing = (item.isbn && byIsbn.get(item.isbn)) || byKey.get(key);
      if (existing) {
        mergeBookEntries(existing, item);
        usedSources.add(item.source);
        continue;
      }
      const copy = { ...item };
      merged.push(copy);
      usedSources.add(item.source);
      if (copy.isbn) byIsbn.set(copy.isbn, copy);
      byKey.set(key, copy);
    }
  }

  const STOP_WORDS = new Set([
    'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos', 'por', 'para', 'com', 'um', 'uma',
    'the', 'of', 'and', 'in', 'to', 'for', 'on', 'with', 'an'
  ]);
  const normText = value => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const normQuery = normText(query);
  const allTokens = normQuery.split(' ').filter(t => t.length >= 2);
  const queryTokens = allTokens.filter(t => !STOP_WORDS.has(t));
  const meaningfulTokens = queryTokens.length ? queryTokens : allTokens;

  const getMatchInfo = item => {
    const t = normText(item.title);
    const a = normText(item.author);
    const combined = `${t} ${a}`.trim();
    const matched = meaningfulTokens.length
      ? meaningfulTokens.filter(tok => combined.includes(tok)).length
      : 0;
    const exactTitle = Boolean(normQuery && t === normQuery);
    const containsQuery = Boolean(normQuery && t.includes(normQuery));
    const exactIsbn = Boolean(isbnQuery && item.isbn === isbnQuery);
    return { t, a, matched, exactTitle, containsQuery, exactIsbn };
  };

  let filtered = merged;
  if (!isbnQuery && meaningfulTokens.length) {
    const hasFullMatch = merged.some(item => {
      const m = getMatchInfo(item);
      return m.exactTitle || m.containsQuery || m.matched === meaningfulTokens.length;
    });
    if (hasFullMatch) {
      const minRequired = meaningfulTokens.length <= 2
        ? meaningfulTokens.length
        : Math.ceil(meaningfulTokens.length * 0.75);
      filtered = merged.filter(item => {
        const m = getMatchInfo(item);
        return m.exactTitle || m.containsQuery || m.matched >= minRequired;
      });
    } else {
      filtered = merged.filter(item => getMatchInfo(item).matched >= 1);
    }
  }

  const relevanceScore = item => {
    const m = getMatchInfo(item);
    let score = 0;
    if (m.exactIsbn) score += 40;
    if (m.exactTitle) score += 18;
    else if (normQuery && m.t.startsWith(`${normQuery} `)) score += 10;
    else if (m.containsQuery) score += 8;
    if (meaningfulTokens.length) {
      score += (m.matched / meaningfulTokens.length) * 8;
      if (m.matched === meaningfulTokens.length) score += 4;
    }
    // Metadata completeness as tie-breaker only
    if (item.coverUrl) score += 2;
    if (item.isbn) score += 1;
    if (item.pages) score += 0.6;
    if (item.publisher) score += 0.6;
    if (item.coverUrl && /^https:\/\/is\d+-ssl\.mzstatic\.com\//.test(item.coverUrl)) score += 0.4;
    return score;
  };
  filtered.sort((a, b) => relevanceScore(b) - relevanceScore(a));

  const topResults = filtered.slice(0, 8);
  const toEnrich = topResults
    .filter(item => item._infoUrl && (!item.pages || !item.publisher || !item.isbn))
    .slice(0, 4);
  if (toEnrich.length) {
    await Promise.allSettled(toEnrich.map(item => enrichAppleBookItem(item)));
  }

  const finalSources = new Set();
  const results = topResults.map(item => {
    finalSources.add(item.source);
    const { _infoUrl, ...publicItem } = item;
    return publicItem;
  });
  const source = finalSources.size
    ? [...finalSources].slice(0, 2).join(' + ')
    : (usedSources.size ? [...usedSources].slice(0, 2).join(' + ') : 'Catálogo de livros');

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

    if (url.pathname === '/api/book-cover') {
      if (req.method !== 'GET') {
        return sendJson(res, 405, { error: 'Method not allowed' });
      }
      const coverUrl = safeCoverUrl(url.searchParams.get('url') || '');
      if (!coverUrl) {
        return sendJson(res, 400, { error: 'URL de capa inválida ou não permitida.' });
      }
      try {
        const upstream = await fetch(coverUrl, {
          signal: AbortSignal.timeout(8000),
          headers: { Accept: 'image/*' }
        });
        if (!upstream.ok) {
          return sendJson(res, upstream.status === 404 ? 404 : 502, { error: 'Capa indisponível.' });
        }
        const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
        if (!contentType.startsWith('image/')) {
          return sendJson(res, 415, { error: 'Conteúdo retornado não é uma imagem.' });
        }
        const declaredLen = Number(upstream.headers.get('content-length') || 0);
        const maxBytes = 3 * 1024 * 1024;
        if (declaredLen > maxBytes) {
          return sendJson(res, 413, { error: 'Imagem muito grande.' });
        }
        const buffer = Buffer.from(await upstream.arrayBuffer());
        if (buffer.length > maxBytes) {
          return sendJson(res, 413, { error: 'Imagem muito grande.' });
        }
        res.writeHead(200, {
          'Content-Type': contentType.split(';')[0],
          'Cache-Control': 'public, max-age=86400',
          'Access-Control-Allow-Origin': '*'
        });
        res.end(buffer);
        return;
      } catch (error) {
        return sendJson(res, 502, { error: 'Não foi possível carregar a capa.' });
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
