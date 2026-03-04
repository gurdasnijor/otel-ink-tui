import type {
	SpanData,
	LogData,
	MetricData,
	Attribute,
	Resource,
	InstrumentationScope,
	SpanStatusCode,
	SeverityText,
	MetricType,
	AggregationTemporality,
	NumberDataPoint,
	HistogramDataPoint,
} from "../types/index.js"
import { SpanKind } from "../types/index.js"
import type { TraceId, SpanId } from "../types/index.js"

// ---------------------------------------------------------------------------
// BetterStack response shapes
//
// BetterStack Telemetry ingests standard OTLP data. Their query API returns
// data in an enriched format that wraps the original OTEL fields.
// The parser handles both:
//   1. BetterStack's enriched format (with metadata envelope)
//   2. Raw OTLP JSON format (pass-through from OTEL collectors)
// ---------------------------------------------------------------------------

/**
 * Parse a BetterStack API response into LogData[].
 *
 * Expected response shape:
 * ```json
 * {
 *   "data": [
 *     {
 *       "dt": "2024-01-01T00:00:00.000Z",
 *       "message": "log body",
 *       "level": "info",
 *       "otel.trace_id": "abc123...",
 *       "otel.span_id": "def456...",
 *       "otel.severity_number": 9,
 *       "otel.severity_text": "INFO",
 *       "otel.timestamp": "2024-01-01T00:00:00.000000000Z",
 *       "otel.observed_timestamp": "2024-01-01T00:00:00.000000001Z",
 *       "resource.service.name": "my-service",
 *       "resource.*": "...",
 *       "scope.name": "...",
 *       "scope.version": "...",
 *       ...attributes
 *     }
 *   ]
 * }
 * ```
 */
export function parseBetterStackLogs(response: unknown): LogData[] {
	const items = extractDataArray(response)
	const logs: LogData[] = []

	for (const item of items) {
		try {
			logs.push(parseLogRecord(item))
		} catch {
			// Skip malformed records
		}
	}

	return logs
}

/**
 * Parse a BetterStack API response into SpanData[].
 *
 * Expected response shape:
 * ```json
 * {
 *   "data": [
 *     {
 *       "otel.trace_id": "abc123...",
 *       "otel.span_id": "def456...",
 *       "otel.parent_span_id": "ghi789...",
 *       "otel.name": "HTTP GET /api/users",
 *       "otel.kind": 2,
 *       "otel.status_code": "OK",
 *       "otel.status_message": "",
 *       "otel.start_time": "2024-01-01T00:00:00.000000000Z",
 *       "otel.end_time": "2024-01-01T00:00:00.050000000Z",
 *       "resource.service.name": "my-service",
 *       ...attributes
 *     }
 *   ]
 * }
 * ```
 *
 * Also handles raw OTLP JSON format where each item has traceId, spanId, etc.
 */
export function parseBetterStackTraces(response: unknown): SpanData[] {
	const items = extractDataArray(response)
	const spans: SpanData[] = []

	for (const item of items) {
		try {
			spans.push(parseSpanRecord(item))
		} catch {
			// Skip malformed records
		}
	}

	return spans
}

/**
 * Parse a BetterStack API response into MetricData[].
 *
 * Expected response shape:
 * ```json
 * {
 *   "data": [
 *     {
 *       "otel.metric.name": "http.server.duration",
 *       "otel.metric.description": "...",
 *       "otel.metric.unit": "ms",
 *       "otel.metric.type": "histogram",
 *       "resource.service.name": "my-service",
 *       "value": 42.5,
 *       "dt": "2024-01-01T00:00:00.000Z",
 *       ...attributes
 *     }
 *   ]
 * }
 * ```
 */
export function parseBetterStackMetrics(response: unknown): MetricData[] {
	const items = extractDataArray(response)
	const metrics: MetricData[] = []

	for (const item of items) {
		try {
			metrics.push(parseMetricRecord(item))
		} catch {
			// Skip malformed records
		}
	}

	return metrics
}

// ---------------------------------------------------------------------------
// Internal parsers
// ---------------------------------------------------------------------------

