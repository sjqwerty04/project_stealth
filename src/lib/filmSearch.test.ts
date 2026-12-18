import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  classifySearchQuery,
  matchRank,
  mergeSearchResults,
  rankFilmSearchResults,
  searchFilms,
  tmdbItemToResult,
  type FilmSearchResult,
} from './filmSearch';

function film(partial: Partial<FilmSearchResult> & Pick<FilmSearchResult, 'id' | 'title'>): FilmSearchResult {
  return {
    year: '2026',
    posterPath: '/x.jpg',
    backdropPath: null,
    genres: [],
    overview: '',
    popularity: 1,
    voteAverage: 0,
    voteCount: 0,
    mediaType: 'movie',
    ...partial,
  };
}

describe('classifySearchQuery', () => {
  it('keeps film titles on TMDB, including 3+ word titles', () => {
    expect(classifySearchQuery('Avengers: Doomsday')).toBe('standard');
    expect(classifySearchQuery('Avengers : Doomsday')).toBe('standard');
    expect(classifySearchQuery('Avengers: Doomsday 2026')).toBe('standard');
    expect(classifySearchQuery('The Dark Knight')).toBe('standard');
    expect(classifySearchQuery('No Country for Old Men')).toBe('standard');
    expect(classifySearchQuery('Spider-Man: Across the Spider-Verse')).toBe('standard');
    expect(classifySearchQuery('Best in Show')).toBe('standard');
    expect(classifySearchQuery('Heat')).toBe('standard');
  });

  it('routes explicit intent queries to AI', () => {
    expect(classifySearchQuery('movies like Heat')).toBe('ai-curated');
    expect(classifySearchQuery('films like The Dark Knight')).toBe('ai-curated');
    expect(classifySearchQuery('directed by Christopher Nolan')).toBe('ai-curated');
    expect(classifySearchQuery('movies with Tom Cruise')).toBe('ai-curated');
    expect(classifySearchQuery('similar to Heat')).toBe('ai-curated');
    expect(classifySearchQuery('best movies')).toBe('ai-curated');
  });
});

describe('rankFilmSearchResults', () => {
  it('puts an exact Avengers: Doomsday hit above other Avengers films', () => {
    const ranked = rankFilmSearchResults(
      [
        film({ id: 24428, title: 'The Avengers', popularity: 65, voteCount: 40000, year: '2012' }),
        film({ id: 1003596, title: 'Avengers: Doomsday', popularity: 1623, voteCount: 400, year: '2026' }),
        film({ id: 299534, title: 'Avengers: Endgame', popularity: 58, voteCount: 29000, year: '2019' }),
      ],
      'Avengers: Doomsday',
    );
    expect(ranked[0].id).toBe(1003596);
    expect(matchRank('Avengers: Doomsday', 'Avengers: Doomsday')).toBe(0);
  });

  it('still surfaces Doomsday when the query omits the colon', () => {
    const ranked = rankFilmSearchResults(
      [
        film({ id: 24428, title: 'The Avengers', popularity: 65, voteCount: 40000 }),
        film({ id: 1003596, title: 'Avengers: Doomsday', popularity: 10, voteCount: 0 }),
      ],
      'Avengers Doomsday',
    );
    expect(ranked[0].id).toBe(1003596);
  });
});

describe('mergeSearchResults', () => {
  it('does not let AI MCU suggestions bury the title the user typed', () => {
    const tmdb = [film({ id: 1003596, title: 'Avengers: Doomsday', popularity: 50, voteCount: 10 })];
    const ai = [
      film({ id: 24428, title: 'The Avengers', popularity: 90, voteCount: 40000, year: '2012' }),
      film({ id: 299534, title: 'Avengers: Endgame', popularity: 80, voteCount: 29000, year: '2019' }),
    ];
    const merged = mergeSearchResults(tmdb, ai, 'Avengers: Doomsday');
    expect(merged[0].id).toBe(1003596);
    expect(merged.map((row) => row.id)).toContain(24428);
  });
});

describe('tmdbItemToResult', () => {
  it('maps a TMDB movie hit', () => {
    const mapped = tmdbItemToResult({
      id: 1003596,
      title: 'Avengers: Doomsday',
      release_date: '2026-12-16',
      poster_path: '/doomsday.jpg',
      popularity: 1623,
      vote_count: 400,
      genre_ids: [28, 12, 878],
    });
    expect(mapped).toMatchObject({
      id: 1003596,
      title: 'Avengers: Doomsday',
      year: '2026',
      mediaType: 'movie',
      genres: ['Action', 'Adventure', 'Sci-Fi'],
    });
  });
});

describe('searchFilms', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns ranked TMDB hits when the proxy succeeds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/movie-lookup') && url.includes('kind=movie') && url.includes('page=1')) {
          return {
            ok: true,
            json: async () => ({
              results: [
                { id: 24428, title: 'The Avengers', release_date: '2012-04-25', popularity: 65, vote_count: 40000 },
                { id: 1003596, title: 'Avengers: Doomsday', release_date: '2026-12-16', popularity: 1623, vote_count: 400 },
              ],
            }),
          };
        }
        if (url.includes('/api/movie-lookup')) {
          return { ok: true, json: async () => ({ results: [] }) };
        }
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

    const results = await searchFilms('Avengers: Doomsday');
    expect(results[0]).toMatchObject({ id: 1003596, title: 'Avengers: Doomsday' });
  });

  it('falls back to direct TMDB when the proxy is missing', async () => {
    vi.stubEnv('VITE_TMDB_API_KEY', 'test-tmdb-key');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/movie-lookup')) {
          return { ok: false, status: 404, json: async () => ({ error: 'not found' }) };
        }
        if (url.includes('api.themoviedb.org/3/search/movie') && url.includes('page=1')) {
          return {
            ok: true,
            json: async () => ({
              results: [{ id: 1003596, title: 'Avengers: Doomsday', release_date: '2026-12-16', popularity: 10, vote_count: 1 }],
            }),
          };
        }
        if (url.includes('api.themoviedb.org')) {
          return { ok: true, json: async () => ({ results: [] }) };
        }
        throw new Error(`unexpected fetch ${url}`);
      }),
    );

    const results = await searchFilms('Avengers: Doomsday');
    expect(results[0]?.id).toBe(1003596);
  });
});
