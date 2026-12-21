import { describe, expect, it } from 'vitest';
import { resolveSystem } from '../_lib/llmRoute';

describe('resolveSystem', () => {
  it('loads a skill file from disk', () => {
    const result = resolveSystem({ skill: 'movie-hook' });
    expect('system' in result && result.system.length > 0).toBe(true);
  });

  it('rejects an unknown skill name', () => {
    expect(resolveSystem({ skill: 'not-a-skill' })).toEqual({ error: 'unknown skill' });
  });

  it('rejects an unknown prompt id and a body with neither', () => {
    expect(resolveSystem({ promptId: 'not-a-prompt' })).toEqual({ error: 'unknown prompt' });
    expect(resolveSystem({})).toEqual({ error: 'skill or promptId is required' });
  });

  it('returns a known prompt without reading a skill file', () => {
    const result = resolveSystem({ promptId: 'orbit' });
    expect('system' in result && result.system.startsWith('You are a film scholar')).toBe(true);
  });
});