function parseLogRecord(item: Record<string, unknown>): LogData {
	const now = new Date()

	// Extract timestamps
	const timeNano = parseTimestampToNanos(
		item["otel.timestamp"] ?? item.dt ?? item.timestamp,
	)
	const observedTimeNano = parseTimestampToNanos(
		item["otel.observed_timestamp"] ?? item.dt ?? item.timestamp,
	)

	// Extract trace/span correlation
	const traceId = asString(
		item["otel.trace_id"] ?? item.traceId ?? item.trace_id ?? "",
	) as TraceId | ""
	const spanId = asString(
		item["otel.span_id"] ?? item.spanId ?? item.span_id ?? "",
	) as SpanId | ""

	// Extract severity
	const severityText = normalizeSeverityText(
		asString(
			item["otel.severity_text"] ??
				item.level ??
				item.severity ??
				"UNSPECIFIED",
		),
	)
	const severityNumber = asNumber(
		item["otel.severity_number"] ??
			item.severity_number ??
			severityTextToNumber(severityText),
	)

	// Extract body
	const body = asString(
		item.message ?? item.body ?? item["otel.body"] ?? item.msg ?? "",
	)

	// Extract resource and scope
	const resource = extractResource(item)
	const scope = extractScope(item)
	const serviceName = extractServiceName(item, resource)

	// Extract remaining attributes (exclude known fields)
	const attributes = extractAttributes(item, KNOWN_LOG_FIELDS)

	// Extract event name
	const eventName = asString(
		item["event.name"] ?? item["otel.event_name"] ?? "",
	)

	return {
		traceId,
		spanId,
		body,
		severityText,
		severityNumber,
		timeUnixNano: timeNano,
		observedTimeUnixNano: observedTimeNano,
		attributes,
		droppedAttributesCount: 0,
		resource,
		scope,
		receivedAt: now,
		serviceName,
		eventName,
	}
}

function parseSpanRecord(item: Record<string, unknown>): SpanData {
	const now = new Date()

	// Extract IDs
	const traceId = asString(
		item["otel.trace_id"] ?? item.traceId ?? item.trace_id ?? "",
	) as TraceId
	const spanId = asString(
		item["otel.span_id"] ?? item.spanId ?? item.span_id ?? "",
	) as SpanId
	const parentSpanId = asString(
		item["otel.parent_span_id"] ??
			item.parentSpanId ??
			item.parent_span_id ??
			"",
	) as SpanId | ""

	// Extract timing
	const startTimeUnixNano = parseTimestampToNanos(
		item["otel.start_time"] ??
			item.startTimeUnixNano ??
			item.start_time ??
			item.dt,
	)
	const endTimeUnixNano = parseTimestampToNanos(
		item["otel.end_time"] ?? item.endTimeUnixNano ?? item.end_time ?? item.dt,
	)
	const durationMs = Number(endTimeUnixNano - startTimeUnixNano) / 1_000_000

	// Extract name and kind
	const name = asString(item["otel.name"] ?? item.name ?? item.span_name ?? "")
	const kind = parseSpanKind(item["otel.kind"] ?? item.kind ?? item.span_kind)

	// Extract status
	const statusCode = normalizeStatusCode(
		asString(
			item["otel.status_code"] ??
				item.statusCode ??
				item.status_code ??
				"UNSET",
		),
	)
	const statusMessage = asString(
		item["otel.status_message"] ??
			item.statusMessage ??
			item.status_message ??
			"",
	)

	// Extract trace state
	const traceState = asString(item["otel.trace_state"] ?? item.traceState ?? "")

	// Extract resource and scope
	const resource = extractResource(item)
	const scope = extractScope(item)
	const serviceName = extractServiceName(item, resource)

	// Extract attributes
	const attributes = extractAttributes(item, KNOWN_SPAN_FIELDS)

	// Extract events
	const events = parseSpanEvents(item.events ?? item["otel.events"])

	// Extract links
	const links = parseSpanLinks(item.links ?? item["otel.links"])

	return {
		traceId,
		spanId,
		parentSpanId,
		traceState,
		name,
		kind,
		startTimeUnixNano,
		endTimeUnixNano,
		durationMs: Math.max(0, durationMs),
		status: { code: statusCode, message: statusMessage },
		attributes,
		droppedAttributesCount: 0,
		events,
		droppedEventsCount: 0,
		links,
		droppedLinksCount: 0,
		resource,
		scope,
		receivedAt: now,
		serviceName,
	}
}

