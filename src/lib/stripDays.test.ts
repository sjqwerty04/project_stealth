import { describe, expect, it } from 'vitest';
import { eventDayKey, localDayKey, localNoonStamp, stripFill } from './stripDays';

describe('eventDayKey', () => {
  it('keeps the ISO calendar day', () => {
    expect(eventDayKey('2026-08-30T05:00:00.000Z')).toBe('2026-08-30');
  });

  it('reads Firestore timestamps', () => {
    expect(eventDayKey({ seconds: Date.parse('2026-08-30T12:00:00Z') / 1000 })).toBe('2026-08-30');
  });

  it('returns empty for junk', () => {
    expect(eventDayKey(null)).toBe('');
    expect(eventDayKey({})).toBe('');
  });
});

describe('localDayKey', () => {
  it('keeps the local calendar day of a midnight instant', () => {
    const localMidnight = new Date(2026, 8, 27, 0, 30, 0);
    expect(localDayKey(localMidnight)).toBe('2026-09-27');
  });
});

describe('localNoonStamp', () => {
  it('stamps the local calendar day at noon without going through UTC', () => {
    const early = new Date(2026, 11, 22, 0, 14, 0);
    expect(localNoonStamp(early)).toBe('2026-12-22T12:00:00');
    expect(eventDayKey(localNoonStamp(early))).toBe('2026-12-22');
    expect(localNoonStamp('2026-12-22')).toBe('2026-12-22T12:00:00');
  });

  it('does not take the UTC prefix the way noon.toISOString() does', () => {
    const localMidnight = new Date(2026, 11, 22, 0, 14, 0);
    const utcPrefix = new Date(`${localDayKey(localMidnight)}T00:00:00`).toISOString().slice(0, 10);
    expect(eventDayKey(localNoonStamp(localMidnight))).toBe('2026-12-22');
    expect(utcPrefix === '2026-12-22' || utcPrefix === '2026-12-21').toBe(true);
  });
});

describe('stripFill', () => {
  it('uses the line token for empty days', () => {
    expect(stripFill('#1D5B8A', false)).toBe('var(--line)');
  });

  it('replaces near-black accents so logged days stay visible', () => {
    expect(stripFill('#0A0A0B', true)).toBe('var(--film)');
    expect(stripFill('#000', true)).toBe('var(--film)');
  });

  it('keeps a bright film accent', () => {
    expect(stripFill('#1D5B8A', true)).toBe('#1D5B8A');
  });
});
