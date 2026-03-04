/**
 * Transforms raw OTLP data (JSON or decoded protobuf objects) into the
 * normalised application types defined in `../types/`.
 *
 * Handles both camelCase (OTLP JSON) and snake_case (decoded protobuf)
 * field names. Byte fields (trace_id, span_id) may arrive as
 * Uint8Array, Buffer, base64 string, or hex string.
 */
import type {
	Attribute,
	AttributeValue,
	InstrumentationScope,
	Resource,
	SpanId,
	TraceId,
} from "../types/index.js";
import { SpanKind } from "../types/index.js";
import type {
	SpanData,
	SpanEvent,
	SpanLink,
	SpanStatus,
	SpanStatusCode,
} from "../types/index.js";
import type {
	AggregationTemporality,
	Exemplar,
	HistogramDataPoint,
	MetricData,
	MetricType,
	NumberDataPoint,
} from "../types/index.js";
import type { LogData, SeverityText } from "../types/index.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Read a field by either camelCase or snake_case key. */
function field(obj: Record<string, unknown>, ...keys: string[]): unknown {
	for (const k of keys) {
		if (obj[k] !== undefined) return obj[k];
	}
	return undefined;
}

/**
 * Convert bytes (Uint8Array | Buffer | base64 string | hex string | number[])
 * to a lowercase hex string.
 */
function bytesToHex(value: unknown): string {
	if (value == null) return "";
	if (value instanceof Uint8Array || Buffer.isBuffer(value)) {
		return Buffer.from(value).toString("hex");
	}
	if (Array.isArray(value)) {
		// protobufjs may decode bytes as number[]
		return Buffer.from(value as number[]).toString("hex");
	}
	if (typeof value === "string") {
		// Could be hex already or base64
		if (/^[0-9a-fA-F]+$/.test(value)) return value.toLowerCase();
		// Attempt base64 decode
		try {
			return Buffer.from(value, "base64").toString("hex");
		} catch {
			return value.toLowerCase();
		}
	}
	return "";
}

/**
 * Parse a nanosecond timestamp. OTLP JSON sends them as decimal strings;
 * protobufjs may produce Long objects, numbers, or strings.
 */
function toNanos(value: unknown): bigint {
	if (value == null) return 0n;
	if (typeof value === "bigint") return value;
	if (typeof value === "string") {
		try {
			return BigInt(value);
		} catch {
			return 0n;
		}
	}
	if (typeof value === "number") return BigInt(value);
	// protobufjs Long
	if (
		typeof value === "object" &&
		value !== null &&
		"low" in value &&
		"high" in value
	) {
		const v = value as { low: number; high: number; unsigned?: boolean };
		const low = BigInt(v.low >>> 0);
		const high = BigInt(v.high >>> 0);
		return (high << 32n) | low;
	}
	return 0n;
}

/**
 * Convert an OTLP AnyValue to a plain JS value.
 * Handles both JSON (`{ stringValue: "x" }`) and protobuf decoded shapes.
 */
function anyValueToJs(av: Record<string, unknown> | null | undefined): string {
	if (av == null) return "";
	if (av.stringValue !== undefined) return String(av.stringValue);
	if (av.string_value !== undefined) return String(av.string_value);
	if (av.intValue !== undefined) return String(av.intValue);
	if (av.int_value !== undefined) return String(av.int_value);
	if (av.doubleValue !== undefined) return String(av.doubleValue);
	if (av.double_value !== undefined) return String(av.double_value);
	if (av.boolValue !== undefined) return String(av.boolValue);
	if (av.bool_value !== undefined) return String(av.bool_value);
	if (av.bytesValue !== undefined)
		return bytesToHex(av.bytesValue);
	if (av.bytes_value !== undefined)
		return bytesToHex(av.bytes_value);
	if (av.arrayValue || av.array_value) {
		const arr = (av.arrayValue ?? av.array_value) as Record<string, unknown>;
		const values = (arr.values ?? []) as Record<string, unknown>[];
		return JSON.stringify(values.map(anyValueToJs));
	}
	if (av.kvlistValue || av.kvlist_value) {
		const kv = (av.kvlistValue ?? av.kvlist_value) as Record<string, unknown>;
		const values = (kv.values ?? []) as Record<string, unknown>[];
		return JSON.stringify(parseAttributes(values));
	}
	return "";
}

/**
 * Convert an OTLP AnyValue to the rich AttributeValue union.
 */
