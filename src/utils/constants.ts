/** Default port for OTLP gRPC receiver */
export const DEFAULT_GRPC_PORT = 4317;

/** Default port for OTLP HTTP receiver */
export const DEFAULT_HTTP_PORT = 4318;

/** Default listen host */
export const DEFAULT_HOST = "0.0.0.0";

/** Maximum number of spans to retain in memory */
export const DEFAULT_MAX_SPANS = 2000;

/** Maximum number of metric data points to retain in memory */
export const DEFAULT_MAX_METRICS = 5000;

/** Maximum number of log records to retain in memory */
export const DEFAULT_MAX_LOGS = 2000;

/** How often (ms) to refresh the TUI display */
export const REFRESH_INTERVAL_MS = 200;

/** Available page tabs */
export const PAGE_IDS = ["traces", "metrics", "logs", "topology"] as const;

/** Union type of page IDs */
export type PageId = (typeof PAGE_IDS)[number];
