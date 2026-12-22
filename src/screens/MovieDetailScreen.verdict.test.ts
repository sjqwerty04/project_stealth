import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'MovieDetailScreen.tsx'), 'utf8');

function fnBody(name: string, until: string): string {
  const start = src.indexOf(`const ${name} = useCallback`);
  expect(start).toBeGreaterThan(-1);
  const end = src.indexOf(until, start + 1);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
}

describe('MovieDetailScreen Seen vs calendar', () => {
  it('Seen always writes a taste verdict and never a calendar night', () => {
    const body = fnBody('handleVerdict', 'const handleSimilarMovieClick');
    expect(body).toContain("setLedgerVerdict(user.uid, film, verdict, 'discovery')");
    expect(body).toContain("type: 'verdict'");
    expect(body).toContain("source: 'detail'");
    expect(body).not.toContain('addEvent');
    expect(body).not.toContain('libraryFilm?.watched');
    expect(body).not.toContain('toISOString');
  });

  it('Add to Calendar stamps the picked local day at noon', () => {
    const body = fnBody('handleAddToCalendar', 'const handleVerdict');
    expect(body).toContain('addEvent');
    expect(body).toContain('localNoonStamp(selectedDate)');
    expect(body).not.toContain('toISOString');
  });
});
