import type {
	Attribute,
	InstrumentationScope,
	Resource,
	SpanId,
	TraceId,
} from "./common.js";

/** Standard OTEL severity levels */
export type SeverityText =
	| "TRACE"
	| "DEBUG"
	| "INFO"
	| "WARN"
	| "ERROR"
	| "FATAL"
	| "UNSPECIFIED";

/** Full log record as stored in the TUI */
export interface LogData {
	traceId: TraceId | "";
	spanId: SpanId | "";
	body: string;
	severityText: SeverityText;
	severityNumber: number;
	timeUnixNano: bigint;
	observedTimeUnixNano: bigint;
	attributes: Attribute[];
	droppedAttributesCount: number;
	resource: Resource;
	scope: InstrumentationScope;
	/** When the log was received by the collector */
	receivedAt: Date;
	/** Service name extracted from resource attributes */
	serviceName: string;
	/** Extracted from the event.name attribute, if present */
	eventName: string;
}
