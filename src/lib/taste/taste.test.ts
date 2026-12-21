import { describe, expect, it } from 'vitest';
import { applyTasteEvent } from './applyEvent';
import {
  buildRecommendContext,
  compactTaste,
  contextFromCalendarLogs,
  emptySnapshot,
  hasMeaningfulContext,
  mergeRecommendContext,
  ratingToHistoryScore,
} from './buildRecommendContext';
import { selectConfidentPicks } from './buildRecommendContext';
import { generatedDiaryFields, parseSelectPicks } from './parseSelectPicks';
import { parseSnapshot } from './getTaste';
import type { TasteEvent } from './types';

describe('ratingToHistoryScore', () => {
  it('maps thumbs to 5 and 1', () => {
    expect(ratingToHistoryScore('up')).toBe(5);
    expect(ratingToHistoryScore('down')).toBe(1);
  });

  it('omits unrated watches', () => {
    expect(ratingToHistoryScore(null)).toBeNull();
    expect(ratingToHistoryScore(undefined)).toBeNull();
  });

  it('scales letterboxd and imdb numbers onto 1-5', () => {
    expect(ratingToHistoryScore(4)).toBe(4);
    expect(ratingToHistoryScore(8)).toBe(4);
    expect(ratingToHistoryScore(0.5)).toBe(1);
  });
});

describe('buildRecommendContext', () => {
  it('fills the four context buckets from diary evidence', () => {
    const context = buildRecommendContext({
      identity: { personaLine: 'Slow burns and moral ambiguity. Every time.', axis: 'story' },
      favorites: [{ title: 'Heat', movieId: 949 }],
      disliked: [{ title: 'Transformers' }],
      rated: [
        { title: 'Heat', movieId: 949, verdict: 'liked', at: 200 },
        { title: 'Transformers', verdict: 'nope', at: 100 },
        { title: 'Unrated', verdict: 'liked' },
      ],
      watchlist: [{ title: 'Sicario' }],
      skipped: [{ title: 'A Fast One' }],
      searches: ['neon crime'],
      patterns: [],
    });

    expect(context.preferences).toContain('story-driven films');
    expect(context.preferences).toContain('Heat');
    expect(context.preferences).toContain('dislikes: Transformers');
    expect(context.preferences).toContain('dislikes: A Fast One');
    expect(context.preferences).toContain('something like Sicario');
    expect(context.preferences).toContain('something like neon crime');
    expect(context.profile).toBe('Slow burns and moral ambiguity. Every time.');
    expect(context.history[0]).toEqual({ item: 'Heat', rating: 5, id: '949' });
    expect(context.history.some((h) => h.item === 'Transformers' && h.rating === 1)).toBe(true);
    expect(hasMeaningfulContext(context)).toBe(true);
  });

  it('is meaningful from an onboarding axis alone', () => {
    const context = buildRecommendContext({
      identity: { personaLine: null, axis: 'visual' },
      favorites: [],
      disliked: [],
      rated: [],
      watchlist: [],
      skipped: [],
      searches: [],
      patterns: [],
    });
    expect(context.preferences).toContain('visually driven films');
    expect(hasMeaningfulContext(context)).toBe(true);
  });

  it('puts unrated watches in history as 3', () => {
    const context = buildRecommendContext({
      identity: { personaLine: null, axis: null },
      favorites: [],
      disliked: [],
      rated: [{ title: 'Heat', movieId: 949, verdict: null, at: 1 }],
      watchlist: [],
      skipped: [],
      searches: [],
      patterns: [],
    });
    expect(context.history[0]).toEqual({ item: 'Heat', rating: 3, id: '949' });
    expect(hasMeaningfulContext(context)).toBe(true);
  });

  it('puts unrated calendar logs in history as 3', () => {
    const context = contextFromCalendarLogs([
      { title: 'Heat', movieId: 949, date: '2024-01-02', rating: null },
      { title: 'Drive', movieId: 64690, date: '2024-06-01', rating: 'up' },
    ]);
    expect(context.history[0]).toEqual({ item: 'Drive', rating: 5, id: '64690' });
    expect(context.history.some((h) => h.item === 'Heat' && h.rating === 3)).toBe(true);
    expect(hasMeaningfulContext(context)).toBe(true);
  });

  it('is empty when calendar logs have no titles', () => {
    expect(hasMeaningfulContext(contextFromCalendarLogs([{ title: '  ', movieId: 1 }]))).toBe(false);
  });

  it('keeps diary history when merging a snapshot with only a persona', () => {
    const diary = contextFromCalendarLogs([{ title: 'Heat', movieId: 949, rating: null }]);
    const merged = mergeRecommendContext(diary, {
      preferences: ['story-driven films'],
      profile: 'Slow burns.',
      constraints: {},
      history: [],
    });
    expect(merged.history[0]?.item).toBe('Heat');
    expect(merged.profile).toBe('Slow burns.');
    expect(merged.preferences).toContain('story-driven films');
  });

  it('unions snapshot rec verdicts with diary history so Logan is not dropped', () => {
    const diary = contextFromCalendarLogs([
      { title: 'Heat', movieId: 949, rating: 'up' },
      { title: 'Drive', movieId: 64690, rating: 'up' },
    ]);
    const merged = mergeRecommendContext(diary, {
      preferences: ['story-driven films'],
      profile: 'Night drives.',
      constraints: {},
      history: [
        { item: 'Logan', rating: 5, id: '263115' },
        { item: 'Heat', rating: 5, id: '949' },
        { item: 'Drive', rating: 5, id: '64690' },
      ],
    });
    expect(merged.history.map((row) => row.item)).toEqual(['Logan', 'Heat', 'Drive']);
    expect(merged.history.some((row) => row.item === 'Logan' && row.id === '263115')).toBe(true);
  });

  it('is empty when the diary is empty', () => {
    expect(hasMeaningfulContext(buildRecommendContext({
      identity: { personaLine: null, axis: null },
      favorites: [],
      disliked: [],
      rated: [],
      watchlist: [],
      skipped: [],
      searches: [],
      patterns: [],
    }))).toBe(false);
  });
});

