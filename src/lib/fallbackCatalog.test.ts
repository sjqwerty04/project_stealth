import { describe, expect, it } from 'vitest';
import { fallbackById } from './fallbackCatalog';

describe('fallbackById', () => {
  it('returns the catalog film when the id is known', () => {
    expect(fallbackById(155)?.title).toBe('The Dark Knight');
  });

  it('does not substitute The Dark Knight for a different film', () => {
    expect(fallbackById(562)).toBeNull();
  });
});
