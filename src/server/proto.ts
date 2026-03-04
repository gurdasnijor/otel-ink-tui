/**
 * Programmatic protobuf schema definitions for OTLP messages.
 *
 * Defines the minimum subset of the OpenTelemetry protobuf schema required
 * to decode ExportTraceServiceRequest, ExportMetricsServiceRequest, and
 * ExportLogsServiceRequest — plus their responses.
 *
 * Uses protobufjs programmatic API so that no .proto files need to be
 * bundled or resolved at runtime.
 *
 * All types are placed in a flat root namespace so that field type
 * references resolve correctly without needing to clone or duplicate
 * Type instances.
 */
import protobuf from "protobufjs";

const root = new protobuf.Root();

// ---------------------------------------------------------------------------
// Common sub-messages (added to root so every other type can reference them)
// ---------------------------------------------------------------------------

const AnyValue = new protobuf.Type("AnyValue")
	.add(new protobuf.Field("stringValue", 1, "string", "optional"))
	.add(new protobuf.Field("boolValue", 2, "bool", "optional"))
	.add(new protobuf.Field("intValue", 3, "int64", "optional"))
	.add(new protobuf.Field("doubleValue", 4, "double", "optional"))
	.add(new protobuf.Field("bytesValue", 7, "bytes", "optional"));

const ArrayValue = new protobuf.Type("ArrayValue").add(
	new protobuf.Field("values", 1, "AnyValue", "repeated"),
);

const KeyValueList = new protobuf.Type("KeyValueList").add(
	new protobuf.Field("values", 1, "KeyValue", "repeated"),
);

AnyValue.add(
	new protobuf.Field("arrayValue", 5, "ArrayValue", "optional"),
).add(new protobuf.Field("kvlistValue", 6, "KeyValueList", "optional"));

const KeyValue = new protobuf.Type("KeyValue")
	.add(new protobuf.Field("key", 1, "string"))
	.add(new protobuf.Field("value", 2, "AnyValue", "optional"));

const InstrumentationScope = new protobuf.Type("InstrumentationScope")
	.add(new protobuf.Field("name", 1, "string"))
	.add(new protobuf.Field("version", 2, "string"))
	.add(new protobuf.Field("attributes", 3, "KeyValue", "repeated"))
	.add(new protobuf.Field("droppedAttributesCount", 4, "uint32"));

const OtlpResource = new protobuf.Type("Resource")
	.add(new protobuf.Field("attributes", 1, "KeyValue", "repeated"))
	.add(new protobuf.Field("droppedAttributesCount", 2, "uint32"));

root.add(AnyValue);
root.add(ArrayValue);
root.add(KeyValueList);
root.add(KeyValue);
root.add(InstrumentationScope);
root.add(OtlpResource);

// ---------------------------------------------------------------------------
// Trace types
// ---------------------------------------------------------------------------

const Status = new protobuf.Type("Status")
	.add(new protobuf.Field("message", 2, "string"))
	.add(new protobuf.Field("code", 3, "int32"));

const SpanEvent = new protobuf.Type("SpanEvent")
	.add(new protobuf.Field("timeUnixNano", 1, "fixed64"))
	.add(new protobuf.Field("name", 2, "string"))
	.add(new protobuf.Field("attributes", 3, "KeyValue", "repeated"))
	.add(new protobuf.Field("droppedAttributesCount", 4, "uint32"));

const SpanLink = new protobuf.Type("SpanLink")
	.add(new protobuf.Field("traceId", 1, "bytes"))
	.add(new protobuf.Field("spanId", 2, "bytes"))
	.add(new protobuf.Field("traceState", 3, "string"))
	.add(new protobuf.Field("attributes", 4, "KeyValue", "repeated"))
	.add(new protobuf.Field("droppedAttributesCount", 5, "uint32"));

