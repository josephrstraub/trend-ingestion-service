import { SSMClient, GetParametersByPathCommand } from '@aws-sdk/client-ssm';
import { logger } from './logger';

export interface SSMParams {
  [key: string]: string;
}

const SSM_PATH_PREFIX = '/trend-merch/';

let cachedParams: SSMParams | null = null;

/**
 * Load all SSM parameters under /trend-merch/ and return them keyed by their
 * short name (e.g. "/trend-merch/reddit/client_id" -> "reddit/client_id").
 *
 * Results are cached for the lifetime of the Lambda execution context.
 */
export async function loadSSMParams(): Promise<SSMParams> {
  if (cachedParams) {
    return cachedParams;
  }

  const client = new SSMClient({});
  const params: SSMParams = {};
  let nextToken: string | undefined;

  try {
    do {
      const command = new GetParametersByPathCommand({
        Path: SSM_PATH_PREFIX,
        Recursive: true,
        WithDecryption: true,
        NextToken: nextToken,
      });

      const response = await client.send(command);

      for (const param of response.Parameters ?? []) {
        if (param.Name && param.Value) {
          const shortName = param.Name.replace(SSM_PATH_PREFIX, '');
          params[shortName] = param.Value;
        }
      }

      nextToken = response.NextToken;
    } while (nextToken);

    logger.info('SSM parameters loaded', { paramCount: Object.keys(params).length });
  } catch (err) {
    logger.error('Failed to load SSM parameters', {
      error: err instanceof Error ? err.message : String(err),
    });
    // Return empty params — individual clients will skip if their keys are missing
  }

  cachedParams = params;
  return params;
}

/**
 * Reset the cached params (useful for testing).
 */
export function resetSSMCache(): void {
  cachedParams = null;
}
