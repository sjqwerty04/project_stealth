import { describe, expect, it } from 'vitest';
import { pathFromSelectsUrl } from './NativeShell';

describe('pathFromSelectsUrl', () => {
  it('turns a selects link into an in-app path', () => {
    expect(pathFromSelectsUrl('selects://movie/155')).toBe('/movie/155');
    expect(pathFromSelectsUrl('selects://join')).toBe('/join');
    expect(pathFromSelectsUrl('selects://call/index.html')).toBe('/call/index.html');
    expect(pathFromSelectsUrl('https://selects-film.vercel.app/app')).toBeNull();
  });
});