import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dir = dirname(fileURLToPath(import.meta.url));
const card = readFileSync(join(dir, 'OrbitCard.tsx'), 'utf8');
const stack = readFileSync(join(dir, 'OrbitCardStack.tsx'), 'utf8');
const controls = readFileSync(join(dir, 'OrbitControls.tsx'), 'utf8');

describe('Orbit card gesture surface', () => {
  it('does not create a native vertical scrollport that steals up/down swipes', () => {
    expect(card).not.toMatch(/overflow-y-auto/);
    expect(card).toMatch(/overflow-hidden/);
    expect(card).toMatch(/touch-none/);
  });

  it('owns pan gestures on the draggable stack in both axes', () => {
    expect(stack).toMatch(/touch-none/);
    expect(stack).toMatch(/overscroll-none/);
    expect(stack).toContain('data-testid="orbit-swipe-surface"');
    expect(stack).toContain('resolveOrbitSwipeDirection');
  });

  it('lets vertical swipes pass through chrome instead of hitting empty overlay bars', () => {
    expect(controls).toMatch(/pointer-events-none absolute top-0/);
    expect(controls).toMatch(/pointer-events-none absolute bottom-0/);
  });
});
