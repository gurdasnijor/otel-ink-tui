import type { MetricData } from "../types/index.js";

/**
 * Index for metric lookups by service name and metric name.
 */
export interface MetricCache {
	byServiceAndName: Map<string, Map<string, MetricData[]>>;
}

export function createMetricCache(): MetricCache {
	return {
		byServiceAndName: new Map(),
	};
}

/**
 * Add metrics to the cache index.
 */
export function updateMetricCache(
	cache: MetricCache,
	metrics: MetricData[],
): void {
	for (const metric of metrics) {
		let nameMap = cache.byServiceAndName.get(metric.serviceName);
		if (!nameMap) {
			nameMap = new Map();
			cache.byServiceAndName.set(metric.serviceName, nameMap);
		}
		let list = nameMap.get(metric.name);
		if (!list) {
			list = [];
			nameMap.set(metric.name, list);
		}
		list.push(metric);
	}
}

/**
 * Remove metrics from the cache index.
 * Used during FIFO eviction.
 */
export function removeFromMetricCache(
	cache: MetricCache,
	metrics: MetricData[],
): void {
	for (const metric of metrics) {
		const nameMap = cache.byServiceAndName.get(metric.serviceName);
		if (!nameMap) continue;

		const list = nameMap.get(metric.name);
		if (!list) continue;

		const idx = list.indexOf(metric);
		if (idx !== -1) list.splice(idx, 1);

		if (list.length === 0) {
			nameMap.delete(metric.name);
		}
		if (nameMap.size === 0) {
			cache.byServiceAndName.delete(metric.serviceName);
		}
	}
}

/** Get all metric data points for a given service and metric name. */
export function getMetricsByServiceAndName(
	cache: MetricCache,
	svc: string,
	name: string,
): MetricData[] {
	return cache.byServiceAndName.get(svc)?.get(name) ?? [];
}
