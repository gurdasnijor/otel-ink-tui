import type { SpanData } from "../../types/index.js";

// ─── Public types ──────────────────────────────────────────────────────────

export interface SpanTreeNode {
	span: SpanData;
	children: SpanTreeNode[];
	depth: number;
	expanded: boolean;
	isLastChild: boolean;
	/** Prefix connectors for ancestor levels: true = draw vertical line. */
	prefixParts: boolean[];
}

export interface TraceTiming {
	startNano: bigint;
	endNano: bigint;
	durationMs: number;
}

export interface TimeScaleTick {
	ms: number;
	label: string;
}

export interface TimeScale {
	unit: string;
	unitMs: number;
	ticks: TimeScaleTick[];
}

// ─── Nice time units for the scale header ──────────────────────────────────

const NICE_UNITS: Array<{ ms: number; label: string }> = [
	{ ms: 0.1, label: "100\u00B5s" },
	{ ms: 0.5, label: "500\u00B5s" },
	{ ms: 1, label: "1ms" },
	{ ms: 2, label: "2ms" },
	{ ms: 5, label: "5ms" },
	{ ms: 10, label: "10ms" },
	{ ms: 20, label: "20ms" },
	{ ms: 50, label: "50ms" },
	{ ms: 100, label: "100ms" },
	{ ms: 200, label: "200ms" },
	{ ms: 500, label: "500ms" },
	{ ms: 1000, label: "1s" },
	{ ms: 2000, label: "2s" },
	{ ms: 5000, label: "5s" },
	{ ms: 10000, label: "10s" },
	{ ms: 30000, label: "30s" },
	{ ms: 60000, label: "1m" },
	{ ms: 300000, label: "5m" },
];

// ─── Tree construction ─────────────────────────────────────────────────────

/**
 * Build a forest of SpanTreeNodes from a flat list of spans.
 *
 * 1. Index spans by spanId.
 * 2. Find roots (no parentSpanId, or parent not in set).
 * 3. Build children lists.
 * 4. Sort roots and children by startTimeUnixNano.
 * 5. Calculate depth for indentation.
 */
export function buildSpanTree(spans: SpanData[]): SpanTreeNode[] {
	if (spans.length === 0) return [];

	// Index by spanId
	const byId = new Map<string, SpanData>();
	for (const span of spans) {
		byId.set(span.spanId, span);
	}

	// Group children by parent
	const childrenOf = new Map<string, SpanData[]>();
	const roots: SpanData[] = [];

	for (const span of spans) {
		if (span.parentSpanId === "" || !byId.has(span.parentSpanId)) {
			roots.push(span);
		} else {
			let list = childrenOf.get(span.parentSpanId);
			if (!list) {
				list = [];
				childrenOf.set(span.parentSpanId, list);
			}
			list.push(span);
		}
	}

	// Sort by start time
	const sortByTime = (a: SpanData, b: SpanData): number => {
		if (a.startTimeUnixNano < b.startTimeUnixNano) return -1;
		if (a.startTimeUnixNano > b.startTimeUnixNano) return 1;
		return 0;
	};

	roots.sort(sortByTime);

	function buildNode(
		span: SpanData,
		depth: number,
		isLast: boolean,
		prefixParts: boolean[],
	): SpanTreeNode {
		const kids = (childrenOf.get(span.spanId) ?? []).slice().sort(sortByTime);

		const childNodes: SpanTreeNode[] = kids.map((child, i) => {
			const childIsLast = i === kids.length - 1;
			return buildNode(child, depth + 1, childIsLast, [
				...prefixParts,
				!isLast,
			]);
		});

		return {
			span,
			children: childNodes,
			depth,
			expanded: true, // Start expanded
			isLastChild: isLast,
			prefixParts,
		};
	}

	return roots.map((root, i) => buildNode(root, 0, i === roots.length - 1, []));
}

// ─── Flatten (DFS, respecting collapse state) ──────────────────────────────

