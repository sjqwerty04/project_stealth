import type { VercelRequest, VercelResponse } from '@vercel/node';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const KINDS = new Set(['movie', 'tv', 'multi']);

function tmdbKey(): string {
  return process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY || '';
}

async function tmdbFetch(url: string, attempt = 0): Promise<Response> {
  const res = await fetch(url);
  if (res.status === 429 && attempt < 2) {
    const retryAfter = Number(res.headers.get('retry-after'));
    const waitMs = Number.isFinite(retryAfter) ? Math.min(retryAfter * 1000, 2000) : 400 * (attempt + 1);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    return tmdbFetch(url, attempt + 1);
  }
  return res;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const query = typeof req.query.query === 'string' ? req.query.query.trim() : '';
  const kindRaw = typeof req.query.kind === 'string' ? req.query.kind.trim() : 'movie';
  const kind = KINDS.has(kindRaw) ? kindRaw : 'movie';
  const page = Math.min(Math.max(Number(req.query.page) || 1, 1), 5);
  const year = typeof req.query.year === 'string' ? req.query.year.trim() : '';
  const key = tmdbKey();

  if (!query) return res.status(400).json({ error: 'query is required', results: [] });
  if (!key || key.includes('your_tmdb')) {
    return res.status(503).json({ error: 'unavailable', results: [] });
  }

  try {
    const url = new URL(`${TMDB_BASE}/search/${kind}`);
    url.searchParams.set('api_key', key);
    url.searchParams.set('query', query);
    url.searchParams.set('language', 'en-US');
    url.searchParams.set('page', String(page));
    url.searchParams.set('include_adult', 'false');
    if (year) url.searchParams.set('year', year);

    const found = await tmdbFetch(url.toString());
    if (!found.ok) {
      return res.status(found.status).json({ error: 'tmdb', results: [] });
    }
    const data = (await found.json()) as { results?: unknown[]; total_results?: number; total_pages?: number };
    return res.status(200).json({
      results: Array.isArray(data.results) ? data.results : [],
      total_results: data.total_results ?? 0,
      total_pages: data.total_pages ?? 0,
    });
  } catch (err) {
    console.error('tmdb-search failed:', err);
    return res.status(502).json({ error: 'failed', results: [] });
  }
}