function anyValueToAttributeValue(
	av: Record<string, unknown> | null | undefined,
): AttributeValue {
	if (av == null) return "";
	if (av.stringValue !== undefined) return String(av.stringValue);
	if (av.string_value !== undefined) return String(av.string_value);
	if (av.intValue !== undefined) return Number(av.intValue);
	if (av.int_value !== undefined) return Number(av.int_value);
	if (av.doubleValue !== undefined) return Number(av.doubleValue);
	if (av.double_value !== undefined) return Number(av.double_value);
	if (av.boolValue !== undefined) return Boolean(av.boolValue);
	if (av.bool_value !== undefined) return Boolean(av.bool_value);
	if (av.bytesValue !== undefined) return bytesToHex(av.bytesValue);
	if (av.bytes_value !== undefined) return bytesToHex(av.bytes_value);
	if (av.arrayValue || av.array_value) {
		const arr = (av.arrayValue ?? av.array_value) as Record<string, unknown>;
		const values = (arr.values ?? []) as Record<string, unknown>[];
		// Determine array element type from first element
		if (values.length === 0) return [] as string[];
		const first = values[0]!;
		if (first.stringValue !== undefined || first.string_value !== undefined) {
			return values.map((v) =>
				String(v.stringValue ?? v.string_value ?? ""),
			);
		}
		if (first.intValue !== undefined || first.int_value !== undefined) {
			return values.map((v) => Number(v.intValue ?? v.int_value ?? 0));
		}
		if (first.doubleValue !== undefined || first.double_value !== undefined) {
			return values.map((v) =>
				Number(v.doubleValue ?? v.double_value ?? 0),
			);
		}
		if (first.boolValue !== undefined || first.bool_value !== undefined) {
			return values.map((v) =>
				Boolean(v.boolValue ?? v.bool_value ?? false),
			);
		}
		// Fallback: stringify
		return values.map((v) => anyValueToJs(v));
	}
	if (av.kvlistValue || av.kvlist_value) {
		const kv = (av.kvlistValue ?? av.kvlist_value) as Record<string, unknown>;
		const values = (kv.values ?? []) as Record<string, unknown>[];
		return parseAttributes(values);
	}
	return "";
}

/**
 * Parse an array of OTLP KeyValue into Attribute[].
 */
function parseAttributes(raw: unknown): Attribute[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((kv: Record<string, unknown>) => ({
		key: String(kv.key ?? ""),
		value: anyValueToAttributeValue(
			(kv.value ?? null) as Record<string, unknown> | null,
		),
	}));
}

/**
 * Parse an OTLP Resource.
 */
function parseResource(raw: unknown): Resource {
	if (raw == null || typeof raw !== "object") {
		return { attributes: [], droppedAttributesCount: 0 };
	}
	const r = raw as Record<string, unknown>;
	return {
		attributes: parseAttributes(r.attributes),
		droppedAttributesCount: Number(
			field(r, "droppedAttributesCount", "dropped_attributes_count") ?? 0,
		),
	};
}

/**
 * Parse an OTLP InstrumentationScope.
 */
function parseScope(raw: unknown): InstrumentationScope {
	if (raw == null || typeof raw !== "object") {
		return { name: "", version: "", attributes: [] };
	}
	const s = raw as Record<string, unknown>;
	return {
		name: String(s.name ?? ""),
		version: String(s.version ?? ""),
		attributes: parseAttributes(s.attributes),
	};
}

/**
 * Extract service.name from resource attributes.
 */
function extractServiceName(resource: Resource): string {
	const attr = resource.attributes.find((a) => a.key === "service.name");
	if (attr) return String(attr.value);
	return "unknown";
}

// ---------------------------------------------------------------------------
// Span status helpers
// ---------------------------------------------------------------------------

const STATUS_CODE_MAP: Record<number, SpanStatusCode> = {
	0: "UNSET",
	1: "OK",
	2: "ERROR",
};

function parseSpanStatus(raw: unknown): SpanStatus {
	if (raw == null || typeof raw !== "object") {
		return { code: "UNSET", message: "" };
	}
	const s = raw as Record<string, unknown>;
	const code = Number(s.code ?? 0);
	return {
		code: STATUS_CODE_MAP[code] ?? "UNSET",
		message: String(s.message ?? ""),
	};
}

// ---------------------------------------------------------------------------
// SpanKind mapping
// ---------------------------------------------------------------------------

function toSpanKind(raw: unknown): SpanKind {
	const n = Number(raw ?? 0);
	if (n >= 0 && n <= 4) return n as SpanKind;
	return SpanKind.INTERNAL;
}

// ---------------------------------------------------------------------------
// parseTraceData
// ---------------------------------------------------------------------------