const Span = new protobuf.Type("Span")
	.add(new protobuf.Field("traceId", 1, "bytes"))
	.add(new protobuf.Field("spanId", 2, "bytes"))
	.add(new protobuf.Field("traceState", 3, "string"))
	.add(new protobuf.Field("parentSpanId", 4, "bytes"))
	.add(new protobuf.Field("name", 5, "string"))
	.add(new protobuf.Field("kind", 6, "int32"))
	.add(new protobuf.Field("startTimeUnixNano", 7, "fixed64"))
	.add(new protobuf.Field("endTimeUnixNano", 8, "fixed64"))
	.add(new protobuf.Field("attributes", 9, "KeyValue", "repeated"))
	.add(new protobuf.Field("droppedAttributesCount", 10, "uint32"))
	.add(new protobuf.Field("events", 11, "SpanEvent", "repeated"))
	.add(new protobuf.Field("droppedEventsCount", 12, "uint32"))
	.add(new protobuf.Field("links", 13, "SpanLink", "repeated"))
	.add(new protobuf.Field("droppedLinksCount", 14, "uint32"))
	.add(new protobuf.Field("status", 15, "Status", "optional"));

const ScopeSpans = new protobuf.Type("ScopeSpans")
	.add(new protobuf.Field("scope", 1, "InstrumentationScope", "optional"))
	.add(new protobuf.Field("spans", 2, "Span", "repeated"))
	.add(new protobuf.Field("schemaUrl", 3, "string"));

const ResourceSpans = new protobuf.Type("ResourceSpans")
	.add(new protobuf.Field("resource", 1, "Resource", "optional"))
	.add(new protobuf.Field("scopeSpans", 2, "ScopeSpans", "repeated"))
	.add(new protobuf.Field("schemaUrl", 3, "string"));

const ExportTraceServiceRequestType = new protobuf.Type(
	"ExportTraceServiceRequest",
).add(new protobuf.Field("resourceSpans", 1, "ResourceSpans", "repeated"));

const ExportTraceServiceResponseType = new protobuf.Type(
	"ExportTraceServiceResponse",
);

root.add(Status);
root.add(SpanEvent);
root.add(SpanLink);
root.add(Span);
root.add(ScopeSpans);
root.add(ResourceSpans);
root.add(ExportTraceServiceRequestType);
root.add(ExportTraceServiceResponseType);

// ---------------------------------------------------------------------------
// Metrics types
// ---------------------------------------------------------------------------

const Exemplar = new protobuf.Type("Exemplar")
	.add(new protobuf.Field("filteredAttributes", 7, "KeyValue", "repeated"))
	.add(new protobuf.Field("timeUnixNano", 2, "fixed64"))
	.add(new protobuf.Field("asDouble", 3, "double", "optional"))
	.add(new protobuf.Field("asInt", 6, "sfixed64", "optional"))
	.add(new protobuf.Field("spanId", 4, "bytes"))
	.add(new protobuf.Field("traceId", 5, "bytes"));

const NumberDataPoint = new protobuf.Type("NumberDataPoint")
	.add(new protobuf.Field("attributes", 7, "KeyValue", "repeated"))
	.add(new protobuf.Field("startTimeUnixNano", 2, "fixed64"))
	.add(new protobuf.Field("timeUnixNano", 3, "fixed64"))
	.add(new protobuf.Field("asDouble", 4, "double", "optional"))
	.add(new protobuf.Field("asInt", 6, "sfixed64", "optional"))
	.add(new protobuf.Field("exemplars", 5, "Exemplar", "repeated"))
	.add(new protobuf.Field("flags", 8, "uint32"));

const HistogramDataPoint = new protobuf.Type("HistogramDataPoint")
	.add(new protobuf.Field("attributes", 9, "KeyValue", "repeated"))
	.add(new protobuf.Field("startTimeUnixNano", 2, "fixed64"))
	.add(new protobuf.Field("timeUnixNano", 3, "fixed64"))
	.add(new protobuf.Field("count", 4, "fixed64"))
	.add(new protobuf.Field("sum", 5, "double", "optional"))
	.add(new protobuf.Field("bucketCounts", 6, "fixed64", "repeated"))
	.add(new protobuf.Field("explicitBounds", 7, "double", "repeated"))
	.add(new protobuf.Field("exemplars", 8, "Exemplar", "repeated"))
	.add(new protobuf.Field("flags", 10, "uint32"))
	.add(new protobuf.Field("min", 11, "double", "optional"))
	.add(new protobuf.Field("max", 12, "double", "optional"));

