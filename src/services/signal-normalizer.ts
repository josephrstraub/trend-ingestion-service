import type { TrendSignal } from '@trend-merch/shared';
import { logger } from '../utils/logger';

/**
 * Deduplicate signals by rawPhrase (case-insensitive).
 * When duplicates exist, keep the one with the highest velocity.
 */
export function deduplicateSignals(signals: TrendSignal[]): TrendSignal[] {
  const seen = new Map<string, TrendSignal>();

  for (const signal of signals) {
    const key = signal.rawPhrase.toLowerCase().trim();

    const existing = seen.get(key);
    if (!existing || signal.velocity > existing.velocity) {
      seen.set(key, signal);
    }
  }

  const deduped = Array.from(seen.values());
  const removed = signals.length - deduped.length;

  if (removed > 0) {
    logger.info('Deduplicated signals', { original: signals.length, deduped: deduped.length, removed });
  }

  return deduped;
}

/**
 * Filter out signals with empty or trivially short rawPhrase values.
 */
export function filterInvalidSignals(signals: TrendSignal[]): TrendSignal[] {
  return signals.filter((signal) => {
    if (!signal.rawPhrase || signal.rawPhrase.trim().length < 2) {
      logger.debug('Filtered out signal with empty/short rawPhrase', { signalId: signal.signalId });
      return false;
    }
    return true;
  });
}

/**
 * Run all normalization steps on a batch of signals.
 */
export function normalizeSignals(signals: TrendSignal[]): TrendSignal[] {
  const filtered = filterInvalidSignals(signals);
  const deduped = deduplicateSignals(filtered);
  return deduped;
}
