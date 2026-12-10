import type { RectDefinition } from '../model/types';
import type { Point } from './navigation';

/** First contact with a padded wall on a swept segment, as a fraction in [0, 1]. */
export function firstWallFraction(from: Point, to: Point, obstacles: readonly RectDefinition[], padding = 3): number | null {
  const dx = to.x - from.x, dy = to.y - from.y;
  let first: number | null = null;
  for (const rect of obstacles) {
    let near = 0, far = 1, intersects = true;
    for (const [origin, delta, min, max] of [
      [from.x, dx, rect.x - padding, rect.x + rect.width + padding],
      [from.y, dy, rect.y - padding, rect.y + rect.height + padding],
    ]) {
      if (Math.abs(delta) < .0001) {
        if (origin < min || origin > max) { intersects = false; break; }
      } else {
        const entry = (min - origin) / delta, exit = (max - origin) / delta;
        near = Math.max(near, Math.min(entry, exit));
        far = Math.min(far, Math.max(entry, exit));
        if (near > far) { intersects = false; break; }
      }
    }
    if (intersects) first = first === null ? near : Math.min(first, near);
  }
  return first;
}

/** Circle entry, rather than centre projection, orders actual arrow impacts. */
export function circleEntryFraction(from: Point, to: Point, center: Point, radius: number): number | null {
  const dx = to.x - from.x, dy = to.y - from.y;
  const fx = from.x - center.x, fy = from.y - center.y;
  const outside = fx * fx + fy * fy - radius * radius;
  if (outside <= 0) return 0;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return null;
  const dot = fx * dx + fy * dy;
  const discriminant = dot * dot - lengthSq * outside;
  if (discriminant < 0) return null;
  const entry = (-dot - Math.sqrt(discriminant)) / lengthSq;
  return entry >= 0 && entry <= 1 ? entry : null;
}
