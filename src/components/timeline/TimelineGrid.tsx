import { Box, Text, useInput } from "ink";
import { useCallback, useMemo, useState } from "react";
import type { SpanData } from "../../types/index.js";
import { getServiceColor } from "../../utils/colors.js";
import { SpanBar } from "./SpanBar.js";
import {
	buildSpanTree,
	calculateTimeScale,
	flattenSpanTree,
	getTraceDuration,
	type SpanTreeNode,
} from "./SpanTree.js";

// ─── Props ─────────────────────────────────────────────────────────────────

export interface TimelineGridProps {
	spans: SpanData[];
	traceId: string;
	isActive: boolean;
	selectedSpanIndex: number;
	onSelectSpan: (index: number) => void;
	onToggleExpand: (spanId: string) => void;
	width: number;
	height: number;
}

// ─── Constants ─────────────────────────────────────────────────────────────

/** Width of the left column (span name with tree connectors). */
const NAME_COL_WIDTH = 32;

/** Separator between name and bar columns. */
const SEPARATOR = "\u2502";

// ─── Component ─────────────────────────────────────────────────────────────

/**
 * The waterfall timeline grid -- the flagship visualization.
 *
 * Left column: indented span names with tree connectors and expand/collapse.
 * Right column: proportional span bars with a time scale header.
 *
 * Keyboard (when isActive):
 *   j/k or arrows: navigate spans
 *   g/G:           first/last span
 *   Enter:         toggle expand/collapse
 *   PageUp/Down:   jump by viewport
 */
export function TimelineGrid({
	spans,
	traceId: _traceId,
	isActive,
	selectedSpanIndex,
	onSelectSpan,
	onToggleExpand,
	width,
	height,
}: TimelineGridProps) {
	// Track which spans are expanded by spanId
	const [expandedSet, setExpandedSet] = useState<Set<string>>(() => {
		// Start with all spans expanded
		const set = new Set<string>();
		for (const span of spans) {
			set.add(span.spanId);
		}
		return set;
	});

	// Build tree and flatten
	const tree = useMemo(() => buildSpanTree(spans), [spans]);
	const flatNodes = useMemo(
		() => flattenSpanTree(tree, expandedSet),
		[tree, expandedSet],
	);

	// Trace timing
	const timing = useMemo(() => getTraceDuration(spans), [spans]);

	// Bar area width
	const barWidth = Math.max(1, width - NAME_COL_WIDTH - 3); // -3 for separator + padding

	// Time scale
	const timeScale = useMemo(
		() => calculateTimeScale(timing.durationMs, barWidth),
		[timing.durationMs, barWidth],
	);

	// Viewport for virtual scrolling
	const headerHeight = 2; // scale header + separator
	const viewportRows = Math.max(1, height - headerHeight);

	// Scroll state
	const [scrollOffset, setScrollOffset] = useState(0);

	// Keep selected row in viewport
	const adjustedScroll = useMemo(() => {
		let s = scrollOffset;
		if (selectedSpanIndex < s) {
			s = selectedSpanIndex;
		}
		if (selectedSpanIndex >= s + viewportRows) {
			s = selectedSpanIndex - viewportRows + 1;
		}
		const maxScroll = Math.max(0, flatNodes.length - viewportRows);
		return Math.max(0, Math.min(s, maxScroll));
	}, [selectedSpanIndex, scrollOffset, viewportRows, flatNodes.length]);

	if (adjustedScroll !== scrollOffset) {
		setScrollOffset(adjustedScroll);
	}

	// Toggle expand handler
	const handleToggle = useCallback(
		(spanId: string) => {
			setExpandedSet((prev) => {
				const next = new Set(prev);
				if (next.has(spanId)) {
					next.delete(spanId);
				} else {
					next.add(spanId);
				}
				return next;
			});
			onToggleExpand(spanId);
		},
		[onToggleExpand],
	);

	// Keyboard navigation
	useInput(
		(input, key) => {
			if (flatNodes.length === 0) return;

			if (input === "j" || key.downArrow) {
				onSelectSpan(Math.min(selectedSpanIndex + 1, flatNodes.length - 1));
			} else if (input === "k" || key.upArrow) {
				onSelectSpan(Math.max(selectedSpanIndex - 1, 0));
			} else if (input === "g" && !key.shift) {
				onSelectSpan(0);
			} else if (input === "G") {
				onSelectSpan(flatNodes.length - 1);
			} else if (key.pageDown) {
				onSelectSpan(
					Math.min(selectedSpanIndex + viewportRows, flatNodes.length - 1),
				);
			} else if (key.pageUp) {
				onSelectSpan(Math.max(selectedSpanIndex - viewportRows, 0));
			} else if (key.return) {
				const node = flatNodes[selectedSpanIndex];
				if (node && node.children.length > 0) {
					handleToggle(node.span.spanId);
				}
			}
		},
		{ isActive },
	);

	// Visible slice
	const visibleNodes = flatNodes.slice(
		adjustedScroll,
		adjustedScroll + viewportRows,
	);

	return (
		<Box flexDirection="column" width={width} height={height} overflow="hidden">
			{/* Time scale header */}
			<TimeScaleHeader
				ticks={timeScale.ticks}
				barWidth={barWidth}
				durationMs={timing.durationMs}
				nameColWidth={NAME_COL_WIDTH}
			/>

			{/* Separator */}
			<Box height={1} flexShrink={0}>
				<Text dimColor>{"\u2500".repeat(NAME_COL_WIDTH)}</Text>
				<Text dimColor>{"\u253C"}</Text>
				<Text dimColor>{"\u2500".repeat(barWidth + 1)}</Text>
			</Box>

			{/* Span rows */}
			{visibleNodes.length === 0 ? (
				<Box paddingX={1}>
					<Text dimColor>No spans in this trace</Text>
				</Box>
			) : (
				visibleNodes.map((node, viewIdx) => {
					const actualIdx = adjustedScroll + viewIdx;
					const isSelected = actualIdx === selectedSpanIndex;

					return (
						<SpanRow
							key={node.span.spanId}
							node={node}
							isSelected={isSelected}
							nameColWidth={NAME_COL_WIDTH}
							barWidth={barWidth}
							traceStartNano={timing.startNano}
							traceDurationMs={timing.durationMs}
						/>
					);
				})
			)}

			{/* Scroll indicator */}
			{flatNodes.length > viewportRows && (
				<Box
					height={1}
					flexShrink={0}
					justifyContent="flex-end"
					paddingRight={1}
				>
					<Text dimColor>
						{adjustedScroll + 1}-
						{Math.min(adjustedScroll + viewportRows, flatNodes.length)}/
						{flatNodes.length}
					</Text>
				</Box>
			)}
		</Box>
	);
}