/**
 * Depth-first flatten of the span tree, skipping children of collapsed nodes.
 * Returns a flat list suitable for rendering.
 */
export function flattenSpanTree(
	roots: SpanTreeNode[],
	expandedSet?: Set<string>,
): SpanTreeNode[] {
	const result: SpanTreeNode[] = [];

	function walk(nodes: SpanTreeNode[]): void {
		for (const node of nodes) {
			// Determine effective expanded state
			const isExpanded = expandedSet
				? expandedSet.has(node.span.spanId)
				: node.expanded;

			// Push a view of this node with the correct expanded state
			result.push({
				...node,
				expanded: isExpanded,
			});

			if (isExpanded && node.children.length > 0) {
				walk(node.children);
			}
		}
	}

	walk(roots);
	return result;
}

// ─── Trace duration ────────────────────────────────────────────────────────

/**
 * Calculate the overall trace timing from a list of spans.
 */
export function getTraceDuration(spans: SpanData[]): TraceTiming {
	if (spans.length === 0) {
		return { startNano: 0n, endNano: 0n, durationMs: 0 };
	}

	let startNano = spans[0]?.startTimeUnixNano;
	let endNano = spans[0]?.endTimeUnixNano;

	for (const span of spans) {
		if (span.startTimeUnixNano < startNano) {
			startNano = span.startTimeUnixNano;
		}
		if (span.endTimeUnixNano > endNano) {
			endNano = span.endTimeUnixNano;
		}
	}

	const durationMs = Number(endNano - startNano) / 1_000_000;

	return { startNano, endNano, durationMs };
}

// ─── Time scale calculation ────────────────────────────────────────────────

/**
 * Calculate evenly-spaced time ticks for the timeline header.
 *
 * Picks the smallest "nice" unit that results in a reasonable number of ticks
 * (between 3 and 10) for the available width.
 */
export function calculateTimeScale(
	durationMs: number,
	width: number,
): TimeScale {
	if (durationMs <= 0 || width <= 0) {
		return { unit: "0ms", unitMs: 1, ticks: [{ ms: 0, label: "0" }] };
	}

	// Target: roughly one tick every 8-15 characters
	const idealTickCount = Math.max(2, Math.floor(width / 12));

	// Find the best unit
	// biome-ignore lint/style/noNonNullAssertion: NICE_UNITS is a non-empty constant array
	let bestUnit = NICE_UNITS[NICE_UNITS.length - 1]!;

	for (const unit of NICE_UNITS) {
		const tickCount = Math.floor(durationMs / unit.ms);
		if (tickCount >= 2 && tickCount <= idealTickCount * 2) {
			bestUnit = unit;
			break;
		}
	}

	// Generate ticks
	const ticks: TimeScaleTick[] = [];
	const numTicks = Math.floor(durationMs / bestUnit.ms);

	for (let i = 0; i <= numTicks; i++) {
		const ms = i * bestUnit.ms;
		if (ms > durationMs) break;

		let label: string;
		if (ms === 0) {
			label = "0";
		} else if (bestUnit.ms >= 1000) {
			label = `${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)}s`;
		} else if (bestUnit.ms >= 1) {
			label = `${ms.toFixed(ms % 1 === 0 ? 0 : 1)}ms`;
		} else {
			label = `${(ms * 1000).toFixed(0)}\u00B5s`;
		}

		ticks.push({ ms, label });
	}

	// Always include the end tick
	if (ticks.length > 0 && ticks[ticks.length - 1]?.ms < durationMs) {
		let endLabel: string;
		if (durationMs >= 1000) {
			endLabel = `${(durationMs / 1000).toFixed(1)}s`;
		} else if (durationMs >= 1) {
			endLabel = `${durationMs.toFixed(1)}ms`;
		} else {
			endLabel = `${(durationMs * 1000).toFixed(0)}\u00B5s`;
		}
		ticks.push({ ms: durationMs, label: endLabel });
	}

	return {
		unit: bestUnit.label,
		unitMs: bestUnit.ms,
		ticks,
	};
}
