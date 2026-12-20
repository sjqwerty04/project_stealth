import { describe, expect, it } from 'vitest';
import {
  ORBIT_SWIPE_DISTANCE_RATIO,
  ORBIT_SWIPE_MIN_DISTANCE,
  ORBIT_SWIPE_VELOCITY,
  resolveOrbitSwipeDirection,
} from './orbitSwipe';

const VIEWPORT = 390;
const DISTANCE = VIEWPORT * ORBIT_SWIPE_DISTANCE_RATIO;

describe('resolveOrbitSwipeDirection', () => {
  it('commits left and right once horizontal travel clears the threshold', () => {
    expect(resolveOrbitSwipeDirection(-DISTANCE, 12, 0, 0, VIEWPORT)).toBe('left');
    expect(resolveOrbitSwipeDirection(DISTANCE, -20, 0, 0, VIEWPORT)).toBe('right');
  });

  it('commits up and down once vertical travel clears the threshold', () => {
    expect(resolveOrbitSwipeDirection(18, -DISTANCE, 0, 0, VIEWPORT)).toBe('up');
    expect(resolveOrbitSwipeDirection(-24, DISTANCE, 0, 0, VIEWPORT)).toBe('down');
  });

  it('uses the dominant axis so a mostly-vertical swipe is not classified as left/right', () => {
    expect(resolveOrbitSwipeDirection(80, -DISTANCE, 0, 0, VIEWPORT)).toBe('up');
    expect(resolveOrbitSwipeDirection(-DISTANCE, 40, 0, 0, VIEWPORT)).toBe('left');
  });

  it('commits a short flick by velocity without treating a tap as a swipe', () => {
    expect(
      resolveOrbitSwipeDirection(0, -(ORBIT_SWIPE_MIN_DISTANCE + 1), 0, -ORBIT_SWIPE_VELOCITY, VIEWPORT),
    ).toBe('up');
    expect(
      resolveOrbitSwipeDirection(ORBIT_SWIPE_MIN_DISTANCE + 1, 0, ORBIT_SWIPE_VELOCITY, 0, VIEWPORT),
    ).toBe('right');
    expect(resolveOrbitSwipeDirection(0, -10, 0, -ORBIT_SWIPE_VELOCITY, VIEWPORT)).toBeNull();
    expect(resolveOrbitSwipeDirection(20, 12, 0, 0, VIEWPORT)).toBeNull();
  });
});
