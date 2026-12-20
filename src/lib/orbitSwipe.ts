import type { SwipeDirection } from '../stores/orbitStore';

/** Fraction of the shortest viewport edge required to commit a swipe by distance. */
export const ORBIT_SWIPE_DISTANCE_RATIO = 0.3;

/** Velocity (px/s) that commits a swipe when the pointer also moved a bit. */
export const ORBIT_SWIPE_VELOCITY = 650;

/** Ignore tiny flicks so a tap or button press cannot count as a swipe. */
export const ORBIT_SWIPE_MIN_DISTANCE = 40;

export function resolveOrbitSwipeDirection(
  offsetX: number,
  offsetY: number,
  velocityX = 0,
  velocityY = 0,
  viewportMin = typeof window === 'undefined' ? 390 : Math.min(window.innerWidth, window.innerHeight),
): SwipeDirection | null {
  const absX = Math.abs(offsetX);
  const absY = Math.abs(offsetY);
  const threshold = viewportMin * ORBIT_SWIPE_DISTANCE_RATIO;
  const horizontal = absX > absY;
  const distance = horizontal ? absX : absY;
  const velocity = horizontal ? velocityX : velocityY;
  const committedByDistance = distance >= threshold;
  const committedByVelocity =
    distance >= ORBIT_SWIPE_MIN_DISTANCE && Math.abs(velocity) >= ORBIT_SWIPE_VELOCITY;

  if (!committedByDistance && !committedByVelocity) return null;

  if (horizontal) {
    return offsetX < 0 ? 'left' : 'right';
  }
  return offsetY < 0 ? 'up' : 'down';
}
