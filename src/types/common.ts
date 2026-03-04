/** Branded type for service names */
export type ServiceName = string & { readonly __brand: "ServiceName" };

/** Branded type for trace IDs (hex-encoded, 32 chars) */
export type TraceId = string & { readonly __brand: "TraceId" };

/** Branded type for span IDs (hex-encoded, 16 chars) */
export type SpanId = string & { readonly __brand: "SpanId" };

/** Represents an OTEL attribute value — scalar, array, or nested key-value list */
export type AttributeValue =
	| string
	| number
	| boolean
	| string[]
	| number[]
	| boolean[]
	| Attribute[];

/** A single key-value attribute */
export interface Attribute {
	key: string;
	value: AttributeValue;
}

/** OTEL resource descriptor attached to every signal */
export interface Resource {
	attributes: Attribute[];
	droppedAttributesCount: number;
}

/** Identifies the instrumentation library that produced a signal */
export interface InstrumentationScope {
	name: string;
	version: string;
	attributes: Attribute[];
}
