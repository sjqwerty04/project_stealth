import { describe, expect, it, vi } from 'vitest';
import { executeSelectReplacement, replacePickAtSlot } from './selectReplacement';

type Pick = { movieId: number; title: string };
type RawPick = { title: string; id: string };

const picks: [Pick, Pick, Pick] = [
  { movieId: 1, title: 'Heat' },
  { movieId: 2, title: 'Zodiac' },
  { movieId: 3, title: 'Thief' },
];

describe('select replacement', () => {
  it('patches one stable slot without changing its siblings', () => {
    expect(replacePickAtSlot(picks, 1, { movieId: 4, title: 'Manhunter' })).toEqual([
      { movieId: 1, title: 'Heat' },
      { movieId: 4, title: 'Manhunter' },
      { movieId: 3, title: 'Thief' },
    ]);
  });

  it('excludes every visible card and persists one replacement', async () => {
    const requestPick = vi.fn(async () => [{ title: 'Manhunter', id: '4' }]);
    const persistPicks = vi.fn(async () => {});

    const next = await executeSelectReplacement<Pick, RawPick, { profile: string }>({
      slotId: 1,
      picks,
      extraExcluded: [{ id: '263115', title: 'Logan' }],
      feedbackSaved: true,
      saveFeedback: vi.fn(async () => {}),
      onFeedbackSaved: vi.fn(),
      readContext: async () => ({ profile: 'crime' }),
      requestPicks: requestPick,
      hydratePick: async () => ({ movieId: 4, title: 'Manhunter' }),
      persistPicks,
    });

    expect(requestPick).toHaveBeenCalledWith(
      { profile: 'crime' },
      [
        { id: '1', title: 'Heat' },
        { id: '2', title: 'Zodiac' },
        { id: '3', title: 'Thief' },
        { id: '263115', title: 'Logan' },
      ],
      1,
    );
    expect(next).toEqual([
      { movieId: 1, title: 'Heat' },
      { movieId: 4, title: 'Manhunter' },
      { movieId: 3, title: 'Thief' },
    ]);
    expect(persistPicks).toHaveBeenCalledWith(next);
  });

  it('retries generation without saving feedback twice', async () => {
    const saveFeedback = vi.fn(async () => {});
    const onFeedbackSaved = vi.fn();
    const requestPicks = vi
      .fn<() => Promise<RawPick[]>>()
      .mockRejectedValueOnce(new Error('generation failed'))
      .mockResolvedValueOnce([{ title: 'Manhunter', id: '4' }]);
    const common = {
      slotId: 1 as const,
      picks,
      saveFeedback,
      onFeedbackSaved,
      readContext: async () => ({ profile: 'crime' }),
      requestPicks,
      hydratePick: async () => ({ movieId: 4, title: 'Manhunter' }),
      persistPicks: async () => {},
    };

    await expect(
      executeSelectReplacement({ ...common, feedbackSaved: false }),
    ).rejects.toThrow('generation failed');
    await expect(
      executeSelectReplacement({ ...common, feedbackSaved: true }),
    ).resolves.toEqual([
      { movieId: 1, title: 'Heat' },
      { movieId: 4, title: 'Manhunter' },
      { movieId: 3, title: 'Thief' },
    ]);

    expect(saveFeedback).toHaveBeenCalledTimes(1);
    expect(onFeedbackSaved).toHaveBeenCalledTimes(1);
    expect(requestPicks).toHaveBeenCalledTimes(2);
  });

  it('rejects a hydrated film that is not the recommended title', async () => {
    await expect(
      executeSelectReplacement<Pick, RawPick, Record<string, never>>({
        slotId: 1,
        picks,
        feedbackSaved: true,
        saveFeedback: async () => {},
        onFeedbackSaved: () => {},
        readContext: async () => ({}),
        requestPicks: async () => [{ title: 'Manhunter', id: '4' }],
        hydratePick: async () => ({ movieId: 99, title: 'Se7en' }),
        persistPicks: async () => {},
      }),
    ).rejects.toThrow('No new select available');
  });

  it('rejects a hydrated duplicate of any visible card', async () => {
    await expect(
      executeSelectReplacement<Pick, RawPick, Record<string, never>>({
        slotId: 1,
        picks,
        feedbackSaved: true,
        saveFeedback: async () => {},
        onFeedbackSaved: () => {},
        readContext: async () => ({}),
        requestPicks: async () => [{ title: 'HEAT', id: '1' }],
        hydratePick: async () => ({ movieId: 1, title: 'Heat' }),
        persistPicks: async () => {},
      }),
    ).rejects.toThrow('No new select available');
  });

  it('replaces a watched slot with a fresh film and persists the other two', async () => {
    const persistPicks = vi.fn(async () => {});
    const next = await executeSelectReplacement<Pick, RawPick, { profile: string }>({
      slotId: 0,
      picks,
      extraExcluded: [{ id: '1538', title: 'Collateral' }],
      feedbackSaved: false,
      saveFeedback: vi.fn(async () => {}),
      onFeedbackSaved: vi.fn(),
      readContext: async () => ({ profile: 'crime' }),
      requestPicks: async () => [{ title: 'Manhunter', id: '4' }],
      hydratePick: async () => ({ movieId: 4, title: 'Manhunter' }),
      persistPicks,
    });
    expect(next).toEqual([
      { movieId: 4, title: 'Manhunter' },
      { movieId: 2, title: 'Zodiac' },
      { movieId: 3, title: 'Thief' },
    ]);
    expect(persistPicks).toHaveBeenCalledWith(next);
  });

  it('replaces a swapped slot with a cooldown-respecting film and leaves siblings intact', async () => {
    const requestPicks = vi.fn(async () => [{ title: 'Manhunter', id: '4' }]);
    const persistPicks = vi.fn(async () => {});
    const next = await executeSelectReplacement<Pick, RawPick, { profile: string }>({
      slotId: 2,
      picks,
      extraExcluded: [{ id: '1051', title: 'The French Connection' }],
      feedbackSaved: false,
      saveFeedback: vi.fn(async () => {}),
      onFeedbackSaved: vi.fn(),
      readContext: async () => ({ profile: 'crime' }),
      requestPicks,
      hydratePick: async () => ({ movieId: 4, title: 'Manhunter' }),
      persistPicks,
    });
    expect(requestPicks).toHaveBeenCalledWith(
      { profile: 'crime' },
      expect.arrayContaining([
        { id: '1', title: 'Heat' },
        { id: '2', title: 'Zodiac' },
        { id: '3', title: 'Thief' },
        { id: '1051', title: 'The French Connection' },
      ]),
      1,
    );
    expect(next).toEqual([
      { movieId: 1, title: 'Heat' },
      { movieId: 2, title: 'Zodiac' },
      { movieId: 4, title: 'Manhunter' },
    ]);
    expect(persistPicks).toHaveBeenCalledWith(next);
  });

  it('asks for three picks when the one-pick batch is only a watched film', async () => {
    const requestPicks = vi.fn(async (_ctx: { profile: string }, _excluded: unknown, count: 1 | 3 = 1) => {
      if (count === 1) return [{ title: 'Collateral', id: '1538' }];
      return [{ title: 'Manhunter', id: '4' }];
    });
    const next = await executeSelectReplacement<Pick, RawPick, { profile: string }>({
      slotId: 1,
      picks,
      extraExcluded: [{ id: '1538', title: 'Collateral' }],
      feedbackSaved: true,
      saveFeedback: async () => {},
      onFeedbackSaved: () => {},
      readContext: async () => ({ profile: 'crime' }),
      requestPicks,
      hydratePick: async (raw) =>
        raw.title === 'Collateral' ? { movieId: 1538, title: 'Collateral' } : { movieId: 4, title: 'Manhunter' },
      persistPicks: async () => {},
    });
    expect(requestPicks).toHaveBeenNthCalledWith(1, { profile: 'crime' }, expect.any(Array), 1);
    expect(requestPicks).toHaveBeenNthCalledWith(2, { profile: 'crime' }, expect.any(Array), 3);
    expect(next[1]).toEqual({ movieId: 4, title: 'Manhunter' });
  });
});