function parseMetricRecord(item: Record<string, unknown>): MetricData {
	const now = new Date()

	// Extract metric identity
	const name = asString(
		item["otel.metric.name"] ?? item.name ?? item.metric_name ?? "",
	)
	const description = asString(
		item["otel.metric.description"] ?? item.description ?? "",
	)
	const unit = asString(item["otel.metric.unit"] ?? item.unit ?? "")
	const type = normalizeMetricType(
		asString(
			item["otel.metric.type"] ?? item.type ?? item.metric_type ?? "gauge",
		),
	)

	// Extract aggregation temporality
	const aggregationTemporality = normalizeAggregationTemporality(
		asString(
			item["otel.metric.aggregation_temporality"] ??
				item.aggregation_temporality ??
				"UNSPECIFIED",
		),
	)

	const isMonotonic = asBool(
		item["otel.metric.is_monotonic"] ?? item.is_monotonic ?? false,
	)

	// Extract resource and scope
	const resource = extractResource(item)
	const scope = extractScope(item)
	const serviceName = extractServiceName(item, resource)

	// Build data points
	const dataPoints = parseDataPoints(item, type)

	return {
		name,
		description,
		unit,
		type,
		aggregationTemporality,
		isMonotonic,
		dataPoints,
		resource,
		scope,
		receivedAt: now,
		serviceName,
	}
}

// ---------------------------------------------------------------------------
// Extraction helpers
// ---------------------------------------------------------------------------

/**
 * Extract the `data` array from a BetterStack API response.
 * Handles various response shapes gracefully.
 */
function extractDataArray(response: unknown): Array<Record<string, unknown>> {
	if (!response || typeof response !== "object") return []

	const obj = response as Record<string, unknown>

	// Standard shape: { data: [...] }
	if (Array.isArray(obj.data)) {
		return obj.data.filter(
			(item): item is Record<string, unknown> =>
				item !== null && typeof item === "object",
		)
	}

	// Direct array response
	if (Array.isArray(response)) {
		return (response as unknown[]).filter(
			(item): item is Record<string, unknown> =>
				item !== null && typeof item === "object",
		)
	}

	// OTLP-like response: { resourceSpans: [...] } or { resourceLogs: [...] }
	if (Array.isArray(obj.resourceSpans)) {
		return flattenOtlpResourceSpans(obj.resourceSpans as unknown[])
	}
	if (Array.isArray(obj.resourceLogs)) {
		return flattenOtlpResourceLogs(obj.resourceLogs as unknown[])
	}

	return []
}

/**
 * Flatten OTLP resourceSpans format into flat records.
 */
function flattenOtlpResourceSpans(
	resourceSpans: unknown[],
): Array<Record<string, unknown>> {
	const result: Array<Record<string, unknown>> = []

	for (const rs of resourceSpans) {
		if (!rs || typeof rs !== "object") continue
		const rsObj = rs as Record<string, unknown>
		const resource = rsObj.resource as Record<string, unknown> | undefined
		const scopeSpans = rsObj.scopeSpans as unknown[] | undefined

		if (!Array.isArray(scopeSpans)) continue

		for (const ss of scopeSpans) {
			if (!ss || typeof ss !== "object") continue
			const ssObj = ss as Record<string, unknown>
			const scope = ssObj.scope as Record<string, unknown> | undefined
			const spans = ssObj.spans as unknown[] | undefined

			if (!Array.isArray(spans)) continue

			for (const span of spans) {
				if (!span || typeof span !== "object") continue
				const spanObj = span as Record<string, unknown>

				// Merge resource and scope info into the span record
				result.push({
					...spanObj,
					_resource: resource,
					_scope: scope,
				})
			}
		}
	}

	return result
}

/**
 * Flatten OTLP resourceLogs format into flat records.
 */
function flattenOtlpResourceLogs(
	resourceLogs: unknown[],
): Array<Record<string, unknown>> {
	const result: Array<Record<string, unknown>> = []

	for (const rl of resourceLogs) {
		if (!rl || typeof rl !== "object") continue
		const rlObj = rl as Record<string, unknown>
		const resource = rlObj.resource as Record<string, unknown> | undefined
		const scopeLogs = rlObj.scopeLogs as unknown[] | undefined

		if (!Array.isArray(scopeLogs)) continue

		for (const sl of scopeLogs) {
			if (!sl || typeof sl !== "object") continue
			const slObj = sl as Record<string, unknown>
			const scope = slObj.scope as Record<string, unknown> | undefined
			const logRecords = slObj.logRecords as unknown[] | undefined

			if (!Array.isArray(logRecords)) continue

			for (const logRecord of logRecords) {
				if (!logRecord || typeof logRecord !== "object") continue
				const logObj = logRecord as Record<string, unknown>

				result.push({
					...logObj,
					_resource: resource,
					_scope: scope,
				})
			}
		}
	}

	return result
}

