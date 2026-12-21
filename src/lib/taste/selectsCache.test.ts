import { describe, expect, it } from 'vitest';
import {
  firstSentence,
  forgetSelectsCacheMemory,
  hitSelectsCache,
  readSelectsCache,
  resetSelectsCacheForTesting,
  selectsCacheFresh,
  selectsRefreshDelay,
  subscribeSelectsCache,
  writeSelectsCache,
} from './selectsCache';
import { nextTicketRolloverMs, preferNewerTrio, ticketDayKey } from './ticketDay';
import type { TastePick } from './types';

const picks: TastePick[] = [
  { movieId: 1538, title: 'Collateral', year: '2004', poster: 'x', whyMatch: 'You rated Heat a 5. Mann again.', confidence: 0.9 },
  { movieId: 11524, title: 'Thief', year: '1981', poster: 'y', whyMatch: 'Heat lineage.', confidence: 0.8 },
  { movieId: 8195, title: 'Ronin', year: '1998', poster: 'z', whyMatch: 'Crews.', confidence: 0.7 },
];

const frozen: TastePick[] = [
  { movieId: 1051, title: 'The French Connection', year: '1971', poster: 'f', whyMatch: 'Night-drive.', confidence: 0.9 },
  { movieId: 2, title: "All the President's Men", year: '1976', poster: 'a', whyMatch: 'Pressure.', confidence: 0.8 },
  { movieId: 3, title: 'Grand Prix', year: '1966', poster: 'g', whyMatch: 'Horsepower.', confidence: 0.7 },
];

