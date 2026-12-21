import { apiUrl } from './apiBase';

export function clientTmdbKey(): string {
  const key = (import.meta.env.VITE_TMDB_API_KEY as string | undefined) || '';
  return !key || key.includes('your_tmdb') ? '' : key;
}

export function clientOmdbKey(): string {
  const key = (import.meta.env.VITE_OMDB_API_KEY as string | undefined) || '';
  return !key || key === 'placeholder_get_from_omdbapi_com' ? '' : key;
}

/** Direct TMDB when the website build has a key. The iOS build, with no key, uses movie-lookup. */
export function tmdbUrl(path: string, params: Record<string, string> = {}): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  const key = clientTmdbKey();
  if (key) {
    const url = new URL(`https://api.themoviedb.org/3${clean}`);
    url.searchParams.set('api_key', key);
    for (const [name, value] of Object.entries(params)) {
      if (value) url.searchParams.set(name, value);
    }
    return url.toString();
  }
  const extra = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value) extra.set(name, value);
  }
  const tail = extra.toString();
  return apiUrl(`/api/movie-lookup?tmdb=${clean}${tail ? `&${tail}` : ''}`);
}

export function omdbUrl(imdbId: string): string {
  const key = clientOmdbKey();
  if (key) return `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(key)}`;
  return apiUrl(`/api/movie-lookup?omdb=${encodeURIComponent(imdbId)}`);
}
