import { loadSSMParams } from './utils/ssm';
import { runIngestion } from './services/ingestion-orchestrator';
import { logger } from './utils/logger';

/**
 * Lambda handler triggered by EventBridge every 3 hours.
 * Fetches trending content from Reddit, Google Trends, TikTok, and X,
 * normalizes signals, and batch-writes them to the trend_signals DynamoDB table.
 */
export const handler = async (): Promise<void> => {
  const startTime = Date.now();

  logger.info('Ingestion run started');

  try {
    const params = await loadSSMParams();
    await runIngestion(params);
  } catch (err) {
    logger.error('Ingestion run failed', {
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    });
    throw err;
  } finally {
    const durationMs = Date.now() - startTime;
    logger.info('Ingestion run finished', { durationMs });
  }
};