/**
 * Extract resource attributes from a BetterStack record.
 */
function extractResource(item: Record<string, unknown>): Resource {
	const attributes: Attribute[] = []

	// Check for embedded OTLP resource
	if (item._resource && typeof item._resource === "object") {
		const resourceObj = item._resource as Record<string, unknown>
		const attrs = resourceObj.attributes
		if (Array.isArray(attrs)) {
			return {
				attributes: parseOtlpAttributes(attrs),
				droppedAttributesCount: asNumber(
					resourceObj.droppedAttributesCount ?? 0,
				),
			}
		}
	}

	// Extract resource.* prefixed fields from BetterStack enriched format
	for (const [key, value] of Object.entries(item)) {
		if (key.startsWith("resource.")) {
			const attrKey = key.slice("resource.".length)
			attributes.push({
				key: attrKey,
				value: toAttributeValue(value),
			})
		}
	}

	return { attributes, droppedAttributesCount: 0 }
}

/**
 * Extract instrumentation scope from a BetterStack record.
 */
function extractScope(item: Record<string, unknown>): InstrumentationScope {
	// Check for embedded OTLP scope
	if (item._scope && typeof item._scope === "object") {
		const scopeObj = item._scope as Record<string, unknown>
		return {
			name: asString(scopeObj.name ?? ""),
			version: asString(scopeObj.version ?? ""),
			attributes: Array.isArray(scopeObj.attributes)
				? parseOtlpAttributes(scopeObj.attributes)
				: [],
		}
	}

	return {
		name: asString(item["scope.name"] ?? item["otel.scope.name"] ?? ""),
		version: asString(
			item["scope.version"] ?? item["otel.scope.version"] ?? "",
		),
		attributes: [],
	}
}

/**
 * Extract the service name from a record, checking multiple locations.
 */
function extractServiceName(
	item: Record<string, unknown>,
	resource: Resource,
): string {
	// Check direct fields first
	const directName =
		item["resource.service.name"] ??
		item["service.name"] ??
		item.service_name ??
		item.serviceName

	if (directName && typeof directName === "string" && directName !== "") {
		return directName
	}

	// Check resource attributes
	for (const attr of resource.attributes) {
		if (attr.key === "service.name" && typeof attr.value === "string") {
			return attr.value
		}
	}

	return "unknown"
}

/**
 * Extract remaining attributes from a BetterStack record,
 * excluding known structural fields.
 */
function extractAttributes(
	item: Record<string, unknown>,
	knownFields: Set<string>,
): Attribute[] {
	const attributes: Attribute[] = []

	// Check for OTLP-style attributes array
	if (Array.isArray(item.attributes)) {
		return parseOtlpAttributes(item.attributes)
	}

	// Extract from flat BetterStack format
	for (const [key, value] of Object.entries(item)) {
		if (knownFields.has(key)) continue
		if (key.startsWith("resource.")) continue
		if (key.startsWith("scope.")) continue
		if (key.startsWith("otel.")) continue
		if (key.startsWith("_")) continue

		attributes.push({
			key,
			value: toAttributeValue(value),
		})
	}

	return attributes
}

/**
 * Parse OTLP-format attributes array into Attribute[].
 */
function parseOtlpAttributes(attrs: unknown[]): Attribute[] {
	const result: Attribute[] = []

	for (const attr of attrs) {
		if (!attr || typeof attr !== "object") continue
		const attrObj = attr as Record<string, unknown>

		const key = asString(attrObj.key ?? "")
		if (!key) continue

		// OTLP attribute values are wrapped: { stringValue: "..." }, { intValue: 42 }, etc.
		const rawValue = attrObj.value
		const value = unwrapOtlpValue(rawValue)

		result.push({ key, value })
	}

	return result
}

/**
 * Unwrap an OTLP-format attribute value.
 */
