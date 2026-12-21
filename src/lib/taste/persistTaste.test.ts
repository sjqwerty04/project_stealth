import { describe, expect, it } from 'vitest';
import { emptySnapshot } from './buildRecommendContext';
import { generatedDiaryFields } from './parseSelectPicks';
import { generatedLastPicksFields, tasteWritePlan } from './persistTaste';
import { applyTasteEvent } from './applyEvent';
import type { TastePick } from './types';

const picks: TastePick[] = [
  { movieId: 949, title: 'Heat', year: '1995', poster: 'h', whyMatch: 'Night.', confidence: 0.9 },
  { movieId: 11524, title: 'Thief', year: '1981', poster: 't', whyMatch: 'Crews.', confidence: 0.8 },
  { movieId: 8195, title: 'Ronin', year: '1998', poster: 'r', whyMatch: 'Jobs.', confidence: 0.7 },
];

describe('tasteWritePlan', () => {
  it('creates a stripped document when the taste doc does not exist yet', () => {
    const next = applyTasteEvent(emptySnapshot(), { type: 'last_picks', picks }, 'e1');
    const plan = tasteWritePlan(false, 'last_picks', next);
    expect(plan.create).toBeTruthy();
    expect(plan.updates).toEqual([]);
    expect(JSON.stringify(plan.create)).not.toContain('undefined');
  });

  it('writes lastPicks through dotted paths so concurrent events cannot clobber the map', () => {
    const next = applyTasteEvent(emptySnapshot(), { type: 'last_picks', picks }, 'e1');
    const plan = tasteWritePlan(true, 'last_picks', next);
    expect(plan.merge).toBeUndefined();
    const keys = plan.updates.flatMap((row) => Object.keys(row));
    expect(keys).toContain('generated.lastPicks');
    expect(keys).toContain('generated.lastPicksAt');
    expect(keys).toContain('generated.lastPicksDayKey');
    expect(keys).toContain('generated.recentShownPicks');
    expect(keys).not.toContain('generated');
  });

  it('keeps lastPicks out of search / verdict writes', () => {
    const seeded = applyTasteEvent(emptySnapshot(), { type: 'last_picks', picks }, 'e0');
    const searched = applyTasteEvent(seeded, { type: 'search', query: 'neon' }, 'e1');
    const plan = tasteWritePlan(true, 'search', searched);
    expect(plan.merge).toEqual({
      identity: searched.identity,
      pointers: searched.pointers,
      context: searched.context,
    });
    const keys = plan.updates.flatMap((row) => Object.keys(row));
    expect(keys).not.toContain('generated.lastPicks');
    expect(keys).not.toContain('generated.lastPicksAt');
    expect(keys).not.toContain('generated.lastPicksDayKey');
    expect(keys).not.toContain('generated.recentShownPicks');
    expect(Object.keys(generatedDiaryFields(searched.generated))).not.toContain('generated.lastPicks');
  });
});

describe('generatedLastPicksFields', () => {
  it('omits undefined optional pick fields', () => {
    const fields = generatedLastPicksFields({
      updatedAt: 1,
      fromEventId: 'e1',
      compactForChat: '',
      patterns: [],
      insightCards: [],
      lastPicks: [
        {
          movieId: 949,
          title: 'Heat',
          year: '1995',
          poster: 'h',
          whyMatch: 'Night.',
          confidence: 0.9,
        },
      ],
      lastPicksAt: 1,
      lastPicksDayKey: '2026-12-21',
      recentShownPicks: [{ movieId: 949, title: 'Heat', shownAt: 1 }],
    });
    const stored = (fields['generated.lastPicks'] as Array<Record<string, unknown>>)[0];
    expect(Object.prototype.hasOwnProperty.call(stored, 'backdrop')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(stored, 'runtime')).toBe(false);
  });
});
