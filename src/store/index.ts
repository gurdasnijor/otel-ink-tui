import { create } from "zustand";
import type { PageId } from "../utils/constants.js";
import { PAGE_IDS } from "../utils/constants.js";
import type { LogData, MetricData, SpanData } from "../types/index.js";
import {
	type TraceCache,
	createTraceCache,
	updateTraceCache,
	removeFromTraceCache,
} from "./trace-cache.js";
import {
	type LogCache,
	createLogCache,
	updateLogCache,
	removeFromLogCache,
} from "./log-cache.js";
import {
	type MetricCache,
	createMetricCache,
	updateMetricCache,
	removeFromMetricCache,
} from "./metric-cache.js";
import {
	type SpanSortType,
	filterSpans,
	filterMetrics,
	filterLogs,
} from "./filters.js";

export type { SpanSortType } from "./filters.js";

const SORT_CYCLE: SpanSortType[] = ["none", "latency-desc", "latency-asc"];

export interface OtelState {
	// --- Data ---
	spans: SpanData[];
	logs: LogData[];
	metrics: MetricData[];

	// --- Caches ---
	traceCache: TraceCache;
	logCache: LogCache;
	metricCache: MetricCache;

	// --- Filtered views ---
	filteredSpans: SpanData[];
	filteredMetrics: MetricData[];
	filteredLogs: LogData[];

	// --- Filters ---
	spanFilter: string;
	spanSort: SpanSortType;
	logFilter: string;
	metricFilter: string;

	// --- UI state ---
	activePage: PageId;
	timelineOpen: boolean;
	selectedTraceId: string | null;
	selectedSpanIndex: number;
	selectedMetricIndex: number;
	selectedLogIndex: number;
	fullDatetime: boolean;

	// --- Limits ---
	maxSpans: number;
	maxLogs: number;
	maxMetrics: number;

	// --- Navigation Actions ---
	nextPage: () => void;
	prevPage: () => void;
	setPage: (page: PageId) => void;
	openTimeline: (traceId: string) => void;
	closeTimeline: () => void;

	// --- Data Actions ---
	addSpans: (spans: SpanData[]) => void;
	addLogs: (logs: LogData[]) => void;
	addMetrics: (metrics: MetricData[]) => void;
	flush: () => void;

	// --- Filter Actions ---
	setSpanFilter: (filter: string) => void;
	setSpanSort: (sort: SpanSortType) => void;
	cycleSpanSort: () => void;
	setLogFilter: (filter: string) => void;
	setMetricFilter: (filter: string) => void;
	toggleFullDatetime: () => void;

	// --- Selection Actions ---
	setSelectedSpanIndex: (idx: number) => void;
	setSelectedMetricIndex: (idx: number) => void;
	setSelectedLogIndex: (idx: number) => void;

	// --- Config ---
	setLimits: (maxSpans: number, maxLogs: number, maxMetrics: number) => void;
}