function unwrapOtlpValue(value: unknown): string | number | boolean {
	if (value === null || value === undefined) return ""
	if (typeof value !== "object")
		return toAttributeValue(value) as string | number | boolean

	const obj = value as Record<string, unknown>

	if ("stringValue" in obj) return asString(obj.stringValue)
	if ("intValue" in obj) return asNumber(obj.intValue)
	if ("doubleValue" in obj) return asNumber(obj.doubleValue)
	if ("boolValue" in obj) return asBool(obj.boolValue)

	// Array values
	if ("arrayValue" in obj) {
		const arrObj = obj.arrayValue as Record<string, unknown>
		if (Array.isArray(arrObj?.values)) {
			return String((arrObj.values as unknown[]).map(unwrapOtlpValue))
		}
	}

	return JSON.stringify(value)
}

// ---------------------------------------------------------------------------
// Span events and links
// ---------------------------------------------------------------------------

function parseSpanEvents(raw: unknown): SpanData["events"] {
	if (!Array.isArray(raw)) return []

	return raw
		.filter(
			(e): e is Record<string, unknown> => e !== null && typeof e === "object",
		)
		.map(e => ({
			name: asString(e.name ?? ""),
			timeUnixNano: parseTimestampToNanos(e.timeUnixNano ?? e.time),
			attributes: Array.isArray(e.attributes)
				? parseOtlpAttributes(e.attributes)
				: [],
			droppedAttributesCount: asNumber(e.droppedAttributesCount ?? 0),
		}))
}

function parseSpanLinks(raw: unknown): SpanData["links"] {
	if (!Array.isArray(raw)) return []

	return raw
		.filter(
			(l): l is Record<string, unknown> => l !== null && typeof l === "object",
		)
		.map(l => ({
			traceId: asString(l.traceId ?? "") as TraceId,
			spanId: asString(l.spanId ?? "") as SpanId,
			traceState: asString(l.traceState ?? ""),
			attributes: Array.isArray(l.attributes)
				? parseOtlpAttributes(l.attributes)
				: [],
			droppedAttributesCount: asNumber(l.droppedAttributesCount ?? 0),
		}))
}

// ---------------------------------------------------------------------------
// Metric data points
// ---------------------------------------------------------------------------

function parseDataPoints(
	item: Record<string, unknown>,
	type: MetricType,
): NumberDataPoint[] | HistogramDataPoint[] {
	// Check for explicit data points array
	const rawPoints = item.dataPoints ?? item.data_points
	if (Array.isArray(rawPoints)) {
		if (type === "histogram" || type === "exponential_histogram") {
			return rawPoints
				.filter(
					(p): p is Record<string, unknown> =>
						p !== null && typeof p === "object",
				)
				.map(parseHistogramDataPoint)
		}
		return rawPoints
			.filter(
				(p): p is Record<string, unknown> =>
					p !== null && typeof p === "object",
			)
			.map(parseNumberDataPoint)
	}

	// Single data point from flat record
	const timeNano = parseTimestampToNanos(item.dt ?? item.timestamp)
	const value = asNumber(item.value ?? item["otel.metric.value"] ?? 0)

	const attrs = extractAttributes(item, KNOWN_METRIC_FIELDS)

	if (type === "histogram" || type === "exponential_histogram") {
		const histPoint: HistogramDataPoint = {
			timeUnixNano: timeNano,
			startTimeUnixNano: timeNano,
			count: asNumber(item.count ?? 1),
			sum: value,
			min: asNumber(item.min ?? value),
			max: asNumber(item.max ?? value),
			bucketCounts: parseNumberArray(item.bucket_counts ?? item.bucketCounts),
			explicitBounds: parseNumberArray(
				item.explicit_bounds ?? item.explicitBounds,
			),
			attributes: attrs,
			exemplars: [],
		}
		return [histPoint]
	}

	const numPoint: NumberDataPoint = {
		timeUnixNano: timeNano,
		startTimeUnixNano: timeNano,
		value,
		attributes: attrs,
		exemplars: [],
	}

	return [numPoint]
}

