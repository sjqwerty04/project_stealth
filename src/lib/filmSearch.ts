import { apiUrl } from './apiBase';
import { FALLBACK_FILMS } from './fallbackCatalog';

export type FilmSearchResult = {
  id: number;
  title: string;
  year: string;
  posterPath: string | null;
  backdropPath: string | null;
  genres: string[];
  overview: string;
  popularity: number;
  voteAverage: number;
  voteCount: number;
  mediaType: 'movie' | 'tv';
};

export type SearchMode = 'standard' | 'ai-curated';

const TMDB_BASE = 'https://api.themoviedb.org/3';

const GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
};

function clientTmdbKey(): string {
  const key = (import.meta.env.VITE_TMDB_API_KEY as string | undefined) || '';
  return !key || key.includes('your_tmdb') ? '' : key;
}

/** Intent queries go to AI. Film titles — including 3+ word titles — stay on TMDB. */
export function classifySearchQuery(query: string): SearchMode {
  const intent = [
    /directed by/i,
    /starring/i,
    /movies? (?:with|featuring)/i,
    /films? (?:with|featuring)/i,
    /(?:movies?|films?)\s+like\b/i,
    /\blike\s+(?:the\s+)?(?:movie|film)\b/i,
    /(?:similar|comparable) to/i,
    /\bbest\s+(?:movies?|films?)\b/i,
    /(?:above|over|higher than)\s+\d/i,
  ];
  return intent.some((pattern) => pattern.test(query)) ? 'ai-curated' : 'standard';
}

export function matchRank(title: string, query: string): number {
  const titleLower = title.toLowerCase();
  const queryLower = query.toLowerCase().trim();
  const cleanTitle = titleLower.replace(/^(the|a|an)\s+/i, '');
  const queryWords = queryLower.split(/\s+/).filter(Boolean);

  if (titleLower === queryLower || cleanTitle === queryLower) return 0;
  if (titleLower.startsWith(queryLower) || cleanTitle.startsWith(queryLower)) return 1;

  for (const part of titleLower.split(/[:\-–—]/)) {
    const trimmedPart = part.trim();
    if (trimmedPart === queryLower || trimmedPart.startsWith(queryLower)) return 2;
  }

  if (queryWords.length > 1 && queryWords.every((word) => titleLower.includes(word) || cleanTitle.includes(word))) {
    return 3;
  }
  if (titleLower.includes(queryLower) || cleanTitle.includes(queryLower)) return 4;
  return 5;
}

export function rankFilmSearchResults<T extends { title: string; popularity: number; voteCount: number }>(
  items: T[],
  query: string,
): T[] {
  return [...items].sort((a, b) => {
    const aRank = matchRank(a.title, query);
    const bRank = matchRank(b.title, query);
    if (aRank !== bRank) return aRank - bRank;
    const scoreA = a.popularity * 0.7 + Math.log10((a.voteCount || 0) + 1) * 0.3;
    const scoreB = b.popularity * 0.7 + Math.log10((b.voteCount || 0) + 1) * 0.3;
    return scoreB - scoreA;
  });
}

type TmdbListPayload = { results?: unknown[] };

function genresFromIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return ids.map((id) => (typeof id === 'number' ? GENRE_MAP[id] : undefined)).filter((g): g is string => Boolean(g));
}

export function tmdbItemToResult(item: unknown, fallbackType: 'movie' | 'tv' = 'movie'): FilmSearchResult | null {
  const row = (item ?? {}) as Record<string, unknown>;
  const id = typeof row.id === 'number' ? row.id : Number(row.id);
  if (!Number.isFinite(id) || id <= 0) return null;
  const mediaType: 'movie' | 'tv' =
    row.media_type === 'tv' || (fallbackType === 'tv' && row.media_type !== 'movie') ? 'tv' : 'movie';
  const title =
    (typeof row.title === 'string' && row.title) ||
    (typeof row.name === 'string' && row.name) ||
    '';
  if (!title) return null;
  const date =
    (typeof row.release_date === 'string' && row.release_date) ||
    (typeof row.first_air_date === 'string' && row.first_air_date) ||
    '';
  return {
    id,
    title,
    year: date.slice(0, 4),
    posterPath: typeof row.poster_path === 'string' ? row.poster_path : null,
    backdropPath: typeof row.backdrop_path === 'string' ? row.backdrop_path : null,
    genres: genresFromIds(row.genre_ids),
    overview: typeof row.overview === 'string' ? row.overview : '',
    popularity: typeof row.popularity === 'number' ? row.popularity : 0,
    voteAverage: typeof row.vote_average === 'number' ? row.vote_average : 0,
    voteCount: typeof row.vote_count === 'number' ? row.vote_count : 0,
    mediaType,
  };
}

