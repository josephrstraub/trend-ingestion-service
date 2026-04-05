import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, BatchWriteCommand } from '@aws-sdk/lib-dynamodb';
import type { TrendSignal } from '@trend-merch/shared';
import { logger } from '../utils/logger';

const BATCH_SIZE = 25; // DynamoDB BatchWriteItem limit

const ddbClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(ddbClient);

function getTableName(): string {
  const tableName = process.env.TREND_SIGNALS_TABLE;
  if (!tableName) {
    throw new Error('TREND_SIGNALS_TABLE environment variable is not set');
  }
  return tableName;
}

/**
 * Split an array into chunks of the given size.
 */
function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Batch-write trend signals to DynamoDB.
 * Automatically chunks into groups of 25 (DynamoDB limit).
 * Retries unprocessed items once per batch.
 */
export async function batchWriteSignals(signals: TrendSignal[]): Promise<void> {
  const tableName = getTableName();
  const batches = chunk(signals, BATCH_SIZE);

  logger.info('Writing signals to DynamoDB', {
    totalSignals: signals.length,
    batches: batches.length,
    table: tableName,
  });

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];

    const putRequests = batch.map((signal) => ({
      PutRequest: {
        Item: signal,
      },
    }));

    try {
      const command = new BatchWriteCommand({
        RequestItems: {
          [tableName]: putRequests,
        },
      });

      const result = await docClient.send(command);

      // Handle unprocessed items with a single retry
      const unprocessed = result.UnprocessedItems?.[tableName];
      if (unprocessed && unprocessed.length > 0) {
        logger.warn('Retrying unprocessed items', {
          batch: i + 1,
          unprocessedCount: unprocessed.length,
        });

        const retryCommand = new BatchWriteCommand({
          RequestItems: {
            [tableName]: unprocessed,
          },
        });

        const retryResult = await docClient.send(retryCommand);
        const stillUnprocessed = retryResult.UnprocessedItems?.[tableName];
        if (stillUnprocessed && stillUnprocessed.length > 0) {
          logger.error('Items still unprocessed after retry', {
            batch: i + 1,
            count: stillUnprocessed.length,
          });
        }
      }
    } catch (err) {
      logger.error('BatchWrite failed', {
        batch: i + 1,
        batchSize: batch.length,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  logger.info('DynamoDB write complete', { totalWritten: signals.length });
}
