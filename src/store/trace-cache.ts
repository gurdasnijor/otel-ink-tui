import type { SpanData } from "../types/index.js";

/**
 * Multi-index cache for fast span/trace lookups.
 *
 * Indices maintained:
 *  - bySpanId:              spanId → SpanData
 *  - byTraceId:             traceId → SpanData[]
 *  - byTraceAndService:     traceId → serviceName → SpanData[]
 *  - errorByTraceAndService: traceId → Set<serviceName> (services with at least one error span)
 *  - rootByTraceAndService: traceId → serviceName → SpanData (the "root" span for that service)
 */
export interface TraceCache {
	bySpanId: Map<string, SpanData>;
	byTraceId: Map<string, SpanData[]>;
	byTraceAndService: Map<string, Map<string, SpanData[]>>;
	errorByTraceAndService: Map<string, Set<string>>;
	rootByTraceAndService: Map<string, Map<string, SpanData>>;
}

export function createTraceCache(): TraceCache {
	return {
		bySpanId: new Map(),
		byTraceId: new Map(),
		byTraceAndService: new Map(),
		errorByTraceAndService: new Map(),
		rootByTraceAndService: new Map(),
	};
}

/**
 * Determine whether `span` is the root span for its service within its trace.
 *
 * A span is considered the root for its service when:
 *  1. It has no parent (parentSpanId is empty), OR
 *  2. Its parent belongs to a different service.
 *
 * When there are multiple candidates the one with the earliest start time wins.
 */
function isRootCandidate(span: SpanData, cache: TraceCache): boolean {
	if (span.parentSpanId === "") return true;

	const parent = cache.bySpanId.get(span.parentSpanId);
	// If we haven't seen the parent yet, treat this span as a root candidate.
	if (!parent) return true;

	return parent.serviceName !== span.serviceName;
}

function updateRootForSpan(cache: TraceCache, span: SpanData): void {
	let serviceMap = cache.rootByTraceAndService.get(span.traceId);
	if (!serviceMap) {
		serviceMap = new Map();
		cache.rootByTraceAndService.set(span.traceId, serviceMap);
	}

	if (!isRootCandidate(span, cache)) return;

	const existing = serviceMap.get(span.serviceName);
	if (!existing || span.startTimeUnixNano < existing.startTimeUnixNano) {
		serviceMap.set(span.serviceName, span);
	}
}

/**
 * Add spans to every index in the cache.
 */
export function updateTraceCache(cache: TraceCache, spans: SpanData[]): void {
	for (const span of spans) {
		// -- bySpanId --
		cache.bySpanId.set(span.spanId, span);

		// -- byTraceId --
		let traceSpans = cache.byTraceId.get(span.traceId);
		if (!traceSpans) {
			traceSpans = [];
			cache.byTraceId.set(span.traceId, traceSpans);
		}
		traceSpans.push(span);

		// -- byTraceAndService --
		let serviceMap = cache.byTraceAndService.get(span.traceId);
		if (!serviceMap) {
			serviceMap = new Map();
			cache.byTraceAndService.set(span.traceId, serviceMap);
		}
		let serviceSpans = serviceMap.get(span.serviceName);
		if (!serviceSpans) {
			serviceSpans = [];
			serviceMap.set(span.serviceName, serviceSpans);
		}
		serviceSpans.push(span);

		// -- errorByTraceAndService --
		if (span.status.code === "ERROR") {
			let errorSet = cache.errorByTraceAndService.get(span.traceId);
			if (!errorSet) {
				errorSet = new Set();
				cache.errorByTraceAndService.set(span.traceId, errorSet);
			}
			errorSet.add(span.serviceName);
		}

		// -- rootByTraceAndService --
		updateRootForSpan(cache, span);
	}

	// After adding new spans, re-evaluate root status for spans whose parents may
	// have just arrived. We only need to reconsider spans in the same traces as the
	// newly added spans.
	const affectedTraceIds = new Set(spans.map((s) => s.traceId));
	for (const traceId of affectedTraceIds) {
		const traceSpans = cache.byTraceId.get(traceId);
		if (!traceSpans) continue;

		// Rebuild root map for this trace from scratch (cheap — bounded by spans-per-trace).
		const rootMap = new Map<string, SpanData>();
		for (const span of traceSpans) {
			if (!isRootCandidate(span, cache)) continue;
			const existing = rootMap.get(span.serviceName);
			if (!existing || span.startTimeUnixNano < existing.startTimeUnixNano) {
				rootMap.set(span.serviceName, span);
			}
		}
		cache.rootByTraceAndService.set(traceId, rootMap);
	}
}

