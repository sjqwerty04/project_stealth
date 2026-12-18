import { useState, useCallback, useRef } from 'react';
import { callLlm } from '../lib/llm';
import { useAuth } from './useAuth';
import { getTaste } from '../lib/taste';
import { loadSkill } from '../lib/skills';
import {
  classifySearchQuery,
  fallbackSearchResults,
  hydrateTitle,
  mergeSearchResults,
  searchFilms,
  withTimeout,
  type FilmSearchResult,
  type SearchMode,
} from '../lib/filmSearch';
import { omitExcluded, watchedExclusionPrompt, type SelectExclusion } from './selectExclusions';
import { useWatchedExclusions } from './useWatchedExclusions';

export type SearchResult = FilmSearchResult;

export type VibeList = {
  title: string;
  description: string;
  movies: SearchResult[];
};

export type SearchMetadata = {
  mode: SearchMode;
  label?: string;
};

const AI_SEARCH_TIMEOUT_MS = 8000;

const fetchUserContext = async (userId: string): Promise<string> => {
  try {
    const snapshot = await getTaste(userId);
    return snapshot.generated.compactForChat || snapshot.context.preferences.join('; ');
  } catch (err) {
    console.error('Failed to fetch user context:', err);
    return '';
  }
};

export function useMovieSearch() {
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchMetadata, setSearchMetadata] = useState<SearchMetadata>({ mode: 'standard' });
  const [vibeList, setVibeList] = useState<VibeList | null>(null);
  const [isLoadingVibe, setIsLoadingVibe] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const { user } = useAuth();
  const { excluded } = useWatchedExclusions();
  const excludedRef = useRef<SelectExclusion[]>(excluded);
  excludedRef.current = excluded;

  const generateVibeList = useCallback(async (query: string, genreHint: string) => {
    if (!user?.uid) return;

    setIsLoadingVibe(true);

    try {
      const taste = await fetchUserContext(user.uid);
      const contextString = taste ? `\nViewer taste: ${taste}` : '';
      const watchedBlock = watchedExclusionPrompt(excludedRef.current);
      const vibePrompt = `<task>
Create a personalized movie recommendation list based on the user's search query and their viewing history.
Query: "${query}"
Genre hint: "${genreHint}"${contextString}
${watchedBlock ? `\nAlready watched, do not recommend:\n${watchedBlock}` : ''}

Generate a catchy list title and 6-8 movie recommendations tailored to this user's tastes.
</task>

<rules>
- Make the list title punchy and personalized (e.g., "Gritty Crime for the Heat Lover")
- Include a brief description of the vibe/theme
- Recommend diverse but thematically connected films
- Consider the user's viewing history when available
- Output ONLY valid JSON, no markdown
</rules>

<output_format>
{
  "title": "List Title",
  "description": "Brief description of the vibe",
  "movies": [
    {"title": "Movie Title", "year": "2020"},
    {"title": "Another Movie", "year": "2015"}
  ]
}
</output_format>`;

      const aiResponse = await withTimeout(
        callLlm(vibePrompt, 'You are a film curator creating personalized movie lists.'),
        AI_SEARCH_TIMEOUT_MS,
      );

      if (aiResponse) {
        try {
          const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const vibeData: { title: string; description: string; movies: { title: string; year: string }[] } =
              JSON.parse(jsonMatch[0]);
            const hydratedMovies = await Promise.all(
              vibeData.movies.map((m) => hydrateTitle(m.title, m.year).catch(() => null)),
            );
            const validMovies = omitExcluded(
              hydratedMovies.filter((m): m is SearchResult => m !== null),
              excludedRef.current,
            );

            if (validMovies.length > 0) {
              setVibeList({
                title: vibeData.title,
                description: vibeData.description,
                movies: validMovies,
              });
            }
          }
        } catch (err) {
          console.error('Failed to parse vibe response:', err);
        }
      }
    } catch (err) {
      console.error('Failed to generate vibe list:', err);
    } finally {
      setIsLoadingVibe(false);
    }
  }, [user?.uid]);

  const searchMovies = useCallback(async (query: string): Promise<SearchResult[]> => {
    const trimmedQuery = query.trim();

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    if (!trimmedQuery) {
      setResults([]);
      setVibeList(null);
      setSearchMetadata({ mode: 'standard' });
      setIsSearching(false);
      setError(null);
      return [];
    }

    setIsSearching(true);
    setError(null);
    setVibeList(null);

    try {
      const tmdbResults = await searchFilms(trimmedQuery, signal);
      if (signal.aborted) return [];

      setResults(tmdbResults);
      setSearchMetadata({ mode: 'standard' });
      setIsSearching(false);

      const mode = classifySearchQuery(trimmedQuery);
      if (mode !== 'ai-curated') {
        return tmdbResults;
      }

      setSearchMetadata({ mode: 'ai-curated', label: 'AI-curated results' });
      if (user?.uid) {
        void generateVibeList(trimmedQuery, '');
      }

      try {
        const snapshot = user?.uid ? await getTaste(user.uid).catch(() => null) : null;
        const tasteBlock = snapshot?.generated.compactForChat
          ? `\n<user_taste>\n${snapshot.generated.compactForChat}\n</user_taste>`
          : '';
        const watchedBlock = watchedExclusionPrompt(excludedRef.current);
        const aiPrompt = `${loadSkill('search-intent')}

<task>
The user is searching for movies with this query: "${trimmedQuery}"
Interpret their intent and recommend 8-10 highly relevant movies.
</task>
${tasteBlock}
${watchedBlock ? `\n<already_watched>\n${watchedBlock}</already_watched>\n` : ''}

<output_format>
[
  {"title": "Movie Title", "year": "2024"}
]
</output_format>`;

        const aiResponse = await withTimeout(
          callLlm(aiPrompt, loadSkill('search-intent') || 'You are a film expert helping users discover movies.'),
          AI_SEARCH_TIMEOUT_MS,
          signal,
        );
        if (signal.aborted) return tmdbResults;
        if (!aiResponse) return tmdbResults;

        const jsonMatch = aiResponse.match(/\[[\s\S]*\]/);
        if (!jsonMatch) return tmdbResults;

        const movieTitles: { title: string; year: string }[] = JSON.parse(jsonMatch[0]);
        const hydrated = await Promise.all(
          movieTitles.map((m) => hydrateTitle(m.title, m.year, signal).catch(() => null)),
        );
        if (signal.aborted) return tmdbResults;

        const aiFilms = omitExcluded(
          hydrated.filter((m): m is SearchResult => m !== null),
          excludedRef.current,
        );
        const merged = mergeSearchResults(tmdbResults, aiFilms, trimmedQuery);
        setResults(merged);
        return merged;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return tmdbResults;
        console.error('AI search supplement failed:', err);
        return tmdbResults;
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return [];
      }
      console.error('Search failed:', err);
      const local = fallbackSearchResults(trimmedQuery);
      setResults(local);
      setError(local.length ? null : 'Unable to reach film search right now. Try again.');
      setSearchMetadata({ mode: 'standard' });
      return local;
    } finally {
      setIsSearching(false);
    }
  }, [generateVibeList, user?.uid]);

  const clearResults = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setResults([]);
    setError(null);
    setVibeList(null);
    setSearchMetadata({ mode: 'standard' });
    setIsSearching(false);
  }, []);

  return {
    results,
    isSearching,
    error,
    searchMetadata,
    vibeList,
    isLoadingVibe,
    searchMovies,
    clearResults,
  };
}