describe('applyTasteEvent', () => {
  it('keeps a growing history and points at the event', () => {
    const events: TasteEvent[] = [
      {
        type: 'onboarding',
        favoriteFilms: [{ title: 'Heat' }],
        dislikedFilms: [{ title: 'Transformers' }],
        axis: 'story',
        personaLine: 'Night drives and moral math.',
      },
      { type: 'verdict', movieId: 500, title: 'Drive', verdict: 'liked', source: 'rec' },
      { type: 'skip', movieId: 12, title: 'A Fast One' },
      { type: 'search', query: 'neon crime', openedMovieId: 949, openedTitle: 'Heat' },
    ];

    let snap = emptySnapshot();
    events.forEach((event, i) => {
      snap = applyTasteEvent(snap, event, `e${i}`);
    });

    expect(snap.pointers.lastEventId).toBe('e3');
    expect(snap.identity.axis).toBe('story');
    expect(snap.identity.personaLine).toBe('Night drives and moral math.');
    expect(snap.context.history[0].item).toBe('Drive');
    expect(snap.context.preferences.some((p) => p.includes('A Fast One'))).toBe(true);
    expect(snap.generated.compactForChat).toContain('Night drives');
    expect(compactTaste(snap.context, snap.identity).length).toBeGreaterThan(10);
  });

  it('writes last picks without wiping identity', () => {
    const seeded = applyTasteEvent(
      emptySnapshot(),
      {
        type: 'onboarding',
        favoriteFilms: [{ title: 'Heat' }],
        dislikedFilms: [],
        axis: 'mood',
        personaLine: 'Mood first.',
      },
      'e0'
    );
    const next = applyTasteEvent(
      seeded,
      {
        type: 'last_picks',
        picks: [
          {
            movieId: 1,
            title: 'Sicario',
            year: 2015,
            poster: 'x',
            whyMatch: 'Night-drive tension.',
            confidence: 0.9,
          },
        ],
      },
      'e1'
    );
    expect(next.identity.personaLine).toBe('Mood first.');
    expect(next.generated.lastPicks[0].title).toBe('Sicario');
  });

  it('keeps a calendar like on the preference list', () => {
    const seeded = applyTasteEvent(
      emptySnapshot(),
      {
        type: 'onboarding',
        favoriteFilms: [{ title: 'Heat' }],
        dislikedFilms: [],
        axis: 'mood',
      },
      'e0',
    );
    const next = applyTasteEvent(
      seeded,
      {
        type: 'calendar_log',
        movieId: 1538,
        title: 'Collateral',
        date: '2026-11-23T12:00:00.000Z',
        verdict: 'liked',
      },
      'e1',
    );
    expect(next.context.preferences).toContain('Collateral');
    expect(next.context.history[0]).toMatchObject({ item: 'Collateral', rating: 5 });
  });

  it('keeps the locked ticket trio on a rec verdict so siblings survive a watched slot', () => {
    const seeded = applyTasteEvent(
      emptySnapshot(),
      {
        type: 'last_picks',
        picks: [
          {
            movieId: 263115,
            title: 'Logan',
            year: 2017,
            poster: 'x',
            whyMatch: 'Wolverine, finally tired.',
            confidence: 0.9,
          },
          {
            movieId: 949,
            title: 'Heat',
            year: 1995,
            poster: 'h',
            whyMatch: 'Night drives.',
            confidence: 0.9,
          },
          {
            movieId: 11524,
            title: 'Thief',
            year: 1981,
            poster: 't',
            whyMatch: 'Crews.',
            confidence: 0.8,
          },
        ],
      },
      'e0',
    );
    const next = applyTasteEvent(
      seeded,
      { type: 'verdict', movieId: 263115, title: 'Logan', verdict: 'liked', source: 'rec' },
      'e1',
    );
    expect(next.context.history.some((row) => row.item === 'Logan')).toBe(true);
    expect(next.generated.lastPicks.map((row) => row.title)).toEqual(['Logan', 'Heat', 'Thief']);
    expect(next.generated.lastPicksAt).toBe(seeded.generated.lastPicksAt);
  });

  it('keeps the locked ticket trio on skip so a swap can replace only one slot', () => {
    const seeded = applyTasteEvent(
      emptySnapshot(),
      {
        type: 'last_picks',
        picks: [
          { movieId: 1, title: 'Heat', year: 1995, poster: 'h', whyMatch: 'Night.', confidence: 0.9 },
          { movieId: 2, title: 'Thief', year: 1981, poster: 't', whyMatch: 'Crews.', confidence: 0.8 },
          { movieId: 3, title: 'Ronin', year: 1998, poster: 'r', whyMatch: 'Jobs.', confidence: 0.7 },
        ],
      },
      'e0',
    );
    const next = applyTasteEvent(seeded, { type: 'skip', movieId: 2, title: 'Thief' }, 'e1');
    expect(next.generated.lastPicks.map((row) => row.title)).toEqual(['Heat', 'Thief', 'Ronin']);
    expect(next.context.preferences.some((row) => row.includes('Thief'))).toBe(true);
  });

  it('records lastPicksDayKey and recentShownPicks when locking a ticket day', () => {
    const next = applyTasteEvent(
      emptySnapshot(),
      {
        type: 'last_picks',
        picks: [
          { movieId: 1, title: 'Heat', year: 1995, poster: 'h', whyMatch: 'Night.', confidence: 0.9 },
        ],
      },
      'e0',
    );
    expect(next.generated.lastPicksDayKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(next.generated.recentShownPicks).toEqual([
      expect.objectContaining({ movieId: 1, title: 'Heat' }),
    ]);
  });
});

describe('parseSnapshot lastPicks', () => {
  it('keeps lastPicks when movieId is a numeric string', () => {
    const snap = parseSnapshot({
      generated: {
        lastPicks: [{ movieId: '157336', title: 'Interstellar', year: '2014', poster: 'x', whyMatch: 'y', confidence: 0.9 }],
        lastPicksAt: 1,
      },
    });
    expect(snap.generated.lastPicks).toEqual([
      {
        movieId: 157336,
        title: 'Interstellar',
        year: '2014',
        poster: 'x',
        whyMatch: 'y',
        confidence: 0.9,
      },
    ]);
  });
});

describe('parseSelectPicks', () => {
  it('reads camelCase whyMatch from the LLM fallback JSON', () => {
    const fromArray = parseSelectPicks([
      { title: 'Troy', year: '2004', whyMatch: 'You just logged The Odyssey.', confidence: 0.8 },
    ]);
    const fromWrapper = parseSelectPicks({
      picks: [{ title: 'Troy', year: '2004', whyMatch: 'You just logged The Odyssey.', confidence: 0.8 }],
    });
    expect(fromArray[0]?.whyMatch).toBe('You just logged The Odyssey.');
    expect(fromWrapper[0]?.whyMatch).toBe('You just logged The Odyssey.');
  });

  it('copies a top-level id as well as item.id', () => {
    expect(parseSelectPicks([{ title: 'Logan', year: '2017', id: 263115, whyMatch: 'Logan.', confidence: 0.9 }])[0]?.id).toBe('263115');
    expect(parseSelectPicks([{ title: 'Heat', year: '1995', item: { id: '949' }, whyMatch: 'Heat.', confidence: 0.9 }])[0]?.id).toBe('949');
  });
});

describe('generatedDiaryFields', () => {
  it('does not write lastPicks keys', () => {
    const fields = generatedDiaryFields({
      updatedAt: 1,
      fromEventId: 'e1',
      compactForChat: 'x',
      patterns: [],
      insightCards: [],
    });
    expect(Object.keys(fields)).not.toContain('generated.lastPicks');
    expect(Object.keys(fields)).not.toContain('generated.lastPicksAt');
    expect(Object.keys(fields)).not.toContain('generated.lastPicksDayKey');
    expect(Object.keys(fields)).not.toContain('generated.recentShownPicks');
  });
});

describe('selectConfidentPicks', () => {
  it('drops matches under 0.5', () => {
    const kept = selectConfidentPicks([
      { title: 'A', confidence: 0.9 },
      { title: 'B', confidence: 0.4 },
      { title: 'C', confidence: 0.5 },
    ]);
    expect(kept.map((p) => p.title)).toEqual(['A', 'C']);
  });
});
