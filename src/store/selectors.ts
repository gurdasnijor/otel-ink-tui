import { useCallback } from "react";
import type { LogData, MetricData, SpanData } from "../types/index.js";
import { useOtelStore } from "./index.js";
import { getLogsByTraceId } from "./log-cache.js";
import { getMetricsByServiceAndName } from "./metric-cache.js";
import {
	getSpansByTraceId,
	hasErrorForTrace,
} from "./trace-cache.js";

// ---------------------------------------------------------------------------
// Simple selectors -- each extracts a single field so Zustand can do
// reference-equality checks and skip re-renders when the value hasn't changed.
// ---------------------------------------------------------------------------

export const useFilteredSpans = (): SpanData[] =>
	useOtelStore((s) => s.filteredSpans);

export const useFilteredMetrics = (): MetricData[] =>
	useOtelStore((s) => s.filteredMetrics);

export const useFilteredLogs = (): LogData[] =>
	useOtelStore((s) => s.filteredLogs);

export const useActivePage = () => useOtelStore((s) => s.activePage);

export const useTimelineOpen = () => useOtelStore((s) => s.timelineOpen);

export const useSelectedTraceId = () =>
	useOtelStore((s) => s.selectedTraceId);

export const useSpanFilter = () => useOtelStore((s) => s.spanFilter);

export const useMetricFilter = () => useOtelStore((s) => s.metricFilter);

export const useLogFilter = () => useOtelStore((s) => s.logFilter);

export const useSpanSort = () => useOtelStore((s) => s.spanSort);

export const useFullDatetime = () => useOtelStore((s) => s.fullDatetime);

// ---------------------------------------------------------------------------
// Derived selectors
// ---------------------------------------------------------------------------

/**
 * Get all spans belonging to a specific trace, read from the cache.
 */
export function useTraceSpans(traceId: string): SpanData[] {
	return useOtelStore(
		useCallback(
			(s) => getSpansByTraceId(s.traceCache, traceId),
			[traceId],
		),
	);
}

/**
 * Get all logs belonging to a specific trace, read from the cache.
 */
export function useTraceLogs(traceId: string): LogData[] {
	return useOtelStore(
		useCallback(
			(s) => getLogsByTraceId(s.logCache, traceId),
			[traceId],
		),
	);
}

/**
 * Get metric data points for a given service and metric name.
 */
export function useServiceMetrics(svc: string, name: string): MetricData[] {
	return useOtelStore(
		useCallback(
			(s) => getMetricsByServiceAndName(s.metricCache, svc, name),
			[svc, name],
		),
	);
}

/**
 * Get the root spans from the filtered spans.
 *
 * A "root span" for the trace table is the first (root) span of each
 * unique (traceId, serviceName) combination. We derive this from the
 * traceCache's rootByTraceAndService index, but only include entries
 * whose root span is present in the filtered set.
 */
export function useServiceRootSpans(): SpanData[] {
	return useOtelStore((s) => {
		const { traceCache, filteredSpans } = s;

		// Build a set of span IDs present in filtered results for O(1) lookup.
		const filteredIds = new Set<string>();
		for (const span of filteredSpans) {
			filteredIds.add(span.spanId);
		}

		const roots: SpanData[] = [];
		for (const [, serviceMap] of traceCache.rootByTraceAndService) {
			for (const [, rootSpan] of serviceMap) {
				if (filteredIds.has(rootSpan.spanId)) {
					roots.push(rootSpan);
				}
			}
		}

		// Sort by receivedAt ascending to preserve chronological order.
		roots.sort(
			(a, b) => a.receivedAt.getTime() - b.receivedAt.getTime(),
		);

		return roots;
	});
}

/**
 * Check whether any span in a trace+service has an error.
 */
export function useTraceHasError(
	traceId: string,
	serviceName: string,
): boolean {
	return useOtelStore(
		useCallback(
			(s) => hasErrorForTrace(s.traceCache, traceId, serviceName),
			[traceId, serviceName],
		),
	);
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

/**
 * Returns the raw (unfiltered) counts of spans, metrics, and logs.
 */
export function useStats(): {
	spanCount: number;
	metricCount: number;
	logCount: number;
} {
	return useOtelStore((s) => ({
		spanCount: s.spans.length,
		metricCount: s.metrics.length,
		logCount: s.logs.length,
	}));
}
