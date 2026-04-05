import { v4 as uuidv4 } from 'uuid';
import type { TrendSignal } from '@trend-merch/shared';
import type { SSMParams } from '../utils/ssm';
import { normalizeVelocity } from '../utils/velocity';
import { logger } from '../utils/logger';
import { TARGET_SUBREDDITS } from '../data/target-subreddits';

const TOKEN_URL = 'https://www.reddit.com/api/v1/access_token';
const API_BASE = 'https://oauth.reddit.com';
const REQUEST_DELAY_MS = 100;

interface RedditPost {
  data: {
    title: string;
    ups: number;
    num_comments: number;
    permalink: string;
    subreddit: string;
    created_utc: number;
    url: string;
  };
}

interface RedditListing {
  data: {
    children: RedditPost[];
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getAccessToken(
  clientId: string,
  clientSecret: string,
  userAgent: string,
): Promise<string> {
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': userAgent,
    },
    body: 'grant_type=device_credentials&device_id=DO_NOT_TRACK_THIS_DEVICE',
  });

  if (!response.ok) {
    throw new Error(`Reddit auth failed: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as { access_token: string };
  return data.access_token;
}

async function fetchListing(
  path: string,
  token: string,
  userAgent: string,
): Promise<RedditPost[]> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': userAgent,
    },
  });

  if (!response.ok) {
    logger.warn(`Reddit API returned ${response.status} for ${path}`);
    return [];
  }

  const listing = (await response.json()) as RedditListing;
  return listing.data?.children ?? [];
}

export async function fetchReddit(params: SSMParams): Promise<TrendSignal[]> {
  const clientId = params['reddit/client_id'];
  const clientSecret = params['reddit/client_secret'];
  const userAgent = params['reddit/user_agent'] ?? 'trend-merch-bot/1.0';

  if (!clientId || !clientSecret) {
    logger.warn('Reddit credentials not configured in SSM, skipping');
    return [];
  }

  const token = await getAccessToken(clientId, clientSecret, userAgent);
  const allPosts: RedditPost[] = [];

  // Fetch hot posts from each target subreddit
  for (const sub of TARGET_SUBREDDITS) {
    try {
      const posts = await fetchListing(`/r/${sub}/hot.json?limit=25`, token, userAgent);
      allPosts.push(...posts);
      await delay(REQUEST_DELAY_MS);
    } catch (err) {
      logger.warn(`Failed to fetch /r/${sub}`, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Fetch rising posts from /r/all
  try {
    const rising = await fetchListing('/r/all/rising.json?limit=50', token, userAgent);
    allPosts.push(...rising);
  } catch (err) {
    logger.warn('Failed to fetch /r/all/rising', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Find max upvotes for velocity normalization
  const maxUps = Math.max(...allPosts.map((p) => p.data.ups), 1);
  const capturedAt = new Date().toISOString();

  const signals: TrendSignal[] = allPosts.map((post) => ({
    signalId: uuidv4(),
    platform: 'reddit' as const,
    capturedAt,
    rawPhrase: post.data.title,
    velocity: normalizeVelocity(post.data.ups, maxUps),
    sourceUrl: `https://reddit.com${post.data.permalink}`,
    engagementMetrics: {
      upvotes: post.data.ups,
      comments: post.data.num_comments,
    },
    metadata: {
      subreddit: post.data.subreddit,
      createdUtc: post.data.created_utc,
    },
    status: 'raw' as const,
  }));

  return signals;
}
