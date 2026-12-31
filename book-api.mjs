// Rotas /api/book-search e /api/book-cover, usadas pelo server.mjs e pelas funções da Vercel (pasta api/).
import { safeCoverUrl, searchBookMetadata } from './book-catalog.mjs';

const MAX_COVER_BYTES = 3 * 1024 * 1024;

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    // Os apps de Windows e Android abrem o GitHub Pages e consultam este servidor de fora.
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(payload));
}

const queryParam = (req, name) => new URL(req.url || '/', 'http://localhost').searchParams.get(name) || '';

export async function handleBookSearch(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  const query = queryParam(req, 'q').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (query.length < 2 || query.length > 120) {
    return sendJson(res, 400, { error: 'Informe entre 2 e 120 caracteres para pesquisar.' });
  }
  try {
    const googleApiKey = (process.env.GOOGLE_BOOKS_API_KEY || '').trim();
    return sendJson(res, 200, await searchBookMetadata(query, { googleApiKey }));
  } catch (error) {
    console.error('book-search error:', error?.message || error);
    return sendJson(res, 502, { error: 'Não foi possível consultar o catálogo de livros agora. Tente novamente ou preencha manualmente.' });
  }
}

export async function handleBookCover(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  const coverUrl = safeCoverUrl(queryParam(req, 'url'));
  if (!coverUrl) return sendJson(res, 400, { error: 'URL de capa inválida ou não permitida.' });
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
    if (Number(upstream.headers.get('content-length') || 0) > MAX_COVER_BYTES) {
      return sendJson(res, 413, { error: 'Imagem muito grande.' });
    }
    const buffer = Buffer.from(await upstream.arrayBuffer());
    if (buffer.length > MAX_COVER_BYTES) return sendJson(res, 413, { error: 'Imagem muito grande.' });
    res.writeHead(200, {
      'Content-Type': contentType.split(';')[0],
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(buffer);
  } catch {
    return sendJson(res, 502, { error: 'Não foi possível carregar a capa.' });
  }
}
