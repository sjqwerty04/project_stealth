import { describe, expect, it } from 'vitest';
import { tmdbProxyPath } from './tmdbAllow';

describe('tmdbProxyPath', () => {
  it('allows the film, person, search, and trending paths the app already requests', () => {
    expect(tmdbProxyPath('/movie/155')).toBe('/movie/155');
    expect(tmdbProxyPath('/movie/155/watch/providers')).toBe('/movie/155/watch/providers');
    expect(tmdbProxyPath('/tv/1396/credits')).toBe('/tv/1396/credits');
    expect(tmdbProxyPath('/person/287/movie_credits')).toBe('/person/287/movie_credits');
    expect(tmdbProxyPath('/search/multi')).toBe('/search/multi');
    expect(tmdbProxyPath('/trending/all/week')).toBe('/trending/all/week');
    expect(tmdbProxyPath('/find/tt0137523')).toBe('/find/tt0137523');
  });

  it('rejects unknown paths and traversal', () => {
    expect(tmdbProxyPath('/account/1')).toBeNull();
    expect(tmdbProxyPath('/movie/155/account_states')).toBeNull();
    expect(tmdbProxyPath('../movie/1')).toBeNull();
    expect(tmdbProxyPath('/movie/155/../account')).toBeNull();
    expect(tmdbProxyPath('movie/155')).toBeNull();
  });
});