export const useOtelStore = create<OtelState>((set, get) => ({
	// --- Data ---
	spans: [],
	logs: [],
	metrics: [],

	// --- Caches ---
	traceCache: createTraceCache(),
	logCache: createLogCache(),
	metricCache: createMetricCache(),

	// --- Filtered views ---
	filteredSpans: [],
	filteredMetrics: [],
	filteredLogs: [],

	// --- Filters ---
	spanFilter: "",
	spanSort: "none",
	logFilter: "",
	metricFilter: "",

	// --- UI state ---
	activePage: "traces",
	timelineOpen: false,
	selectedTraceId: null,
	selectedSpanIndex: 0,
	selectedMetricIndex: 0,
	selectedLogIndex: 0,
	fullDatetime: false,

	// --- Limits ---
	maxSpans: 2000,
	maxLogs: 2000,
	maxMetrics: 5000,

	// --- Navigation Actions ---
	nextPage: () =>
		set((s) => {
			const idx = PAGE_IDS.indexOf(s.activePage);
			const next = PAGE_IDS[(idx + 1) % PAGE_IDS.length]!;
			return { activePage: next };
		}),

	prevPage: () =>
		set((s) => {
			const idx = PAGE_IDS.indexOf(s.activePage);
			const prev =
				PAGE_IDS[(idx - 1 + PAGE_IDS.length) % PAGE_IDS.length]!;
			return { activePage: prev };
		}),

	setPage: (page) => set({ activePage: page }),

	openTimeline: (traceId) =>
		set({ timelineOpen: true, selectedTraceId: traceId }),

	closeTimeline: () => set({ timelineOpen: false }),

	// --- Data Actions ---
	addSpans: (newSpans) => {
		if (newSpans.length === 0) return;

		const s = get();
		let allSpans = [...s.spans, ...newSpans];
		updateTraceCache(s.traceCache, newSpans);

		// FIFO eviction
		if (allSpans.length > s.maxSpans) {
			const excess = allSpans.length - s.maxSpans;
			const evicted = allSpans.slice(0, excess);
			allSpans = allSpans.slice(excess);
			removeFromTraceCache(s.traceCache, evicted);
		}

		const filteredSpans = filterSpans(allSpans, s.spanFilter, s.spanSort);
		set({ spans: allSpans, filteredSpans });
	},

	addLogs: (newLogs) => {
		if (newLogs.length === 0) return;

		const s = get();
		let allLogs = [...s.logs, ...newLogs];
		updateLogCache(s.logCache, newLogs);

		if (allLogs.length > s.maxLogs) {
			const excess = allLogs.length - s.maxLogs;
			const evicted = allLogs.slice(0, excess);
			allLogs = allLogs.slice(excess);
			removeFromLogCache(s.logCache, evicted);
		}

		const filteredLogs = filterLogs(allLogs, s.logFilter);
		set({ logs: allLogs, filteredLogs });
	},

	addMetrics: (newMetrics) => {
		if (newMetrics.length === 0) return;

		const s = get();
		let allMetrics = [...s.metrics, ...newMetrics];
		updateMetricCache(s.metricCache, newMetrics);

		if (allMetrics.length > s.maxMetrics) {
			const excess = allMetrics.length - s.maxMetrics;
			const evicted = allMetrics.slice(0, excess);
			allMetrics = allMetrics.slice(excess);
			removeFromMetricCache(s.metricCache, evicted);
		}

		const filteredMetrics = filterMetrics(allMetrics, s.metricFilter);
		set({ metrics: allMetrics, filteredMetrics });
	},

	flush: () =>
		set({
			spans: [],
			logs: [],
			metrics: [],
			traceCache: createTraceCache(),
			logCache: createLogCache(),
			metricCache: createMetricCache(),
			filteredSpans: [],
			filteredMetrics: [],
			filteredLogs: [],
			selectedTraceId: null,
			selectedSpanIndex: 0,
			selectedMetricIndex: 0,
			selectedLogIndex: 0,
			timelineOpen: false,
		}),

	// --- Filter Actions ---
	setSpanFilter: (filter) => {
		const { spans, spanSort } = get();
		set({
			spanFilter: filter,
			filteredSpans: filterSpans(spans, filter, spanSort),
			selectedSpanIndex: 0,
		});
	},

	setSpanSort: (sort) => {
		const { spans, spanFilter } = get();
		set({
			spanSort: sort,
			filteredSpans: filterSpans(spans, spanFilter, sort),
		});
	},

	cycleSpanSort: () => {
		const { spanSort, spans, spanFilter } = get();
		const currentIdx = SORT_CYCLE.indexOf(spanSort);
		const nextSort = SORT_CYCLE[(currentIdx + 1) % SORT_CYCLE.length]!;
		set({
			spanSort: nextSort,
			filteredSpans: filterSpans(spans, spanFilter, nextSort),
		});
	},

	setLogFilter: (filter) => {
		const { logs } = get();
		set({
			logFilter: filter,
			filteredLogs: filterLogs(logs, filter),
			selectedLogIndex: 0,
		});
	},

	setMetricFilter: (filter) => {
		const { metrics } = get();
		set({
			metricFilter: filter,
			filteredMetrics: filterMetrics(metrics, filter),
			selectedMetricIndex: 0,
		});
	},

	toggleFullDatetime: () => set({ fullDatetime: !get().fullDatetime }),

	// --- Selection Actions ---
	setSelectedSpanIndex: (idx) => set({ selectedSpanIndex: idx }),
	setSelectedMetricIndex: (idx) => set({ selectedMetricIndex: idx }),
	setSelectedLogIndex: (idx) => set({ selectedLogIndex: idx }),

	// --- Config ---
	setLimits: (maxSpans, maxLogs, maxMetrics) =>
		set({ maxSpans, maxLogs, maxMetrics }),
}));

/**
 * Direct (non-React) access to the store.
 *
 * Usage from server callbacks:
 *   otelStore.getState().addSpans(parsedSpans);
 */
export const otelStore = useOtelStore;
