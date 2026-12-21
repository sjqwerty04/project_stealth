import { describe, expect, it } from 'vitest';
import { IOS_API_BASE, iosDefines } from './iosBuild';

describe('iosDefines', () => {
  it('points the app at the Vercel origin and leaves the client API keys empty', () => {
    const defines = iosDefines();
    expect(JSON.parse(defines['import.meta.env.VITE_API_BASE'])).toBe(IOS_API_BASE);
    expect(JSON.parse(defines['import.meta.env.VITE_TMDB_API_KEY'])).toBe('');
    expect(JSON.parse(defines['import.meta.env.VITE_OMDB_API_KEY'])).toBe('');
  });
});
