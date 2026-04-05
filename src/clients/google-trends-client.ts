import { v4 as uuidv4 } from 'uuid';
import type { TrendSignal } from '@trend-merch/shared';
import { normalizeVelocity } from '../utils/velocity';
import { logger } from '../utils/logger';

// google-trends-api is a CommonJS module without proper types
// eslint-disable-next-line @typescript-eslint/no-var-requires
const googleTrends = require('google-trends-api') as {
  dailyTrends: (opts: { geo: string }) => Promise<string>;
  realTimeTrends: (opts: { geo: string; category: string }) => Promise<string>;
};

interface DailyTrendItem {
  title: { query: string };
  formattedTraffic: string;
  articles?: Array<{ title: string; url: string }>;
}

interface DailyTrendsResponse {
  default: {
    trendingSearchesDays: Array<{
      trendingSearches: DailyTrendItem[];
    }>;
  };
}

interface RealTimeTrendItem {
  title: string;
  entityNames: string[];
  articles: Array<{ articleTitle: string; url: string }>;
}

interface RealTimeTrendsResponse {
  storySummaries: {
    trendingStories: RealTimeTrendItem[];
  };
}

/**
 * Parse traffic strings like "200K+" or "2M+" into numeric values.
 */
function parseTraffic(traffic: string): number {
  const cleaned = traffic.replace(/[+,]/g, '').trim();
  const multipliers: Record<string, number> = { K: 1_000, M: 1_000_000, B: 1_000_000_000 };

  for (const [suffix, multiplier] of Object.entries(multipliers)) {
    if (cleaned.endsWith(suffix)) {
      const num = parseFloat(cleaned.replace(suffix, ''));
      return isNaN(num) ? 0 : num * multiplier;
    }
  }

  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

export async function fetchGoogleTrends(): Promise<TrendSignal[]> {
  const signals: TrendSignal[] = [];
  const capturedAt = new Date().toISOString();

  // Daily trends
  try {
    const dailyRaw = await googleTrends.dailyTrends({ geo: 'US' });
    const dailyData = JSON.parse(dailyRaw) as DailyTrendsResponse;

    const allDailyItems: DailyTrendItem[] = [];
    for (const day of dailyData.default?.trendingSearchesDays ?? []) {
      allDailyItems.push(...(day.trendingSearches ?? []));
    }

    const maxTraffic = Math.max(...allDailyItems.map((t) => parseTraffic(t.formattedTraffic)), 1);

    for (const item of allDailyItems) {
      const traffic = parseTraffic(item.formattedTraffic);
      signals.push({
        signalId: uuidv4(),
        platform: 'google_trends',
        capturedAt,
        rawPhrase: item.title.query,
        velocity: normalizeVelocity(traffic, maxTraffic),
        sourceUrl: item.articles?.[0]?.url,
        engagementMetrics: {
          views: traffic,
        },
        metadata: {
          formattedTraffic: item.formattedTraffic,
          source: 'daily_trends',
        },
        status: 'raw',
      });
    }
  } catch (err) {
    logger.warn('Google Trends dailyTrends failed (expected — unofficial API)', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Real-time trends
  try {
    const realtimeRaw = await googleTrends.realTimeTrends({ geo: 'US', category: 'all' });
    const realtimeData = JSON.parse(realtimeRaw) as RealTimeTrendsResponse;

    const stories = realtimeData.storySummaries?.trendingStories ?? [];

    for (const story of stories) {
      signals.push({
        signalId: uuidv4(),
        platform: 'google_trends',
        capturedAt,
        rawPhrase: story.title,
        velocity: 50, // Real-time trends don't provide traffic numbers; use midpoint
        sourceUrl: story.articles?.[0]?.url,
        engagementMetrics: {},
        metadata: {
          entityNames: story.entityNames,
          source: 'realtime_trends',
        },
        status: 'raw',
      });
    }
  } catch (err) {
    logger.warn('Google Trends realTimeTrends failed (expected — unofficial API)', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return signals;
}
