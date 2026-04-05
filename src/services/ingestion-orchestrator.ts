import type { TrendSignal } from '@trend-merch/shared';
import type { SSMParams } from '../utils/ssm';
import { fetchReddit } from '../clients/reddit-client';
import { fetchGoogleTrends } from '../clients/google-trends-client';
import { fetchTikTok } from '../clients/tiktok-client';
import { fetchX } from '../clients/x-client';
import { normalizeSignals } from './signal-normalizer';
import { batchWriteSignals } from './dynamo-writer';
import { logger } from '../utils/logger';

interface SourceDefinition {
  name: string;
  fn: () => Promise<TrendSignal[]>;
}

/**
 * Orchestrate the ingestion run: fetch from all sources sequentially,
 * normalize, deduplicate, and write to DynamoDB.
 *
 * Sources run sequentially (not Promise.all) to respect rate limits
 * and keep memory usage predictable within Lambda.
 */
export async function runIngestion(params: SSMParams): Promise<void> {
  const sources: SourceDefinition[] = [
    { name: 'reddit', fn: () => fetchReddit(params) },
    { name: 'google_trends', fn: () => fetchGoogleTrends() },
    { name: 'tiktok', fn: () => fetchTikTok(params) },
    { name: 'x', fn: () => fetchX(params) },
  ];

  const allSignals: TrendSignal[] = [];

  for (const source of sources) {
    try {
      const signals = await source.fn();
      allSignals.push(...signals);
      logger.info(`Source ${source.name}: ${signals.length} signals`);
    } catch (err) {
      logger.error(`Source ${source.name} failed`, {
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
      });
      // Continue with remaining sources — graceful degradation
    }
  }

  if (allSignals.length === 0) {
    logger.warn('No signals collected from any source');
    return;
  }

  const normalized = normalizeSignals(allSignals);

  logger.info('Signals collected and normalized', {
    rawCount: allSignals.length,
    normalizedCount: normalized.length,
  });

  await batchWriteSignals(normalized);

  logger.info('Ingestion complete', { totalSignals: normalized.length });
}