export function parseTraceData(raw: Record<string, unknown>): SpanData[] {
	const receivedAt = new Date();
	const spans: SpanData[] = [];

	const resourceSpansList = (field(
		raw,
		"resourceSpans",
		"resource_spans",
	) ?? []) as Record<string, unknown>[];

	for (const rs of resourceSpansList) {
		const resource = parseResource(rs.resource);
		const serviceName = extractServiceName(resource);

		const scopeSpansList = (field(
			rs,
			"scopeSpans",
			"scope_spans",
		) ?? []) as Record<string, unknown>[];

		for (const ss of scopeSpansList) {
			const scope = parseScope(ss.scope);
			const spanList = (ss.spans ?? []) as Record<string, unknown>[];

			for (const s of spanList) {
				const startNano = toNanos(
					field(s, "startTimeUnixNano", "start_time_unix_nano"),
				);
				const endNano = toNanos(
					field(s, "endTimeUnixNano", "end_time_unix_nano"),
				);
				const durationNano = endNano - startNano;
				const durationMs =
					Number(durationNano / 1_000_000n) +
					Number(durationNano % 1_000_000n) / 1_000_000;

				const events = (
					(s.events ?? []) as Record<string, unknown>[]
				).map(
					(e): SpanEvent => ({
						name: String(e.name ?? ""),
						timeUnixNano: toNanos(
							field(e, "timeUnixNano", "time_unix_nano"),
						),
						attributes: parseAttributes(e.attributes),
						droppedAttributesCount: Number(
							field(
								e,
								"droppedAttributesCount",
								"dropped_attributes_count",
							) ?? 0,
						),
					}),
				);

				const links = (
					(s.links ?? []) as Record<string, unknown>[]
				).map(
					(l): SpanLink => ({
						traceId: bytesToHex(
							field(l, "traceId", "trace_id"),
						) as TraceId,
						spanId: bytesToHex(
							field(l, "spanId", "span_id"),
						) as SpanId,
						traceState: String(
							field(l, "traceState", "trace_state") ?? "",
						),
						attributes: parseAttributes(l.attributes),
						droppedAttributesCount: Number(
							field(
								l,
								"droppedAttributesCount",
								"dropped_attributes_count",
							) ?? 0,
						),
					}),
				);

				spans.push({
					traceId: bytesToHex(
						field(s, "traceId", "trace_id"),
					) as TraceId,
					spanId: bytesToHex(
						field(s, "spanId", "span_id"),
					) as SpanId,
					parentSpanId: (bytesToHex(
						field(s, "parentSpanId", "parent_span_id"),
					) || "") as SpanId | "",
					traceState: String(
						field(s, "traceState", "trace_state") ?? "",
					),
					name: String(s.name ?? ""),
					kind: toSpanKind(s.kind),
					startTimeUnixNano: startNano,
					endTimeUnixNano: endNano,
					durationMs,
					status: parseSpanStatus(s.status),
					attributes: parseAttributes(s.attributes),
					droppedAttributesCount: Number(
						field(
							s,
							"droppedAttributesCount",
							"dropped_attributes_count",
						) ?? 0,
					),
					events,
					droppedEventsCount: Number(
						field(
							s,
							"droppedEventsCount",
							"dropped_events_count",
						) ?? 0,
					),
					links,
					droppedLinksCount: Number(
						field(
							s,
							"droppedLinksCount",
							"dropped_links_count",
						) ?? 0,
					),
					resource,
					scope,
					receivedAt,
					serviceName,
				});
			}
		}
	}

	return spans;
}

// ---------------------------------------------------------------------------
// parseMetricData
// ---------------------------------------------------------------------------

const AGGREGATION_TEMPORALITY_MAP: Record<number, AggregationTemporality> = {
	0: "UNSPECIFIED",
	1: "DELTA",
	2: "CUMULATIVE",
};

function parseExemplars(raw: unknown): Exemplar[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((e: Record<string, unknown>) => ({
		timeUnixNano: toNanos(field(e, "timeUnixNano", "time_unix_nano")),
		traceId: bytesToHex(field(e, "traceId", "trace_id")),
		spanId: bytesToHex(field(e, "spanId", "span_id")),
		value: Number(
			field(e, "asDouble", "as_double") ??
				field(e, "asInt", "as_int") ??
				0,
		),
		filteredAttributes: parseAttributes(
			field(e, "filteredAttributes", "filtered_attributes"),
		),
	}));
}