const ExpHistBuckets = new protobuf.Type("Buckets")
	.add(new protobuf.Field("offset", 1, "sint32"))
	.add(new protobuf.Field("bucketCounts", 2, "uint64", "repeated"));

const ExponentialHistogramDataPoint = new protobuf.Type(
	"ExponentialHistogramDataPoint",
)
	.add(new protobuf.Field("attributes", 1, "KeyValue", "repeated"))
	.add(new protobuf.Field("startTimeUnixNano", 2, "fixed64"))
	.add(new protobuf.Field("timeUnixNano", 3, "fixed64"))
	.add(new protobuf.Field("count", 4, "fixed64"))
	.add(new protobuf.Field("sum", 5, "double", "optional"))
	.add(new protobuf.Field("scale", 6, "sint32"))
	.add(new protobuf.Field("zeroCount", 7, "fixed64"))
	.add(new protobuf.Field("positive", 8, "Buckets", "optional"))
	.add(new protobuf.Field("negative", 9, "Buckets", "optional"))
	.add(new protobuf.Field("flags", 10, "uint32"))
	.add(new protobuf.Field("exemplars", 11, "Exemplar", "repeated"))
	.add(new protobuf.Field("min", 12, "double", "optional"))
	.add(new protobuf.Field("max", 13, "double", "optional"))
	.add(new protobuf.Field("zeroThreshold", 14, "double"));

const SummaryValueAtQuantile = new protobuf.Type("ValueAtQuantile")
	.add(new protobuf.Field("quantile", 1, "double"))
	.add(new protobuf.Field("value", 2, "double"));

const SummaryDataPoint = new protobuf.Type("SummaryDataPoint")
	.add(new protobuf.Field("attributes", 7, "KeyValue", "repeated"))
	.add(new protobuf.Field("startTimeUnixNano", 2, "fixed64"))
	.add(new protobuf.Field("timeUnixNano", 3, "fixed64"))
	.add(new protobuf.Field("count", 4, "fixed64"))
	.add(new protobuf.Field("sum", 5, "double"))
	.add(
		new protobuf.Field(
			"quantileValues",
			6,
			"ValueAtQuantile",
			"repeated",
		),
	)
	.add(new protobuf.Field("flags", 8, "uint32"));

const Gauge = new protobuf.Type("Gauge").add(
	new protobuf.Field("dataPoints", 1, "NumberDataPoint", "repeated"),
);

const Sum = new protobuf.Type("Sum")
	.add(new protobuf.Field("dataPoints", 1, "NumberDataPoint", "repeated"))
	.add(new protobuf.Field("aggregationTemporality", 2, "int32"))
	.add(new protobuf.Field("isMonotonic", 3, "bool"));

const Histogram = new protobuf.Type("Histogram")
	.add(
		new protobuf.Field(
			"dataPoints",
			1,
			"HistogramDataPoint",
			"repeated",
		),
	)
	.add(new protobuf.Field("aggregationTemporality", 2, "int32"));

const ExponentialHistogram = new protobuf.Type("ExponentialHistogram")
	.add(
		new protobuf.Field(
			"dataPoints",
			1,
			"ExponentialHistogramDataPoint",
			"repeated",
		),
	)
	.add(new protobuf.Field("aggregationTemporality", 2, "int32"));

const Summary = new protobuf.Type("Summary").add(
	new protobuf.Field("dataPoints", 1, "SummaryDataPoint", "repeated"),
);

const Metric = new protobuf.Type("Metric")
	.add(new protobuf.Field("name", 1, "string"))
	.add(new protobuf.Field("description", 2, "string"))
	.add(new protobuf.Field("unit", 3, "string"))
	.add(new protobuf.Field("gauge", 5, "Gauge", "optional"))
	.add(new protobuf.Field("sum", 7, "Sum", "optional"))
	.add(new protobuf.Field("histogram", 9, "Histogram", "optional"))
	.add(
		new protobuf.Field(
			"exponentialHistogram",
			10,
			"ExponentialHistogram",
			"optional",
		),
	)
	.add(new protobuf.Field("summary", 11, "Summary", "optional"));

