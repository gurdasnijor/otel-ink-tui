import type { LogData, MetricData, SpanData } from "../types/index.js";

export type SpanSortType = "none" | "latency-desc" | "latency-asc";

/**
 * Filter and sort spans.
 *
 * Filtering: case-insensitive substring match on "serviceName name".
 * Sorting:
 *   - "none":         by receivedAt ascending (insertion order)
 *   - "latency-desc": by durationMs descending
 *   - "latency-asc":  by durationMs ascending
 */
export function filterSpans(
	spans: SpanData[],
	filter: string,
	sort: SpanSortType,
): SpanData[] {
	let result: SpanData[];

	if (filter) {
		const lower = filter.toLowerCase();
		result = spans.filter((s) =>
			`${s.serviceName} ${s.name}`.toLowerCase().includes(lower),
		);
	} else {
		result = spans.slice();
	}

	switch (sort) {
		case "latency-desc":
			result.sort((a, b) => b.durationMs - a.durationMs);
			break;
		case "latency-asc":
			result.sort((a, b) => a.durationMs - b.durationMs);
			break;
		case "none":
			// Already in receivedAt ascending order (insertion order).
			break;
	}

	return result;
}

/**
 * Filter metrics.
 *
 * Case-insensitive substring match on "serviceName name".
 */
export function filterMetrics(
	metrics: MetricData[],
	filter: string,
): MetricData[] {
	if (!filter) return metrics.slice();

	const lower = filter.toLowerCase();
	return metrics.filter((m) =>
		`${m.serviceName} ${m.name}`.toLowerCase().includes(lower),
	);
}

/**
 * Filter logs.
 *
 * Case-insensitive substring match on "serviceName body".
 */
export function filterLogs(logs: LogData[], filter: string): LogData[] {
	if (!filter) return logs.slice();

	const lower = filter.toLowerCase();
	return logs.filter((l) =>
		`${l.serviceName} ${l.body}`.toLowerCase().includes(lower),
	);
}
