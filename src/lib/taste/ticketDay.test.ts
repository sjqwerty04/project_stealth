import { describe, expect, it } from 'vitest';
import { SHOWN_COOLDOWN_MS } from './types';
import {
  mergeRecentShown,
  nextTicketRolloverMs,
  preferNewerTrio,
  sanitizeTastePick,
  shownWithinCooldown,
  stripUndefined,
  ticketDayKey,
} from './ticketDay';
import type { TastePick } from './types';

function localMs(year: number, month: number, day: number, hour: number, minute = 0, second = 0): number {
  return new Date(year, month - 1, day, hour, minute, second, 0).getTime();
}

const heat: TastePick = {
  movieId: 949,
  title: 'Heat',
  year: '1995',
  poster: 'h',
  whyMatch: 'Night drives.',
  confidence: 0.9,
};
const thief: TastePick = {
  movieId: 11524,
  title: 'Thief',
  year: '1981',
  poster: 't',
  whyMatch: 'Crews.',
  confidence: 0.8,
};
const ronin: TastePick = {
  movieId: 8195,
  title: 'Ronin',
  year: '1998',
  poster: 'r',
  whyMatch: 'Jobs.',
  confidence: 0.7,
};

describe('ticketDayKey', () => {
  it('stays on the prior ticket day at 5:59 AM local and rolls over at 6:00 AM', () => {
    expect(ticketDayKey(localMs(2026, 12, 21, 5, 59, 59))).toBe('2026-12-20');
    expect(ticketDayKey(localMs(2026, 12, 21, 6, 0, 0))).toBe('2026-12-21');
  });

  it('keeps late evening on the same ticket day as that morning', () => {
    expect(ticketDayKey(localMs(2026, 12, 21, 6, 0))).toBe(ticketDayKey(localMs(2026, 12, 21, 23, 59)));
  });
});

describe('nextTicketRolloverMs', () => {
  it('schedules the next local 6:00 AM from before and after rollover', () => {
    const before = localMs(2026, 12, 21, 5, 59);
    expect(nextTicketRolloverMs(before)).toBe(localMs(2026, 12, 21, 6, 0) - before);
    const after = localMs(2026, 12, 21, 6, 0);
    expect(nextTicketRolloverMs(after)).toBe(localMs(2026, 12, 22, 6, 0) - after);
  });
});

describe('preferNewerTrio', () => {
  it('keeps the newer local trio instead of an older frozen Firestore snapshot', () => {
    const localAt = localMs(2026, 12, 20, 19);
    const frozenAt = localMs(2026, 12, 14, 10);
    const cached = { picks: [heat, thief, ronin], at: localAt };
    const frozen = [
      { ...heat, movieId: 1051, title: 'The French Connection' },
      { ...thief, movieId: 2, title: "All the President's Men" },
      { ...ronin, movieId: 3, title: 'Grand Prix' },
    ];
    expect(preferNewerTrio(cached, frozen, frozenAt).map((row) => row.title)).toEqual([
      'Heat',
      'Thief',
      'Ronin',
    ]);
  });

  it('adopts a newer same-day Firestore trio after a swap on another device', () => {
    const cached = { picks: [heat, thief, ronin], at: localMs(2026, 12, 21, 8) };
    const swapped = [heat, { ...thief, movieId: 4, title: 'Manhunter' }, ronin];
    expect(preferNewerTrio(cached, swapped, localMs(2026, 12, 21, 9))[1]?.title).toBe('Manhunter');
  });
});

describe('mergeRecentShown', () => {
  it('stamps only the incoming replacement so siblings keep their original shownAt', () => {
    const first = localMs(2026, 12, 14, 8);
    const swapAt = localMs(2026, 12, 16, 9);
    const existing = mergeRecentShown([], [heat, thief, ronin], first);
    const next = mergeRecentShown(
      existing,
      [heat, { ...thief, movieId: 4, title: 'Manhunter' }, ronin],
      swapAt,
      [heat, thief, ronin],
    );
    expect(next.find((row) => row.movieId === 949)?.shownAt).toBe(first);
    expect(next.find((row) => row.movieId === 8195)?.shownAt).toBe(first);
    expect(next.find((row) => row.movieId === 4)?.shownAt).toBe(swapAt);
    expect(next.find((row) => row.movieId === 11524)?.shownAt).toBe(first);
  });
});

describe('shownWithinCooldown', () => {
  it('excludes films shown in the last 7 days and allows them again after', () => {
    const shownAt = localMs(2026, 12, 14, 8);
    const rows = [{ movieId: 949, title: 'Heat', shownAt }];
    expect(shownWithinCooldown(rows, shownAt + SHOWN_COOLDOWN_MS - 1)).toHaveLength(1);
    expect(shownWithinCooldown(rows, shownAt + SHOWN_COOLDOWN_MS)).toHaveLength(0);
  });
});

describe('stripUndefined / sanitizeTastePick', () => {
  it('drops undefined optional fields so Firestore writes cannot throw', () => {
    const pick = sanitizeTastePick({
      movieId: 949,
      title: 'Heat',
      year: '1995',
      poster: 'h',
      whyMatch: 'Night.',
      confidence: 0.9,
      backdrop: undefined,
      runtime: undefined,
    });
    expect(Object.prototype.hasOwnProperty.call(pick, 'backdrop')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(stripUndefined({ a: 1, b: undefined }), 'b')).toBe(false);
  });
});
