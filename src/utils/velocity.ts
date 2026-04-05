/**
 * Normalize a raw engagement value to a 0-100 scale.
 *
 * @param value  - The raw metric (e.g. upvotes, views).
 * @param maxValue - The reference maximum for the current batch.
 * @returns An integer between 0 and 100 inclusive.
 */
export function normalizeVelocity(value: number, maxValue: number): number {
  return Math.min(100, Math.round((value / Math.max(maxValue, 1)) * 100));
}
