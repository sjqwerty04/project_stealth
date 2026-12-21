import { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { recordTasteEvent } from '../../lib/taste';
import { oklabCentroid, samplePosterColours } from '../../lib/onboarding/colour';
import { computeTasteStats, loadStatsInput, posterUrlsFor } from '../../lib/onboarding/stats';
import { parseSelectsProfile, templateProfile, type SelectsProfile, type TasteStats } from '../../lib/onboarding/profile';
import type { OnboardingAction, OnboardingState } from '../../lib/onboarding/state';
import { apiUrl } from '../../lib/apiBase';

export const READING_MIN_MS = 2500;
export const READING_MAX_MS = 12000;

export type ReadingProgress = { count: number; sampled: number; total: number; colours: string[] };

async function fetchProfile(stats: TasteStats, picks: { positive: string[]; negative: string[]; axes: string[] }, signal: AbortSignal) {
  const res = await fetch(apiUrl('/api/selects-profile'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stats, picks }),
    signal,
  });
  if (!res.ok) throw new Error(`selects-profile ${res.status}`);
  const data = (await res.json()) as { profile?: unknown };
  return parseSelectsProfile(data.profile);
}

/**
 * Drives the Reading screen. Samples poster colours, computes stats, asks Grok for the reads,
 * then advances once both the work and the minimum dwell are done. Never blocks past READING_MAX_MS.
 */
export function useReading(state: OnboardingState, dispatch: (a: OnboardingAction) => void, uid: string | null) {
  const [progress, setProgress] = useState<ReadingProgress>({ count: 0, sampled: 0, total: 0, colours: [] });
  const started = useRef(false);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);
  const run = useRef<{ controller: AbortController; cancel: () => void } | null>(null);
  const { step } = state;

  // Only unmount cancels the pipeline. Leaving the Reading step must not, or a slow read is lost.
  // Reset started so StrictMode's remount (cleanup then setup on the same instance) can run again.
  useEffect(
    () => () => {
      started.current = false;
      run.current?.cancel();
    },
    [],
  );

  useEffect(() => {
    if (step !== 'reading' || !uid || started.current) return;
    started.current = true;
    const state = latest.current;
    const controller = new AbortController();
    const startedAt = Date.now();
    let cancelled = false;
    let settled = false;
    run.current = {
      controller,
      cancel: () => {
        cancelled = true;
        controller.abort();
      },
    };

    const picks = {
      positive: state.positive.map((f) => f.title),
      negative: state.negative.map((f) => f.title),
      axes: state.axes,
    };
    const sources = (Object.keys(state.imports) as (keyof typeof state.imports)[]).filter(
      (k) => state.imports[k].status === 'done',
    );

    const persist = async (stats: TasteStats, profile: SelectsProfile, source: 'grok' | 'template') => {
      // Firestore refuses nested arrays, so the [label, count] pairs become objects on the way in.
      const pairs = (rows: [string, number][]) => rows.map(([label, count]) => ({ label, count }));
      const storable = { ...stats, topDecades: pairs(stats.topDecades), topPeople: pairs(stats.topPeople), topGenres: pairs(stats.topGenres) };
      try {
        await setDoc(
          doc(db, 'users', uid, 'profile_data', 'selects_profile'),
          { stats: storable, profile, source, createdAt: serverTimestamp(), version: 1 },
          { merge: true },
        );
        await recordTasteEvent(uid, { type: 'identity', personaLine: profile.read });
      } catch (e) {
        console.error('Failed to persist selects profile:', e);
      }
    };

    const settle = (stats: TasteStats, profile: SelectsProfile, source: 'grok' | 'template') => {
      if (settled || cancelled) return;
      settled = true;
      dispatch({ type: 'statsReady', stats });
      dispatch({ type: 'profileReady', profile });
      void persist(stats, profile, source);
      const wait = Math.max(0, READING_MIN_MS - (Date.now() - startedAt));
      setTimeout(() => {
        if (!cancelled) dispatch({ type: 'goto', step: 'negativeProfile' });
      }, wait);
    };

    const emptyInput = { films: [], nights: [], positive: state.positive, negative: state.negative, axes: state.axes, sources, uid };

    (async () => {
      let input = emptyInput as Awaited<ReturnType<typeof loadStatsInput>>;
      try {
        input = await loadStatsInput(uid, { positive: state.positive, negative: state.negative, axes: state.axes, sources });
      } catch (e) {
        console.error('Reading could not load the library:', e);
      }
      if (cancelled) return;

      // Grok gets the numbers now. The colour arrives later and is rendered by the client, never quoted by the model.
      const early = computeTasteStats(input, '', 0);
      const profilePromise = fetchProfile(early, picks, controller.signal).catch(() => null);

      const posters = posterUrlsFor(input);
      const total = Math.min(posters.length, 60);
      setProgress({ count: input.films.filter((f) => f.watched).length, sampled: 0, total, colours: [] });
      let colours: string[] = [];
      try {
        colours = await samplePosterColours(posters, {
          onProgress: (done) => {
            if (!cancelled) setProgress((p) => ({ ...p, sampled: done }));
          },
        });
      } catch (e) {
        console.error('Poster sampling failed:', e);
      }
      if (cancelled) return;
      setProgress((p) => ({ ...p, colours }));
      const stats: TasteStats = computeTasteStats(input, oklabCentroid(colours), colours.length);
      const fallback = templateProfile(stats);

      const remaining = Math.max(0, READING_MAX_MS - (Date.now() - startedAt));
      const profile = await Promise.race([
        profilePromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), remaining)),
      ]);
      if (profile) {
        settle(stats, profile, 'grok');
        return;
      }
      // The deadline passed. Show the template now and let the model's read replace it when it lands.
      settle(stats, fallback, 'template');
      const late = await profilePromise;
      if (late && !cancelled) {
        dispatch({ type: 'profileReady', profile: late });
        void persist(stats, late, 'grok');
      }
    })();

  }, [step, uid, dispatch]);

  return progress;
}