async function readJson(res: Response): Promise<TmdbListPayload> {
  const data = (await res.json()) as TmdbListPayload;
  return data && typeof data === 'object' ? data : { results: [] };
}

export async function fetchTmdbSearch(
  kind: 'movie' | 'tv' | 'multi',
  query: string,
  page: number,
  signal?: AbortSignal,
): Promise<TmdbListPayload> {
  const qs = new URLSearchParams({
    query,
    kind,
    page: String(page),
  });

  try {
    const proxied = await fetch(apiUrl(`/api/movie-lookup?${qs.toString()}`), { signal });
    if (proxied.ok) return readJson(proxied);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
  }

  const key = clientTmdbKey();
  if (!key) throw new Error('TMDB unavailable');

  const url = new URL(`${TMDB_BASE}/search/${kind}`);
  url.searchParams.set('api_key', key);
  url.searchParams.set('query', query);
  url.searchParams.set('language', 'en-US');
  url.searchParams.set('page', String(page));
  url.searchParams.set('include_adult', 'false');
  const direct = await fetch(url.toString(), { signal });
  if (!direct.ok) throw new Error(`TMDB ${direct.status}`);
  return readJson(direct);
}

function dedupeResults(items: FilmSearchResult[]): FilmSearchResult[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.mediaType}-${item.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function fallbackSearchResults(query: string): FilmSearchResult[] {
  const needle = query.trim().toLowerCase();
  const hits = FALLBACK_FILMS.filter((f) => f.title.toLowerCase().includes(needle));
  const source = hits.length ? hits : [];
  return source.map((f) => ({
    id: f.id,
    title: f.title,
    year: f.year,
    posterPath: f.posterPath,
    backdropPath: f.backdropPath ?? null,
    genres: [] as string[],
    overview: f.overview,
    popularity: 1,
    voteAverage: 0,
    voteCount: 0,
    mediaType: f.mediaType,
  }));
}

export async function searchFilms(query: string, signal?: AbortSignal): Promise<FilmSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const [movie1, movie2, tv] = await Promise.allSettled([
    fetchTmdbSearch('movie', trimmed, 1, signal),
    fetchTmdbSearch('movie', trimmed, 2, signal),
    fetchTmdbSearch('tv', trimmed, 1, signal),
  ]);

  const rejected = [movie1, movie2, tv].filter(
    (result): result is PromiseRejectedResult => result.status === 'rejected',
  );
  if (
    signal?.aborted ||
    rejected.some((result) => result.reason instanceof DOMException && result.reason.name === 'AbortError')
  ) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const movie1Ok = movie1.status === 'fulfilled';
  const tvOk = tv.status === 'fulfilled';
  if (!movie1Ok && !tvOk) {
    throw new Error('Search failed');
  }

  const movies = [
    ...((movie1Ok ? movie1.value.results : []) ?? []),
    ...((movie2.status === 'fulfilled' ? movie2.value.results : []) ?? []),
  ]
    .map((row) => tmdbItemToResult(row, 'movie'))
    .filter((row): row is FilmSearchResult => row !== null);

  const shows = ((tvOk ? tv.value.results : []) ?? [])
    .map((row) => tmdbItemToResult(row, 'tv'))
    .filter((row): row is FilmSearchResult => row !== null);

  return rankFilmSearchResults(dedupeResults([...movies, ...shows]), trimmed);
}

export async function hydrateTitle(
  title: string,
  year?: string,
  signal?: AbortSignal,
): Promise<FilmSearchResult | null> {
  const trySearch = async (withYear: boolean) => {
    const qs = new URLSearchParams({ query: title, kind: 'movie', page: '1' });
    if (withYear && year) qs.set('year', year);
    try {
      const proxied = await fetch(apiUrl(`/api/movie-lookup?${qs.toString()}`), { signal });
      if (proxied.ok) return readJson(proxied);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
    }
    const key = clientTmdbKey();
    if (!key) return { results: [] as unknown[] };
    const url = new URL(`${TMDB_BASE}/search/movie`);
    url.searchParams.set('api_key', key);
    url.searchParams.set('query', title);
    url.searchParams.set('language', 'en-US');
    if (withYear && year) url.searchParams.set('year', year);
    const res = await fetch(url.toString(), { signal });
    return res.ok ? readJson(res) : { results: [] };
  };

  let data = year ? await trySearch(true) : { results: [] as unknown[] };
  if (!data.results?.length) data = await trySearch(false);
  const hit = (data.results ?? []).map((row) => tmdbItemToResult(row, 'movie')).find(Boolean);
  return hit ?? null;
}

export function mergeSearchResults(
  primary: FilmSearchResult[],
  extra: FilmSearchResult[],
  query: string,
): FilmSearchResult[] {
  return rankFilmSearchResults(dedupeResults([...primary, ...extra]), query);
}

export function withTimeout<T>(promise: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    promise.then(
      (value) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}
