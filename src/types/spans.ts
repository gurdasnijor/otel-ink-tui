import type {
	Attribute,
	InstrumentationScope,
	Resource,
	SpanId,
	TraceId,
} from "./common.js";

/** OTEL span kind */
export enum SpanKind {
	INTERNAL = 0,
	SERVER = 1,
	CLIENT = 2,
	PRODUCER = 3,
	CONSUMER = 4,
}

/** Status code of a span */
export type SpanStatusCode = "UNSET" | "OK" | "ERROR";

/** Status attached to a span */
export interface SpanStatus {
	code: SpanStatusCode;
	message: string;
}

/** An event recorded during the span's lifetime */
export interface SpanEvent {
	name: string;
	timeUnixNano: bigint;
	attributes: Attribute[];
	droppedAttributesCount: number;
}

/** A link to another span, possibly in a different trace */
export interface SpanLink {
	traceId: TraceId;
	spanId: SpanId;
	traceState: string;
	attributes: Attribute[];
	droppedAttributesCount: number;
}

/** Full span data as stored in the TUI */
export interface SpanData {
	traceId: TraceId;
	spanId: SpanId;
	parentSpanId: SpanId | "";
	traceState: string;
	name: string;
	kind: SpanKind;
	startTimeUnixNano: bigint;
	endTimeUnixNano: bigint;
	/** Duration in milliseconds, computed from start/end nanos */
	durationMs: number;
	status: SpanStatus;
	attributes: Attribute[];
	droppedAttributesCount: number;
	events: SpanEvent[];
	droppedEventsCount: number;
	links: SpanLink[];
	droppedLinksCount: number;
	resource: Resource;
	scope: InstrumentationScope;
	/** When the span was received by the collector */
	receivedAt: Date;
	/** Service name extracted from resource attributes */
	serviceName: string;
}