function parseNumberDataPoint(raw: Record<string, unknown>): NumberDataPoint {
	return {
		timeUnixNano: parseTimestampToNanos(raw.timeUnixNano ?? raw.time),
		startTimeUnixNano: parseTimestampToNanos(
			raw.startTimeUnixNano ?? raw.start_time ?? raw.timeUnixNano,
		),
		value: asNumber(raw.value ?? raw.asDouble ?? raw.asInt ?? 0),
		attributes: Array.isArray(raw.attributes)
			? parseOtlpAttributes(raw.attributes)
			: [],
		exemplars: [],
	}
}

function parseHistogramDataPoint(
	raw: Record<string, unknown>,
): HistogramDataPoint {
	return {
		timeUnixNano: parseTimestampToNanos(raw.timeUnixNano ?? raw.time),
		startTimeUnixNano: parseTimestampToNanos(
			raw.startTimeUnixNano ?? raw.start_time,
		),
		count: asNumber(raw.count ?? 0),
		sum: asNumber(raw.sum ?? 0),
		min: asNumber(raw.min ?? 0),
		max: asNumber(raw.max ?? 0),
		bucketCounts: parseNumberArray(raw.bucketCounts ?? raw.bucket_counts),
		explicitBounds: parseNumberArray(raw.explicitBounds ?? raw.explicit_bounds),
		attributes: Array.isArray(raw.attributes)
			? parseOtlpAttributes(raw.attributes)
			: [],
		exemplars: [],
	}
}

function parseNumberArray(raw: unknown): number[] {
	if (!Array.isArray(raw)) return []
	return raw.map(v => asNumber(v))
}

// ---------------------------------------------------------------------------
// Type conversions and normalizations
// ---------------------------------------------------------------------------

/**
 * Parse a timestamp value into nanoseconds as a BigInt.
 * Handles ISO strings, Unix ms, Unix ns (as string or bigint), and Date objects.
 */
function parseTimestampToNanos(value: unknown): bigint {
	if (value === null || value === undefined) {
		return BigInt(Date.now()) * 1_000_000n
	}

	if (typeof value === "bigint") return value

	if (typeof value === "string") {
		// Already nanosecond string (16+ digits)
		if (/^\d{16,}$/.test(value)) {
			return BigInt(value)
		}

		// Millisecond timestamp string (13 digits)
		if (/^\d{13}$/.test(value)) {
			return BigInt(value) * 1_000_000n
		}

		// Second timestamp string (10 digits)
		if (/^\d{10}$/.test(value)) {
			return BigInt(value) * 1_000_000_000n
		}

		// ISO 8601 string
		const date = new Date(value)
		if (!Number.isNaN(date.getTime())) {
			return BigInt(date.getTime()) * 1_000_000n
		}
	}

	if (typeof value === "number") {
		// If the number is large enough to be nanoseconds (> year 2000 in ns)
		if (value > 1_000_000_000_000_000) {
			return BigInt(Math.floor(value))
		}
		// Milliseconds
		if (value > 1_000_000_000_000) {
			return BigInt(Math.floor(value)) * 1_000_000n
		}
		// Seconds
		if (value > 1_000_000_000) {
			return BigInt(Math.floor(value)) * 1_000_000_000n
		}
	}

	if (value instanceof Date) {
		return BigInt(value.getTime()) * 1_000_000n
	}

	return BigInt(Date.now()) * 1_000_000n
}

function normalizeStatusCode(raw: string): SpanStatusCode {
	const upper = raw.toUpperCase().trim()
	if (upper === "OK") return "OK"
	if (upper === "ERROR") return "ERROR"
	return "UNSET"
}

function normalizeSeverityText(raw: string): SeverityText {
	const upper = raw.toUpperCase().trim()
	switch (upper) {
		case "TRACE":
			return "TRACE"
		case "DEBUG":
			return "DEBUG"
		case "INFO":
		case "INFORMATION":
		case "LOG":
			return "INFO"
		case "WARN":
		case "WARNING":
			return "WARN"
		case "ERROR":
		case "ERR":
		case "CRITICAL":
			return "ERROR"
		case "FATAL":
		case "EMERGENCY":
		case "ALERT":
			return "FATAL"
		default:
			return "UNSPECIFIED"
	}
}

function severityTextToNumber(text: SeverityText): number {
	switch (text) {
		case "TRACE":
			return 1
		case "DEBUG":
			return 5
		case "INFO":
			return 9
		case "WARN":
			return 13
		case "ERROR":
			return 17
		case "FATAL":
			return 21
		case "UNSPECIFIED":
			return 0
	}
}

