import type {
	Attribute,
	InstrumentationScope,
	Resource,
} from "./common.js";

/** The kind of metric */
export type MetricType =
	| "gauge"
	| "sum"
	| "histogram"
	| "exponential_histogram"
	| "summary";

/** Aggregation temporality for cumulative vs delta metrics */
export type AggregationTemporality = "UNSPECIFIED" | "DELTA" | "CUMULATIVE";

/** A single numeric data point (used by gauge / sum) */
export interface NumberDataPoint {
	timeUnixNano: bigint;
	startTimeUnixNano: bigint;
	value: number;
	attributes: Attribute[];
	exemplars: Exemplar[];
}

/** A single histogram data point */
export interface HistogramDataPoint {
	timeUnixNano: bigint;
	startTimeUnixNano: bigint;
	count: number;
	sum: number;
	min: number;
	max: number;
	bucketCounts: number[];
	explicitBounds: number[];
	attributes: Attribute[];
	exemplars: Exemplar[];
}

/** An exemplar linking a metric sample to a trace */
export interface Exemplar {
	timeUnixNano: bigint;
	traceId: string;
	spanId: string;
	value: number;
	filteredAttributes: Attribute[];
}

/** Full metric data as stored in the TUI */
export interface MetricData {
	name: string;
	description: string;
	unit: string;
	type: MetricType;
	aggregationTemporality: AggregationTemporality;
	isMonotonic: boolean;
	dataPoints: NumberDataPoint[] | HistogramDataPoint[];
	resource: Resource;
	scope: InstrumentationScope;
	/** When the metric was received by the collector */
	receivedAt: Date;
	/** Service name extracted from resource attributes */
	serviceName: string;
}