const ScopeMetrics = new protobuf.Type("ScopeMetrics")
	.add(new protobuf.Field("scope", 1, "InstrumentationScope", "optional"))
	.add(new protobuf.Field("metrics", 2, "Metric", "repeated"))
	.add(new protobuf.Field("schemaUrl", 3, "string"));

const ResourceMetrics = new protobuf.Type("ResourceMetrics")
	.add(new protobuf.Field("resource", 1, "Resource", "optional"))
	.add(new protobuf.Field("scopeMetrics", 2, "ScopeMetrics", "repeated"))
	.add(new protobuf.Field("schemaUrl", 3, "string"));

const ExportMetricsServiceRequestType = new protobuf.Type(
	"ExportMetricsServiceRequest",
).add(
	new protobuf.Field("resourceMetrics", 1, "ResourceMetrics", "repeated"),
);

const ExportMetricsServiceResponseType = new protobuf.Type(
	"ExportMetricsServiceResponse",
);

root.add(Exemplar);
root.add(NumberDataPoint);
root.add(HistogramDataPoint);
root.add(ExpHistBuckets);
root.add(ExponentialHistogramDataPoint);
root.add(SummaryValueAtQuantile);
root.add(SummaryDataPoint);
root.add(Gauge);
root.add(Sum);
root.add(Histogram);
root.add(ExponentialHistogram);
root.add(Summary);
root.add(Metric);
root.add(ScopeMetrics);
root.add(ResourceMetrics);
root.add(ExportMetricsServiceRequestType);
root.add(ExportMetricsServiceResponseType);

// ---------------------------------------------------------------------------
// Logs types
// ---------------------------------------------------------------------------

const LogRecord = new protobuf.Type("LogRecord")
	.add(new protobuf.Field("timeUnixNano", 1, "fixed64"))
	.add(new protobuf.Field("observedTimeUnixNano", 11, "fixed64"))
	.add(new protobuf.Field("severityNumber", 2, "int32"))
	.add(new protobuf.Field("severityText", 3, "string"))
	.add(new protobuf.Field("body", 5, "AnyValue", "optional"))
	.add(new protobuf.Field("attributes", 6, "KeyValue", "repeated"))
	.add(new protobuf.Field("droppedAttributesCount", 7, "uint32"))
	.add(new protobuf.Field("flags", 8, "fixed32"))
	.add(new protobuf.Field("traceId", 9, "bytes"))
	.add(new protobuf.Field("spanId", 10, "bytes"));

const ScopeLogs = new protobuf.Type("ScopeLogs")
	.add(new protobuf.Field("scope", 1, "InstrumentationScope", "optional"))
	.add(new protobuf.Field("logRecords", 2, "LogRecord", "repeated"))
	.add(new protobuf.Field("schemaUrl", 3, "string"));

const ResourceLogs = new protobuf.Type("ResourceLogs")
	.add(new protobuf.Field("resource", 1, "Resource", "optional"))
	.add(new protobuf.Field("scopeLogs", 2, "ScopeLogs", "repeated"))
	.add(new protobuf.Field("schemaUrl", 3, "string"));

const ExportLogsServiceRequestType = new protobuf.Type(
	"ExportLogsServiceRequest",
).add(new protobuf.Field("resourceLogs", 1, "ResourceLogs", "repeated"));

const ExportLogsServiceResponseType = new protobuf.Type(
	"ExportLogsServiceResponse",
);

root.add(LogRecord);
root.add(ScopeLogs);
root.add(ResourceLogs);
root.add(ExportLogsServiceRequestType);
root.add(ExportLogsServiceResponseType);

// ---------------------------------------------------------------------------
// Resolve all type references
// ---------------------------------------------------------------------------

root.resolveAll();

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export const ExportTraceServiceRequest = root.lookupType(
	"ExportTraceServiceRequest",
);
export const ExportTraceServiceResponse = root.lookupType(
	"ExportTraceServiceResponse",
);

export const ExportMetricsServiceRequest = root.lookupType(
	"ExportMetricsServiceRequest",
);
export const ExportMetricsServiceResponse = root.lookupType(
	"ExportMetricsServiceResponse",
);

export const ExportLogsServiceRequest = root.lookupType(
	"ExportLogsServiceRequest",
);
export const ExportLogsServiceResponse = root.lookupType(
	"ExportLogsServiceResponse",
);
