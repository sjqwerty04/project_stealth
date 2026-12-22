import { describe, expect, it } from 'vitest';
import { eventsWithWatchDates } from '../filmNights';
import { eventDayKey, localNoonStamp } from '../stripDays';
import { emptyFilm, mergeFilm, watchNightPatch } from './ledger';
import type { CalendarEvent } from '../../hooks/useCalendarLogs';

function night(movieId: number, title: string, date: string, verdict: CalendarEvent['verdict'] = 'liked'): CalendarEvent {
  return {
    id: `log-${movieId}-${date}`,
    movieId,
    title,
    poster: 'p',
    date,
    inviteFriend: false,
    status: 'watched',
    verdict,
    source: 'select',
  };
}

describe('film detail Seen is taste-only', () => {
  it('writes ledger + verdict on an unwatched film and stays off the Day Reel', () => {
    const existing = emptyFilm(300671, '13 Hours');
    expect(existing.watched).toBe(false);

    const seen = mergeFilm(existing, {
      watched: true,
      verdict: 'liked',
      sources: ['discovery'],
    });

    expect(seen.watched).toBe(true);
    expect(seen.verdict).toBe('liked');
    expect(seen.watchCount).toBe(1);
    expect(seen.watchDates).toEqual([]);
    expect(seen.firstWatchedAt).toBeNull();
    expect(seen.lastWatchedAt).toBeNull();
    expect(eventsWithWatchDates([], [seen])).toEqual([]);
  });
});

describe('Home ticket WATCHED? vs Log Today', () => {
  it('Liked / Meh / Nope is taste-only and does not create a calendar night', () => {
    const existing = emptyFilm(9804, 'The Rock');
    const liked = mergeFilm(existing, {
      watched: true,
      verdict: 'liked',
      sources: ['rec'],
    });
    expect(liked.watched).toBe(true);
    expect(liked.verdict).toBe('liked');
    expect(liked.watchDates).toEqual([]);
    expect(eventsWithWatchDates([], [liked])).toEqual([]);
  });

  it('Log Today writes a local-noon calendar row and appears on the Day Reel', () => {
    const existing = emptyFilm(216015, 'No Escape');
    const date = localNoonStamp(new Date(2026, 11, 22, 5, 46, 0));
    expect(date).toBe('2026-12-22T12:00:00');

    const logged = mergeFilm(
      existing,
      watchNightPatch(existing, {
        movieId: 216015,
        title: 'No Escape',
        date,
        verdict: 'liked',
        source: 'calendar',
      }),
    );
    expect(logged.watchDates).toEqual(['2026-12-22']);
    expect(logged.firstWatchedAt).toBe('2026-12-22');

    const logs = [night(216015, 'No Escape', date)];
    const reel = eventsWithWatchDates(logs, [logged]);
    expect(reel).toHaveLength(1);
    expect(eventDayKey(reel[0].date)).toBe('2026-12-22');
    expect(reel[0].id).toBe('log-216015-2026-12-22T12:00:00');
  });
});