function parseNumberDataPoints(raw: unknown): NumberDataPoint[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((dp: Record<string, unknown>) => ({
		timeUnixNano: toNanos(field(dp, "timeUnixNano", "time_unix_nano")),
		startTimeUnixNano: toNanos(
			field(dp, "startTimeUnixNano", "start_time_unix_nano"),
		),
		value: Number(
			field(dp, "asDouble", "as_double") ??
				field(dp, "asInt", "as_int") ??
				0,
		),
		attributes: parseAttributes(dp.attributes),
		exemplars: parseExemplars(dp.exemplars),
	}));
}

function parseHistogramDataPoints(raw: unknown): HistogramDataPoint[] {
	if (!Array.isArray(raw)) return [];
	return raw.map((dp: Record<string, unknown>) => ({
		timeUnixNano: toNanos(field(dp, "timeUnixNano", "time_unix_nano")),
		startTimeUnixNano: toNanos(
			field(dp, "startTimeUnixNano", "start_time_unix_nano"),
		),
		count: Number(dp.count ?? 0),
		sum: Number(dp.sum ?? 0),
		min: Number(dp.min ?? 0),
		max: Number(dp.max ?? 0),
		bucketCounts: (
			(field(dp, "bucketCounts", "bucket_counts") ?? []) as unknown[]
		).map((v) => Number(v)),
		explicitBounds: (
			(field(dp, "explicitBounds", "explicit_bounds") ?? []) as unknown[]
		).map((v) => Number(v)),
		attributes: parseAttributes(dp.attributes),
		exemplars: parseExemplars(dp.exemplars),
	}));
}

function parseSingleMetric(
	m: Record<string, unknown>,
	resource: Resource,
	scope: InstrumentationScope,
	serviceName: string,
	receivedAt: Date,
): MetricData {
	let type: MetricType = "gauge";
	let dataPoints: NumberDataPoint[] | HistogramDataPoint[] = [];
	let aggregationTemporality: AggregationTemporality = "UNSPECIFIED";
	let isMonotonic = false;

	if (m.gauge) {
		type = "gauge";
		const g = m.gauge as Record<string, unknown>;
		dataPoints = parseNumberDataPoints(
			field(g, "dataPoints", "data_points"),
		);
	} else if (m.sum) {
		type = "sum";
		const s = m.sum as Record<string, unknown>;
		dataPoints = parseNumberDataPoints(
			field(s, "dataPoints", "data_points"),
		);
		aggregationTemporality =
			AGGREGATION_TEMPORALITY_MAP[
				Number(
					field(
						s,
						"aggregationTemporality",
						"aggregation_temporality",
					) ?? 0,
				)
			] ?? "UNSPECIFIED";
		isMonotonic = Boolean(
			field(s, "isMonotonic", "is_monotonic") ?? false,
		);
	} else if (m.histogram) {
		type = "histogram";
		const h = m.histogram as Record<string, unknown>;
		dataPoints = parseHistogramDataPoints(
			field(h, "dataPoints", "data_points"),
		);
		aggregationTemporality =
			AGGREGATION_TEMPORALITY_MAP[
				Number(
					field(
						h,
						"aggregationTemporality",
						"aggregation_temporality",
					) ?? 0,
				)
			] ?? "UNSPECIFIED";
	} else if (
		field(m, "exponentialHistogram", "exponential_histogram")
	) {
		type = "exponential_histogram";
		const eh = field(
			m,
			"exponentialHistogram",
			"exponential_histogram",
		) as Record<string, unknown>;
		dataPoints = parseHistogramDataPoints(
			field(eh, "dataPoints", "data_points"),
		);
		aggregationTemporality =
			AGGREGATION_TEMPORALITY_MAP[
				Number(
					field(
						eh,
						"aggregationTemporality",
						"aggregation_temporality",
					) ?? 0,
				)
			] ?? "UNSPECIFIED";
	} else if (m.summary) {
		type = "summary";
		const s = m.summary as Record<string, unknown>;
		// Summary data points look similar to number data points for our purposes
		dataPoints = parseNumberDataPoints(
			field(s, "dataPoints", "data_points"),
		);
	}

	return {
		name: String(m.name ?? ""),
		description: String(m.description ?? ""),
		unit: String(m.unit ?? ""),
		type,
		aggregationTemporality,
		isMonotonic,
		dataPoints,
		resource,
		scope,
		receivedAt,
		serviceName,
	};
}

