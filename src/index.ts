// Types
export type {
	Attribute,
	AttributeValue,
	InstrumentationScope,
	Resource,
	ServiceName,
	TraceId,
	SpanId,
	SpanData,
	SpanEvent,
	SpanLink,
	SpanStatus,
	SpanStatusCode,
	MetricData,
	MetricType,
	AggregationTemporality,
	NumberDataPoint,
	HistogramDataPoint,
	Exemplar,
	LogData,
	SeverityText,
} from "./types/index.js";

export { SpanKind } from "./types/index.js";

// Utilities
export {
	DEFAULT_GRPC_PORT,
	DEFAULT_HTTP_PORT,
	DEFAULT_HOST,
	DEFAULT_MAX_SPANS,
	DEFAULT_MAX_METRICS,
	DEFAULT_MAX_LOGS,
	REFRESH_INTERVAL_MS,
	PAGE_IDS,
	formatTimestamp,
	formatDuration,
	nanosToMs,
	nanosToDate,
	getServiceColor,
	SEVERITY_COLORS,
	SPAN_KIND_LABELS,
	prettyJson,
	resolveBody,
} from "./utils/index.js";

export type { PageId } from "./utils/index.js";

// App component (for embedding in other Ink apps)
export { App } from "./components/App.js";
export type { AppProps } from "./components/App.js";
