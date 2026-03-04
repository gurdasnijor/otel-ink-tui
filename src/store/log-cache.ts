import type { LogData } from "../types/index.js";

/**
 * Index for log lookups by trace ID.
 */
export interface LogCache {
	byTraceId: Map<string, LogData[]>;
}

export function createLogCache(): LogCache {
	return {
		byTraceId: new Map(),
	};
}

/**
 * Add logs to the cache index.
 */
export function updateLogCache(cache: LogCache, logs: LogData[]): void {
	for (const log of logs) {
		if (!log.traceId) continue; // Only index logs that belong to a trace.

		let list = cache.byTraceId.get(log.traceId);
		if (!list) {
			list = [];
			cache.byTraceId.set(log.traceId, list);
		}
		list.push(log);
	}
}

/**
 * Remove logs from the cache index.
 * Used during FIFO eviction.
 */
export function removeFromLogCache(cache: LogCache, logs: LogData[]): void {
	for (const log of logs) {
		if (!log.traceId) continue;

		const list = cache.byTraceId.get(log.traceId);
		if (!list) continue;

		const idx = list.indexOf(log);
		if (idx !== -1) list.splice(idx, 1);

		if (list.length === 0) {
			cache.byTraceId.delete(log.traceId);
		}
	}
}

/** Get all logs belonging to a trace. */
export function getLogsByTraceId(
	cache: LogCache,
	traceId: string,
): LogData[] {
	return cache.byTraceId.get(traceId) ?? [];
}
