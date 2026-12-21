const PATH =
  /^\/(?:trending\/(?:movie|all)\/week|movie\/popular|search\/(?:movie|tv|multi)|find\/[A-Za-z0-9]+|movie\/\d+(?:\/(?:credits|videos|images|recommendations|similar|external_ids|watch\/providers))?|tv\/\d+(?:\/(?:credits|videos|images|external_ids|watch\/providers))?|person\/\d+(?:\/movie_credits)?)$/;

/** Returns the TMDB path the proxy may fetch, or null when the path is not one the app already uses. */
export function tmdbProxyPath(raw: string): string | null {
  const path = raw.split('?')[0];
  if (!path.startsWith('/') || path.includes('..') || path.includes('//')) return null;
  return PATH.test(path) ? path : null;
}

export const TMDB_FORWARD_PARAMS = [
  'language',
  'page',
  'region',
  'append_to_response',
  'include_image_language',
  'include_adult',
  'query',
  'year',
  'external_source',
] as const;
