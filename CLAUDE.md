# trend-ingestion-service

**Phase 1 — Crawl**

Pulls raw signals from external platforms on a scheduled cycle and writes normalized records to DynamoDB. This is the entry point of the entire pipeline.

## Purpose

Poll Reddit (primary), Google Trends (secondary), and TikTok (tertiary) for trending content. Normalize signals into a common schema and write to the `trend_signals` DynamoDB table. Does not score, filter, or evaluate — only ingests and normalizes.

## Tech Stack

- Runtime: TypeScript (Node.js 20.x)
- IaC: AWS SAM (`template.yaml`)
- Trigger: EventBridge Scheduler (every 3 hours)
- Output: DynamoDB (`trend_signals` table)

## AWS Resources (own these in template.yaml)

- `TrendIngestionFunction` — Lambda, triggered by EventBridge Scheduler
- `TrendSignalsTable` — DynamoDB table (partition key: `signalId` UUID)
- `IngestionSchedule` — EventBridge Scheduler rule (every 3 hours)
- IAM role with least-privilege access to DynamoDB and SSM Parameter Store

## Inputs

- EventBridge scheduled event (no payload — Lambda fetches on its own schedule)
- External APIs: Reddit, Google Trends (pytrends), TikTok

## Output Schema (trend_signals table)

```typescript
interface TrendSignal {
  signalId: string;          // UUID
  platform: 'reddit' | 'google_trends' | 'tiktok' | 'x';
  capturedAt: string;        // ISO 8601
  rawPhrase: string;         // the trending text/keyword
  velocity: number;          // platform-native engagement metric, normalized 0–100
  sourceUrl?: string;        // permalink or thread URL
  engagementMetrics: {
    upvotes?: number;
    comments?: number;
    views?: number;
    shares?: number;
  };
  metadata: Record<string, unknown>; // platform-specific extras
  status: 'raw';             // always 'raw' on write; scoring service owns status transitions
}
```

## Environment Variables (SSM Parameter Store)

```
/trend-merch/reddit/client_id
/trend-merch/reddit/client_secret
/trend-merch/reddit/user_agent
/trend-merch/tiktok/api_key
```

Google Trends via `pytrends` requires no credentials (unofficial scraper — see risk notes below).

## Implementation Order

Build and validate sources in this order:
1. Reddit (richest signal, cheapest — free tier likely sufficient)
2. Google Trends via pytrends
3. TikTok public hashtag data
4. X/Twitter (directional only — Basic API tier, thin integration)

## Key Constraints

- This service only writes. It does not read from `trend_signals` or trigger downstream services.
- Downstream triggering is handled by DynamoDB Streams → trend-aggregation-service.
- Graceful degradation: if a single source fails, log the error and continue with remaining sources. Do not let one API failure block the full ingestion run.
- pytrends is an unofficial Google Trends scraper — it rate-limits and breaks. If it throws, catch, log, and skip. Do not retry in the same invocation.

## Local Development

```bash
sam build
sam local invoke TrendIngestionFunction --env-vars env.json
```

Create a local `env.json` with SSM values substituted for local testing. Do not commit `env.json`.

## References

- TDD Section 3 (TrendIngestionService)
- TDD Section 4.2 (Data Source Strategy)
- TDD Section 10.1 (External APIs)
- TDD Section 17 (Failure Handling)