export function parseMetricData(
	raw: Record<string, unknown>,
): MetricData[] {
	const receivedAt = new Date();
	const results: MetricData[] = [];

	const resourceMetricsList = (field(
		raw,
		"resourceMetrics",
		"resource_metrics",
	) ?? []) as Record<string, unknown>[];

	for (const rm of resourceMetricsList) {
		const resource = parseResource(rm.resource);
		const serviceName = extractServiceName(resource);

		const scopeMetricsList = (field(
			rm,
			"scopeMetrics",
			"scope_metrics",
		) ?? []) as Record<string, unknown>[];

		for (const sm of scopeMetricsList) {
			const scope = parseScope(sm.scope);
			const metricList = (sm.metrics ?? []) as Record<
				string,
				unknown
			>[];

			for (const m of metricList) {
				results.push(
					parseSingleMetric(m, resource, scope, serviceName, receivedAt),
				);
			}
		}
	}

	return results;
}

// ---------------------------------------------------------------------------
// parseLogData
// ---------------------------------------------------------------------------

const SEVERITY_MAP: Record<number, SeverityText> = {
	0: "UNSPECIFIED",
	1: "TRACE",
	2: "TRACE",
	3: "TRACE",
	4: "TRACE",
	5: "DEBUG",
	6: "DEBUG",
	7: "DEBUG",
	8: "DEBUG",
	9: "INFO",
	10: "INFO",
	11: "INFO",
	12: "INFO",
	13: "WARN",
	14: "WARN",
	15: "WARN",
	16: "WARN",
	17: "ERROR",
	18: "ERROR",
	19: "ERROR",
	20: "ERROR",
	21: "FATAL",
	22: "FATAL",
	23: "FATAL",
	24: "FATAL",
};

function normalizeSeverityText(
	text: unknown,
	number: number,
): SeverityText {
	if (typeof text === "string" && text.length > 0) {
		const upper = text.toUpperCase();
		// Map common variants
		if (upper.startsWith("TRACE")) return "TRACE";
		if (upper.startsWith("DEBUG")) return "DEBUG";
		if (upper.startsWith("INFO")) return "INFO";
		if (upper.startsWith("WARN")) return "WARN";
		if (upper.startsWith("ERROR") || upper.startsWith("ERR")) return "ERROR";
		if (upper.startsWith("FATAL")) return "FATAL";
		// Fall through to number-based lookup
	}
	return SEVERITY_MAP[number] ?? "UNSPECIFIED";
}

export function parseLogData(raw: Record<string, unknown>): LogData[] {
	const receivedAt = new Date();
	const results: LogData[] = [];

	const resourceLogsList = (field(
		raw,
		"resourceLogs",
		"resource_logs",
	) ?? []) as Record<string, unknown>[];

	for (const rl of resourceLogsList) {
		const resource = parseResource(rl.resource);
		const serviceName = extractServiceName(resource);

		const scopeLogsList = (field(
			rl,
			"scopeLogs",
			"scope_logs",
		) ?? []) as Record<string, unknown>[];

		for (const sl of scopeLogsList) {
			const scope = parseScope(sl.scope);
			const logRecordList = (field(
				sl,
				"logRecords",
				"log_records",
			) ?? []) as Record<string, unknown>[];

			for (const lr of logRecordList) {
				const severityNumber = Number(
					field(lr, "severityNumber", "severity_number") ?? 0,
				);
				const rawSeverityText = field(
					lr,
					"severityText",
					"severity_text",
				);
				const severityText = normalizeSeverityText(
					rawSeverityText,
					severityNumber,
				);

				const bodyValue = lr.body as
					| Record<string, unknown>
					| undefined;
				const body = anyValueToJs(bodyValue ?? null);

				const attributes = parseAttributes(lr.attributes);

				// Extract event.name from attributes if present
				const eventNameAttr = attributes.find(
					(a) => a.key === "event.name",
				);
				const eventName = eventNameAttr
					? String(eventNameAttr.value)
					: "";

				results.push({
					traceId: (bytesToHex(
						field(lr, "traceId", "trace_id"),
					) || "") as TraceId | "",
					spanId: (bytesToHex(
						field(lr, "spanId", "span_id"),
					) || "") as SpanId | "",
					body,
					severityText,
					severityNumber,
					timeUnixNano: toNanos(
						field(lr, "timeUnixNano", "time_unix_nano"),
					),
					observedTimeUnixNano: toNanos(
						field(
							lr,
							"observedTimeUnixNano",
							"observed_time_unix_nano",
						),
					),
					attributes,
					droppedAttributesCount: Number(
						field(
							lr,
							"droppedAttributesCount",
							"dropped_attributes_count",
						) ?? 0,
					),
					resource,
					scope,
					receivedAt,
					serviceName,
					eventName,
				});
			}
		}
	}

	return results;
}
