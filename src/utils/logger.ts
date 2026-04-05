type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  service: string;
  [key: string]: unknown;
}

function formatEntry(level: LogLevel, message: string, context?: Record<string, unknown>): LogEntry {
  return {
    level,
    message,
    timestamp: new Date().toISOString(),
    service: 'trend-ingestion-service',
    ...context,
  };
}

function write(level: LogLevel, message: string, context?: Record<string, unknown>): void {
  const entry = formatEntry(level, message, context);
  const json = JSON.stringify(entry);

  switch (level) {
    case 'ERROR':
      console.error(json);
      break;
    case 'WARN':
      console.warn(json);
      break;
    case 'DEBUG':
      console.debug(json);
      break;
    default:
      console.log(json);
  }
}

export const logger = {
  info: (message: string, context?: Record<string, unknown>) => write('INFO', message, context),
  warn: (message: string, context?: Record<string, unknown>) => write('WARN', message, context),
  error: (message: string, context?: Record<string, unknown>) => write('ERROR', message, context),
  debug: (message: string, context?: Record<string, unknown>) => write('DEBUG', message, context),
};
