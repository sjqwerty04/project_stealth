import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const sheet = readFileSync(join(root, 'src/components/MovieChatSheet.tsx'), 'utf8');
const css = readFileSync(join(root, 'src/index.css'), 'utf8');
const detail = readFileSync(join(root, 'src/screens/MovieDetailScreen.tsx'), 'utf8');
const prompts = readFileSync(join(root, 'src/components/StarterPrompts.tsx'), 'utf8');

function zIndexFor(className: string): number {
  const re = new RegExp(`\\.${className}\\s*\\{([\\s\\S]*?)\\n\\}`);
  const block = css.match(re)?.[1];
  const z = block?.match(/z-index:\s*(\d+)/);
  if (!z) throw new Error(`no z-index for .${className}`);
  return Number(z[1]);
}

describe('Ask AI sheet stacking and composer', () => {
  it('portals above the phone tab bar so the composer is not painted over', () => {
    expect(zIndexFor('movie-chat-sheet')).toBeGreaterThan(zIndexFor('phone-tabbar'));
    expect(zIndexFor('movie-chat-sheet')).toBeGreaterThan(zIndexFor('above-tabs'));
    expect(zIndexFor('movie-chat-overlay')).toBe(zIndexFor('movie-chat-sheet'));
    expect(sheet).toContain('createPortal');
    expect(sheet).toContain('data-testid="movie-chat-input"');
    expect(sheet).toContain('data-testid="movie-chat-composer"');
    expect(sheet).toContain('movie-chat-footer');
    expect(css).toContain('grid-template-rows: auto minmax(0, 1fr) auto');
    expect(css).toContain('env(safe-area-inset-bottom)');
  });

  it('keeps sample questions on the film dock and inside the sheet', () => {
    expect(detail).toContain('data-testid="ask-ai-cta"');
    expect(detail).toContain('suggestedQuestions={insights.suggestedQuestions}');
    expect(sheet).toContain('data-testid="movie-chat-starters"');
    expect(prompts).toContain('data-testid="starter-prompt"');
    expect(prompts).toContain('type="button"');
  });
});
