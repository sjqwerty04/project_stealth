import { nextTicketRolloverMs, ticketDayKey } from './ticketDay';
import type { TastePick } from './types';

export type CachedSelects = {
  picks: TastePick[];
  at: number;
  dayKey?: string;
};

const memory = new Map<string, CachedSelects>();
const persist = new Map<string, string>();
const listeners = new Set<(uid: string) => void>();

function emitSelectsCache(uid: string) {
  for (const listener of [...listeners]) {
    try {
      listener(uid);
    } catch (err) {
      console.warn('selects cache listener failed:', err);
    }
  }
}

/** Fires after a finished trio is stored, including for a hook mounted after the request started. */
export function subscribeSelectsCache(listener: (uid: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function storageKey(uid: string) {
  return `selects:lastPicks:${uid}`;
}

function persistGet(uid: string): string | null {
  if (typeof localStorage !== 'undefined') {
    try {
      const val = localStorage.getItem(storageKey(uid));
      if (val) return val;
    } catch {
      // quota or private browsing
    }
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      const val = sessionStorage.getItem(storageKey(uid));
      if (val) return val;
    } catch {
      return persist.get(storageKey(uid)) ?? null;
    }
  }
  return persist.get(storageKey(uid)) ?? null;
}

function persistSet(uid: string, raw: string) {
  persist.set(storageKey(uid), raw);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(storageKey(uid), raw);
    } catch {
      // quota or private browsing
    }
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(storageKey(uid), raw);
    } catch {
      // quota
    }
  }
}

export function firstSentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const protectedText = trimmed.replace(
    /\b(?:Dr|Mr|Mrs|Ms|St|Jr|Sr|Vol|Pt|Prof|[A-Za-z])\./gi,
    (token) => `${token.slice(0, -1)}\0`,
  );
  const match = protectedText.match(/^.+?[.!?]+/);
  return (match ? match[0] : protectedText).replace(/\0/g, '.').trim();
}

function entryDayKey(entry: { at: number; dayKey?: string }): string {
  return entry.dayKey || ticketDayKey(entry.at);
}

/** Milliseconds until the next 6:00 AM local rollover. Zero if the cached stamp is already a prior ticket day. */
export function selectsRefreshDelay(
  armedAt: number | null,
  cachedAt: number | undefined,
  now: number,
): number | null {
  if (cachedAt == null || !Number.isFinite(cachedAt)) return null;
  if (armedAt === cachedAt) return null;
  if (ticketDayKey(cachedAt) !== ticketDayKey(now)) return 0;
  return nextTicketRolloverMs(now);
}

export function selectsCacheFresh(entry: CachedSelects | null, now = Date.now()): entry is CachedSelects {
  if (!entry?.picks?.length) return false;
  if (!Number.isFinite(entry.at) || entry.at <= 0) return false;
  return entryDayKey(entry) === ticketDayKey(now);
}

/** One film occupies one slot. A cache written by an older build can hold the same film more than once. */
export function uniqueByMovieId(picks: TastePick[]): TastePick[] {
  const seen = new Set<number>();
  const out: TastePick[] = [];
  for (const pick of picks) {
    if (seen.has(pick.movieId)) continue;
    seen.add(pick.movieId);
    out.push(pick);
  }
  return out;
}

export function readSelectsCache(uid: string): CachedSelects | null {
  const fromMem = memory.get(uid);
  if (fromMem?.picks.length) return fromMem;
  const raw = persistGet(uid);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CachedSelects;
    if (!Array.isArray(parsed?.picks) || !parsed.picks.length) return null;
    const healed: CachedSelects = {
      ...parsed,
      picks: uniqueByMovieId(parsed.picks),
      dayKey: parsed.dayKey || ticketDayKey(parsed.at),
    };
    memory.set(uid, healed);
    return healed;
  } catch {
    return null;
  }
}

export function writeSelectsCache(
  uid: string,
  picks: TastePick[],
  at = Date.now(),
  dayKey = ticketDayKey(at),
): CachedSelects {
  const entry: CachedSelects = { picks: uniqueByMovieId(picks), at, dayKey };
  memory.set(uid, entry);
  persistSet(uid, JSON.stringify(entry));
  emitSelectsCache(uid);
  return entry;
}

export function forgetSelectsCacheMemory(uid: string) {
  memory.delete(uid);
}

export function clearSelectsCache(uid: string) {
  memory.delete(uid);
  persist.delete(storageKey(uid));
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(storageKey(uid));
    } catch {
      // ignore
    }
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(storageKey(uid));
    } catch {
      // ignore
    }
  }
}

export function resetSelectsCacheForTesting() {
  memory.clear();
  persist.clear();
  listeners.clear();
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
  }
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.clear();
    } catch {
      // ignore
    }
  }
}

export function hitSelectsCache(
  uid: string,
  snapshotPicks: TastePick[],
  snapshotAt: number | null,
  now = Date.now(),
  snapshotDayKey?: string | null,
): CachedSelects | null {
  const cached = readSelectsCache(uid);
  const today = ticketDayKey(now);
  const snapDay = snapshotDayKey || (snapshotAt ? ticketDayKey(snapshotAt) : null);
  const snapFresh = Boolean(snapshotPicks.length && snapshotAt && snapDay === today);

  if (snapFresh && snapshotAt != null && (!cached?.at || snapshotAt > cached.at)) {
    return writeSelectsCache(uid, snapshotPicks, snapshotAt, snapDay ?? today);
  }
  if (selectsCacheFresh(cached, now)) return cached;
  return null;
}