function localMs(year: number, month: number, day: number, hour: number, minute = 0): number {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

describe('selects refresh', () => {
  it('arms once per cache stamp and waits until the next 6:00 AM', () => {
    const morning = localMs(2026, 12, 21, 7);
    expect(selectsRefreshDelay(null, morning, morning)).toBe(nextTicketRolloverMs(morning));
    expect(selectsRefreshDelay(morning, morning, morning + 1500)).toBeNull();
    expect(selectsRefreshDelay(null, undefined, morning)).toBeNull();
  });

  it('fires immediately when the cached stamp is a prior ticket day', () => {
    const yesterday = localMs(2026, 12, 20, 19);
    const thisMorning = localMs(2026, 12, 21, 7);
    expect(selectsRefreshDelay(null, yesterday, thisMorning)).toBe(0);
  });
});

describe('selectsCache ticket day', () => {
  it('is fresh for the current 6:00 AM ticket day and stale after rollover', () => {
    const evening = localMs(2026, 12, 21, 19);
    writeSelectsCache('u-day', picks, evening);
    forgetSelectsCacheMemory('u-day');
    const hit = readSelectsCache('u-day');
    expect(selectsCacheFresh(hit, localMs(2026, 12, 22, 5, 59))).toBe(true);
    expect(selectsCacheFresh(hit, localMs(2026, 12, 22, 6, 0))).toBe(false);
  });

  it('does not treat a stale Firestore snapshot as a cache hit', () => {
    const yesterday = localMs(2026, 12, 20, 19);
    const thisMorning = localMs(2026, 12, 21, 7);
    writeSelectsCache('u-stale', picks, yesterday);
    const miss = hitSelectsCache('u-stale', picks, yesterday, thisMorning);
    expect(miss).toBeNull();
  });

  it('never overwrites a newer local cache with an older Firestore trio', () => {
    const localAt = localMs(2026, 12, 20, 19);
    const frozenAt = localMs(2026, 12, 14, 10);
    const thisMorning = localMs(2026, 12, 21, 7);
    writeSelectsCache('u-newer', picks, localAt);
    const miss = hitSelectsCache('u-newer', frozen, frozenAt, thisMorning);
    expect(miss).toBeNull();
    expect(readSelectsCache('u-newer')?.picks.map((row) => row.title)).toEqual([
      'Collateral',
      'Thief',
      'Ronin',
    ]);
    expect(preferNewerTrio(readSelectsCache('u-newer'), frozen, frozenAt)[0]?.title).toBe('Collateral');
  });

  it('keeps a newer local same-day cache when Firestore lastPicksAt is older', () => {
    const newer = localMs(2026, 12, 21, 10);
    const older = localMs(2026, 12, 21, 8);
    writeSelectsCache('u-keep', picks, newer);
    const hit = hitSelectsCache('u-keep', frozen, older, newer);
    expect(hit?.picks[0]?.title).toBe('Collateral');
    expect(readSelectsCache('u-keep')?.picks.map((row) => row.title)).toEqual([
      'Collateral',
      'Thief',
      'Ronin',
    ]);
  });

  it('adopts a newer same-ticket-day Firestore trio after a swap on another device', () => {
    const morning = localMs(2026, 12, 21, 8);
    const swappedAt = localMs(2026, 12, 21, 9);
    writeSelectsCache('u-sync', picks, morning);
    const swapped: TastePick[] = [
      picks[0],
      { movieId: 4, title: 'Manhunter', year: '1986', poster: 'm', whyMatch: 'Next.', confidence: 0.9 },
      picks[2],
    ];
    const hit = hitSelectsCache('u-sync', swapped, swappedAt, swappedAt, ticketDayKey(swappedAt));
    expect(hit?.picks[1]?.title).toBe('Manhunter');
    forgetSelectsCacheMemory('u-sync');
    expect(readSelectsCache('u-sync')?.picks[1]?.title).toBe('Manhunter');
  });

  it('misses when snapshot lastPicksAt is null instead of restamping stale picks', () => {
    forgetSelectsCacheMemory('u2');
    const miss = hitSelectsCache('u2', picks, null);
    expect(miss).toBeNull();
    forgetSelectsCacheMemory('u2');
    expect(readSelectsCache('u2')).toBeNull();
  });

  it('heals a trio that an older build cached with the same film three times', () => {
    const collateral = picks[0];
    writeSelectsCache('u-dupe', [collateral, { ...collateral, whyMatch: 'Second copy.' }, picks[1]], 1000);
    forgetSelectsCacheMemory('u-dupe');

    const hit = readSelectsCache('u-dupe');
    expect(hit?.picks.map((p) => p.movieId)).toEqual([1538, 11524]);
    expect(hit?.at).toBe(1000);
  });

  it('isolates cache entries by UID', () => {
    writeSelectsCache('user-a', picks, 100);
    expect(readSelectsCache('user-b')).toBeNull();
  });

  it('reads and writes to localStorage when available', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => store.set(key, val),
      clear: () => store.clear(),
      removeItem: (key: string) => store.delete(key),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      length: 0,
    };
    (globalThis as unknown as { localStorage: Storage }).localStorage = mockStorage as unknown as Storage;
    try {
      resetSelectsCacheForTesting();
      writeSelectsCache('u-storage', picks, 500);
      forgetSelectsCacheMemory('u-storage');
      const retrieved = readSelectsCache('u-storage');
      expect(retrieved?.picks[0].title).toBe('Collateral');
      expect(store.has('selects:lastPicks:u-storage')).toBe(true);
    } finally {
      delete (globalThis as unknown as { localStorage?: Storage }).localStorage;
      resetSelectsCacheForTesting();
    }
  });
});

describe('selects cache listeners', () => {
  it('tells a mounted screen when a finished trio is stored', () => {
    resetSelectsCacheForTesting();
    const seen: string[] = [];
    const stop = subscribeSelectsCache((uid) => seen.push(uid));
    try {
      writeSelectsCache('viewer', picks, 50);
      expect(seen).toEqual(['viewer']);
      expect(readSelectsCache('viewer')?.picks).toHaveLength(3);
    } finally {
      stop();
    }
  });
});

describe('firstSentence', () => {
  it('keeps only the first sentence', () => {
    expect(firstSentence('You rated Heat a 5. Mann again at night.')).toBe('You rated Heat a 5.');
  });

  it('does not cut at honorifics or initials', () => {
    expect(firstSentence('If Dr. No already clicked, Heat is next. Ignore Se7en.')).toBe(
      'If Dr. No already clicked, Heat is next.',
    );
    expect(firstSentence('If L.A. Confidential already clicked, Heat is next. Ignore Se7en.')).toBe(
      'If L.A. Confidential already clicked, Heat is next.',
    );
  });
});
