import { describe, expect, it } from 'vitest';
import { joinApi } from './apiBase';

describe('joinApi', () => {
  it('keeps a relative path when the base is empty', () => {
    expect(joinApi('', '/api/llm')).toBe('/api/llm');
    expect(joinApi('', 'api/llm')).toBe('/api/llm');
  });

  it('prefixes an absolute origin and drops a trailing slash', () => {
    expect(joinApi('https://selects-film.vercel.app/', '/api/movie-clip')).toBe(
      'https://selects-film.vercel.app/api/movie-clip',
    );
  });
});
