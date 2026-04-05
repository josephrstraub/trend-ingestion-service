import { v4 as uuidv4 } from 'uuid';
import type { TrendSignal } from '@trend-merch/shared';
import type { SSMParams } from '../utils/ssm';
import { normalizeVelocity } from '../utils/velocity';
import { logger } from '../utils/logger';

const X_API_BASE = 'https://api.twitter.com/2';

interface XTrend {
  name: string;
  tweet_volume: number | null;
  url?: string;
}

interface XTrendsResponse {
  data: XTrend[];
}

export async function fetchX(params: SSMParams): Promise<TrendSignal[]> {
  const bearerToken = params['x/bearer_token'];

  if (!bearerToken) {
    logger.info('X/Twitter bearer token not configured in SSM, skipping');
    return [];
  }

  try {
    // Fetch trending topics for US (WOEID 23424977)
    const response = await fetch(
      `${X_API_BASE}/trends/by/woeid/23424977`,
      {
        headers: {
          Authorization: `Bearer ${bearerToken}`,
        },
      },
    );

    if (!response.ok) {
      logger.warn(`X API returned ${response.status}: ${response.statusText}`);
      return [];
    }

    const data = (await response.json()) as XTrendsResponse;
    const trends = data.data ?? [];

    if (trends.length === 0) {
      logger.info('X returned no trending topics');
      return [];
    }

    const volumeTrends = trends.filter((t) => t.tweet_volume != null);
    const maxVolume = Math.max(...volumeTrends.map((t) => t.tweet_volume ?? 0), 1);
    const capturedAt = new Date().toISOString();

    const signals: TrendSignal[] = trends.map((trend) => ({
      signalId: uuidv4(),
      platform: 'x' as const,
      capturedAt,
      rawPhrase: trend.name,
      velocity: trend.tweet_volume != null
        ? normalizeVelocity(trend.tweet_volume, maxVolume)
        : 0,
      sourceUrl: trend.url,
      engagementMetrics: {
        ...(trend.tweet_volume != null ? { views: trend.tweet_volume } : {}),
      },
      metadata: {
        tweetVolume: trend.tweet_volume,
      },
      status: 'raw' as const,
    }));

    return signals;
  } catch (err) {
    logger.error('X fetch failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}
