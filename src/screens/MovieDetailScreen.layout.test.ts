import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'MovieDetailScreen.tsx'), 'utf8');

describe('MovieDetailScreen layout', () => {
  it('does not leave a blank spacer between Orbit/Ask AI and Where to watch', () => {
    const orbit = src.indexOf('data-testid="orbit-cta"');
    const watch = src.indexOf('<WhereToWatch');
    expect(orbit).toBeGreaterThan(-1);
    expect(watch).toBeGreaterThan(orbit);

    const between = src.slice(orbit, watch);
    expect(between).not.toMatch(/\bh-(56|64|72|80|96)\b/);
    expect(between).not.toMatch(/\bmin-h-\[/);
    expect(between).not.toMatch(/\baspect-/);

    // Dock clearance stays at the end of the page, not in the middle of the stack.
    expect(src).toMatch(/space-y-4 px-5 pb-44/);
    expect(src).toContain('data-testid="film-dock"');
    expect(src).toContain('data-testid="ask-ai-cta"');
  });
});