// ─── Time scale header ─────────────────────────────────────────────────────

function TimeScaleHeader({
	ticks,
	barWidth,
	durationMs,
	nameColWidth,
}: {
	ticks: Array<{ ms: number; label: string }>;
	barWidth: number;
	durationMs: number;
	nameColWidth: number;
}) {
	// Build the scale line character by character
	const nameHeader = "Span Names";
	const paddedName = nameHeader.padEnd(nameColWidth);

	// Build the bar area with tick labels
	const barLine = new Array(barWidth).fill(" ");

	for (const tick of ticks) {
		if (durationMs <= 0) continue;
		const pos = Math.floor((tick.ms / durationMs) * barWidth);
		const clampedPos = Math.max(0, Math.min(pos, barWidth - 1));

		// Place label at this position
		for (let c = 0; c < tick.label.length && clampedPos + c < barWidth; c++) {
			barLine[clampedPos + c] = tick.label[c];
		}
	}

	const barStr = barLine.join("");

	return (
		<Box height={1} flexShrink={0}>
			<Text bold dimColor wrap="truncate">
				{paddedName}
			</Text>
			<Text dimColor>{SEPARATOR}</Text>
			<Text dimColor wrap="truncate">
				{" "}
				{barStr}
			</Text>
		</Box>
	);
}

// ─── Individual span row ───────────────────────────────────────────────────