function parseSpanKind(raw: unknown): SpanKind {
	if (typeof raw === "number") {
		if (raw >= 0 && raw <= 4) return raw as SpanKind
		return SpanKind.INTERNAL
	}

	if (typeof raw === "string") {
		const upper = raw.toUpperCase().trim()
		switch (upper) {
			case "SERVER":
			case "SPAN_KIND_SERVER":
				return SpanKind.SERVER
			case "CLIENT":
			case "SPAN_KIND_CLIENT":
				return SpanKind.CLIENT
			case "PRODUCER":
			case "SPAN_KIND_PRODUCER":
				return SpanKind.PRODUCER
			case "CONSUMER":
			case "SPAN_KIND_CONSUMER":
				return SpanKind.CONSUMER
			default:
				return SpanKind.INTERNAL
		}
	}

	return SpanKind.INTERNAL
}

function normalizeMetricType(raw: string): MetricType {
	const lower = raw.toLowerCase().trim()
	switch (lower) {
		case "gauge":
			return "gauge"
		case "sum":
		case "counter":
			return "sum"
		case "histogram":
			return "histogram"
		case "exponential_histogram":
		case "exponentialhistogram":
			return "exponential_histogram"
		case "summary":
			return "summary"
		default:
			return "gauge"
	}
}

function normalizeAggregationTemporality(raw: string): AggregationTemporality {
	const upper = raw.toUpperCase().trim()
	if (upper === "DELTA" || upper === "AGGREGATION_TEMPORALITY_DELTA")
		return "DELTA"
	if (upper === "CUMULATIVE" || upper === "AGGREGATION_TEMPORALITY_CUMULATIVE")
		return "CUMULATIVE"
	return "UNSPECIFIED"
}

// ---------------------------------------------------------------------------
// Primitive coercion helpers
// ---------------------------------------------------------------------------

function asString(value: unknown): string {
	if (typeof value === "string") return value
	if (value === null || value === undefined) return ""
	return String(value)
}

function asNumber(value: unknown): number {
	if (typeof value === "number") return value
	if (typeof value === "string") {
		const parsed = Number(value)
		return Number.isNaN(parsed) ? 0 : parsed
	}
	if (typeof value === "bigint") return Number(value)
	return 0
}

function asBool(value: unknown): boolean {
	if (typeof value === "boolean") return value
	if (typeof value === "string") return value.toLowerCase() === "true"
	if (typeof value === "number") return value !== 0
	return false
}

function toAttributeValue(value: unknown): string | number | boolean {
	if (typeof value === "string") return value
	if (typeof value === "number") return value
	if (typeof value === "boolean") return value
	if (value === null || value === undefined) return ""
	return JSON.stringify(value)
}

// ---------------------------------------------------------------------------
// Known field sets (excluded when extracting generic attributes)
// ---------------------------------------------------------------------------

const KNOWN_LOG_FIELDS = new Set([
	"dt",
	"timestamp",
	"message",
	"body",
	"msg",
	"level",
	"severity",
	"severity_number",
	"attributes",
	"_resource",
	"_scope",
	"event.name",
])

const KNOWN_SPAN_FIELDS = new Set([
	"dt",
	"timestamp",
	"name",
	"span_name",
	"kind",
	"span_kind",
	"traceId",
	"trace_id",
	"spanId",
	"span_id",
	"parentSpanId",
	"parent_span_id",
	"startTimeUnixNano",
	"start_time",
	"endTimeUnixNano",
	"end_time",
	"statusCode",
	"status_code",
	"statusMessage",
	"status_message",
	"traceState",
	"events",
	"links",
	"attributes",
	"_resource",
	"_scope",
	"service_name",
	"serviceName",
])

const KNOWN_METRIC_FIELDS = new Set([
	"dt",
	"timestamp",
	"name",
	"metric_name",
	"description",
	"unit",
	"type",
	"metric_type",
	"aggregation_temporality",
	"is_monotonic",
	"value",
	"count",
	"sum",
	"min",
	"max",
	"bucket_counts",
	"bucketCounts",
	"explicit_bounds",
	"explicitBounds",
	"dataPoints",
	"data_points",
	"attributes",
	"_resource",
	"_scope",
	"service_name",
	"serviceName",
])
