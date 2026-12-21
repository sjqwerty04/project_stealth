import {
  RECENT_SHOWN_LIMIT,
  SHOWN_COOLDOWN_MS,
  TICKET_DAY_ROLLOVER_HOUR,
  type ShownPick,
  type TastePick,
} from './types';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** `yyyy-MM-dd` of `now - 6 hours` in local time. 5:59 AM stays on the prior ticket day; 6:00 AM rolls over. */
export function ticketDayKey(now: number | Date = Date.now()): string {
  const date = new Date(now);
  date.setHours(date.getHours() - TICKET_DAY_ROLLOVER_HOUR);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Milliseconds until the next local 6:00 AM. Zero if `now` is exactly on the rollover. */
export function nextTicketRolloverMs(now: number = Date.now()): number {
  const date = new Date(now);
  const rollover = new Date(date);
  rollover.setHours(TICKET_DAY_ROLLOVER_HOUR, 0, 0, 0);
  if (now >= rollover.getTime()) {
    rollover.setDate(rollover.getDate() + 1);
  }
  return Math.max(0, rollover.getTime() - now);
}

export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (nested === undefined) continue;
      out[key] = stripUndefined(nested);
    }
    return out as T;
  }
  return value;
}

export function sanitizeTastePick(pick: TastePick): TastePick {
  const next: TastePick = {
    movieId: pick.movieId,
    title: pick.title,
    year: pick.year ?? '',
    poster: pick.poster ?? '',
    whyMatch: pick.whyMatch ?? '',
    confidence: typeof pick.confidence === 'number' ? pick.confidence : 1,
  };
  if (pick.backdrop) next.backdrop = pick.backdrop;
  if (pick.runtime) next.runtime = pick.runtime;
  if (pick.mediaType === 'tv' || pick.mediaType === 'movie') next.mediaType = pick.mediaType;
  return next;
}

export function shownWithinCooldown(shown: readonly ShownPick[], now: number): ShownPick[] {
  return shown.filter((row) => Number.isFinite(row.shownAt) && now - row.shownAt < SHOWN_COOLDOWN_MS);
}

/**
 * Stamp newly appearing ticket films. Films that stay in the trio keep their original shownAt
 * so a swap does not extend the other two slots' 7-day cooldown.
 */
export function mergeRecentShown(
  existing: readonly ShownPick[],
  nextPicks: readonly TastePick[],
  shownAt: number,
  previousLastPicks: readonly TastePick[] = [],
): ShownPick[] {
  const previousIds = new Set(previousLastPicks.map((pick) => pick.movieId));
  const byId = new Map<number, ShownPick>();
  for (const row of existing) {
    if (!Number.isFinite(row.movieId) || !row.title) continue;
    byId.set(row.movieId, { movieId: row.movieId, title: row.title, shownAt: row.shownAt });
  }
  for (const pick of nextPicks) {
    const held = previousIds.has(pick.movieId) && byId.has(pick.movieId);
    if (held) continue;
    byId.set(pick.movieId, { movieId: pick.movieId, title: pick.title, shownAt });
  }
  return [...byId.values()]
    .filter((row) => shownAt - row.shownAt < SHOWN_COOLDOWN_MS)
    .sort((a, b) => b.shownAt - a.shownAt)
    .slice(0, RECENT_SHOWN_LIMIT);
}

/** Newer timestamp wins. Never fall back to an older frozen Firestore trio. */
export function preferNewerTrio(
  cached: { picks: TastePick[]; at: number } | null | undefined,
  snapshotPicks: readonly TastePick[],
  snapshotAt: number | null,
): TastePick[] {
  const cachePicks = cached?.picks.length ? cached : null;
  const snapOk = snapshotPicks.length > 0 && snapshotAt != null && Number.isFinite(snapshotAt);
  if (cachePicks && snapOk) {
    return snapshotAt > cachePicks.at ? [...snapshotPicks] : cachePicks.picks;
  }
  if (cachePicks) return cachePicks.picks;
  if (snapOk) return [...snapshotPicks];
  return [];
}