function SpanRow({
	node,
	isSelected,
	nameColWidth,
	barWidth,
	traceStartNano,
	traceDurationMs,
}: {
	node: SpanTreeNode;
	isSelected: boolean;
	nameColWidth: number;
	barWidth: number;
	traceStartNano: bigint;
	traceDurationMs: number;
}) {
	const { span } = node;

	// Build the name column with tree connectors
	const nameStr = buildSpanNameStr(node, nameColWidth);

	// Calculate bar ratios
	let startRatio = 0;
	let endRatio = 1;
	if (traceDurationMs > 0) {
		const spanStartMs =
			Number(span.startTimeUnixNano - traceStartNano) / 1_000_000;
		const spanEndMs = Number(span.endTimeUnixNano - traceStartNano) / 1_000_000;
		startRatio = spanStartMs / traceDurationMs;
		endRatio = spanEndMs / traceDurationMs;
	}

	const color = getServiceColor(span.serviceName);
	const isError = span.status.code === "ERROR";

	if (isSelected) {
		return (
			<Box height={1}>
				<Box width={nameColWidth} flexShrink={0}>
					<Text inverse wrap="truncate">
						{nameStr}
					</Text>
				</Box>
				<Text dimColor>{SEPARATOR}</Text>
				<Box flexShrink={0}>
					<Text> </Text>
					<SpanBar
						startRatio={startRatio}
						endRatio={endRatio}
						color={color}
						isError={isError}
						isSelected={true}
						barWidth={barWidth}
					/>
				</Box>
			</Box>
		);
	}

	return (
		<Box height={1}>
			<Box width={nameColWidth} flexShrink={0}>
				<SpanNameWithColor node={node} maxWidth={nameColWidth} />
			</Box>
			<Text dimColor>{SEPARATOR}</Text>
			<Box flexShrink={0}>
				<Text> </Text>
				<SpanBar
					startRatio={startRatio}
					endRatio={endRatio}
					color={color}
					isError={isError}
					isSelected={false}
					barWidth={barWidth}
				/>
			</Box>
		</Box>
	);
}

// ─── Name column with tree connectors ──────────────────────────────────────

/**
 * Build a plain-text name string with tree connectors for selected (inverse) rows.
 */
function buildSpanNameStr(node: SpanTreeNode, maxWidth: number): string {
	const { span, depth, isLastChild, children, expanded, prefixParts } = node;

	// Build prefix from ancestor levels
	let prefix = "";
	for (let d = 0; d < depth; d++) {
		if (d < prefixParts.length && prefixParts[d]) {
			prefix += "\u2502 ";
		} else {
			prefix += "  ";
		}
	}

	// Node connector (for non-root)
	if (depth > 0) {
		prefix += isLastChild ? "\u2514 " : "\u251C ";
	}

	// Expand/collapse indicator
	const hasChildren = children.length > 0;
	const icon = hasChildren ? (expanded ? "\u25BC " : "\u25B6 ") : "";

	// Service name + span name with duration
	const label = `${span.serviceName}: ${span.name}`;
	const full = `${prefix}${icon}${label}`;

	// Truncate to fit
	if (full.length > maxWidth) {
		return `${full.slice(0, maxWidth - 1)}\u2026`;
	}

	return full.padEnd(maxWidth);
}

/**
 * Render the span name with color coding (for non-selected rows).
 */
function SpanNameWithColor({
	node,
	maxWidth,
}: {
	node: SpanTreeNode;
	maxWidth: number;
}) {
	const { span, depth, isLastChild, children, expanded, prefixParts } = node;

	// Build prefix from ancestor levels
	let prefix = "";
	for (let d = 0; d < depth; d++) {
		if (d < prefixParts.length && prefixParts[d]) {
			prefix += "\u2502 ";
		} else {
			prefix += "  ";
		}
	}

	// Node connector
	if (depth > 0) {
		prefix += isLastChild ? "\u2514 " : "\u251C ";
	}

	// Expand/collapse indicator
	const hasChildren = children.length > 0;
	const icon = hasChildren ? (expanded ? "\u25BC " : "\u25B6 ") : "";

	const color = getServiceColor(span.serviceName);
	const isError = span.status.code === "ERROR";
	const nameColor = isError ? "#E74C3C" : color;

	// Truncate the label portion if needed
	const prefixLen = prefix.length + icon.length;
	const availableForLabel = maxWidth - prefixLen;
	let label = `${span.serviceName}: ${span.name}`;
	if (label.length > availableForLabel) {
		label = `${label.slice(0, Math.max(0, availableForLabel - 1))}\u2026`;
	}

	return (
		<Text wrap="truncate">
			<Text dimColor>{prefix}</Text>
			<Text dimColor>{icon}</Text>
			<Text color={nameColor}>{label}</Text>
		</Text>
	);
}
