export const IOS_API_BASE = 'https://selects-film.vercel.app';

/** Values Vite inlines for `vite build --mode ios`. The TMDB and OMDB keys stay empty. */
export function iosDefines(): Record<string, string> {
  return {
    'import.meta.env.VITE_API_BASE': JSON.stringify(IOS_API_BASE),
    'import.meta.env.VITE_TMDB_API_KEY': JSON.stringify(''),
    'import.meta.env.VITE_OMDB_API_KEY': JSON.stringify(''),
  };
}