/**
 * Remove spans from every index in the cache.
 * Used during FIFO eviction.
 */
export function removeFromTraceCache(
	cache: TraceCache,
	spans: SpanData[],
): void {
	// Collect trace+service combos that need root recalculation.
	const dirtyKeys = new Set<string>();

	for (const span of spans) {
		cache.bySpanId.delete(span.spanId);

		// -- byTraceId --
		const traceSpans = cache.byTraceId.get(span.traceId);
		if (traceSpans) {
			const idx = traceSpans.indexOf(span);
			if (idx !== -1) traceSpans.splice(idx, 1);
			if (traceSpans.length === 0) {
				cache.byTraceId.delete(span.traceId);
			}
		}

		// -- byTraceAndService --
		const serviceMap = cache.byTraceAndService.get(span.traceId);
		if (serviceMap) {
			const serviceSpans = serviceMap.get(span.serviceName);
			if (serviceSpans) {
				const idx = serviceSpans.indexOf(span);
				if (idx !== -1) serviceSpans.splice(idx, 1);
				if (serviceSpans.length === 0) {
					serviceMap.delete(span.serviceName);
				}
			}
			if (serviceMap.size === 0) {
				cache.byTraceAndService.delete(span.traceId);
			}
		}

		// -- errorByTraceAndService (rebuild needed if span was an error) --
		if (span.status.code === "ERROR") {
			dirtyKeys.add(`${span.traceId}\0${span.serviceName}`);
		}

		// Mark root for recalculation
		dirtyKeys.add(`${span.traceId}\0${span.serviceName}`);
	}

	// Rebuild error sets and root maps for dirty combos.
	for (const key of dirtyKeys) {
		const [traceId, serviceName] = key.split("\0") as [string, string];

		// Rebuild error entry
		const serviceMap = cache.byTraceAndService.get(traceId);
		const remaining = serviceMap?.get(serviceName);
		const errorSet = cache.errorByTraceAndService.get(traceId);

		if (remaining && remaining.length > 0) {
			const hasError = remaining.some((s) => s.status.code === "ERROR");
			if (errorSet) {
				if (hasError) {
					errorSet.add(serviceName);
				} else {
					errorSet.delete(serviceName);
				}
				if (errorSet.size === 0) {
					cache.errorByTraceAndService.delete(traceId);
				}
			}
		} else {
			// No spans left for this service in this trace
			if (errorSet) {
				errorSet.delete(serviceName);
				if (errorSet.size === 0) {
					cache.errorByTraceAndService.delete(traceId);
				}
			}
		}

		// Rebuild root entry
		const rootMap = cache.rootByTraceAndService.get(traceId);
		if (rootMap) {
			rootMap.delete(serviceName);
			if (remaining && remaining.length > 0) {
				for (const s of remaining) {
					if (!isRootCandidate(s, cache)) continue;
					const existing = rootMap.get(serviceName);
					if (
						!existing ||
						s.startTimeUnixNano < existing.startTimeUnixNano
					) {
						rootMap.set(serviceName, s);
					}
				}
			}
			if (rootMap.size === 0) {
				cache.rootByTraceAndService.delete(traceId);
			}
		}
	}
}

/** Get all spans belonging to a trace. */
export function getSpansByTraceId(
	cache: TraceCache,
	traceId: string,
): SpanData[] {
	return cache.byTraceId.get(traceId) ?? [];
}

/** Check whether any span in the given trace+service has an ERROR status. */
export function hasErrorForTrace(
	cache: TraceCache,
	traceId: string,
	serviceName: string,
): boolean {
	const errorSet = cache.errorByTraceAndService.get(traceId);
	return errorSet ? errorSet.has(serviceName) : false;
}

/** Get the root span for a service within a trace. */
export function getRootSpan(
	cache: TraceCache,
	traceId: string,
	serviceName: string,
): SpanData | undefined {
	return cache.rootByTraceAndService.get(traceId)?.get(serviceName);
}
