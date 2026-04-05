import { v4 as uuidv4 } from 'uuid';
import type { TrendSignal } from '@trend-merch/shared';
import type { SSMParams } from '../utils/ssm';
import { normalizeVelocity } from '../utils/velocity';
import { logger } from '../utils/logger';

const TIKTOK_RESEARCH_API_BASE = 'https://open.tiktokapis.com/v2';

interface TikTokHashtag {
  hashtag_name: string;
  view_count: number;
  video_count?: number;
}

interface TikTokTrendingResponse {
  data: {
    hashtags: TikTokHashtag[];
    cursor?: number;
    has_more?: boolean;
  };
}

export async function fetchTikTok(params: SSMParams): Promise<TrendSignal[]> {
  const apiKey = params['tiktok/api_key'];

  if (!apiKey) {
    logger.info('TikTok API key not configured in SSM, skipping');
    return [];
  }

  try {
    const response = await fetch(`${TIKTOK_RESEARCH_API_BASE}/research/hashtag/trending/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        count: 50,
      }),
    });

    if (!response.ok) {
      logger.warn(`TikTok API returned ${response.status}: ${response.statusText}`);
      return [];
    }

    const data = (await response.json()) as TikTokTrendingResponse;
    const hashtags = data.data?.hashtags ?? [];

    if (hashtags.length === 0) {
      logger.info('TikTok returned no trending hashtags');
      return [];
    }

    const maxViews = Math.max(...hashtags.map((h) => h.view_count), 1);
    const capturedAt = new Date().toISOString();

    const signals: TrendSignal[] = hashtags.map((hashtag) => ({
      signalId: uuidv4(),
      platform: 'tiktok' as const,
      capturedAt,
      rawPhrase: hashtag.hashtag_name,
      velocity: normalizeVelocity(hashtag.view_count, maxViews),
      engagementMetrics: {
        views: hashtag.view_count,
      },
      metadata: {
        videoCount: hashtag.video_count,
      },
      status: 'raw' as const,
    }));

    return signals;
  } catch (err) {
    logger.error('TikTok fetch failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}
