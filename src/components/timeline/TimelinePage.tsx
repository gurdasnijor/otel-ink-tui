import { Box, Text, useInput, useStdout } from "ink";
import { useCallback, useMemo, useState } from "react";
import { useOtelStore } from "../../store/index.js";
import { getSpansByTraceId } from "../../store/trace-cache.js";
import { formatDuration } from "../../utils/datetime.js";
import { CommandBar } from "../shared/CommandBar.js";
import {
	buildSpanTree,
	flattenSpanTree,
	getTraceDuration,
} from "./SpanTree.js";
import { TimelineDetail } from "./TimelineDetail.js";
import { TimelineGrid } from "./TimelineGrid.js";
import { TimelineLogPane } from "./TimelineLogPane.js";

// ─── Panel focus state ─────────────────────────────────────────────────────

type FocusPanel = "timeline" | "detail" | "logs";

// ─── Component ─────────────────────────────────────────────────────────────

/**
 * Full timeline view entered when pressing Enter on a trace.
 *
 * Three-panel vertical layout:
 *   - Timeline grid (waterfall visualization): ~50%
 *   - Span detail panel: ~25%
 *   - Log pane (trace-correlated logs): ~25%
 *
 * Keyboard:
 *   Esc       -> back to traces page
 *   t         -> focus timeline
 *   d         -> focus detail
 *   l         -> focus logs
 *   L         -> toggle log pane collapse
 *   A         -> toggle between all trace logs and span-filtered logs
 */
export function TimelinePage() {
	const { stdout } = useStdout();
	const columns = stdout.columns || 80;
	const rows = stdout.rows || 24;

	const traceId = useOtelStore((s) => s.selectedTraceId);
	const traceCache = useOtelStore((s) => s.traceCache);
	const closeTimeline = useOtelStore((s) => s.closeTimeline);

	const [focusPanel, setFocusPanel] = useState<FocusPanel>("timeline");
	const [selectedSpanIndex, setSelectedSpanIndex] = useState(0);
	const [logsCollapsed, setLogsCollapsed] = useState(false);
	const [filterBySpan, setFilterBySpan] = useState(false);

	// Get all spans for this trace
	const spans = useMemo(() => {
		if (!traceId) return [];
		return getSpansByTraceId(traceCache, traceId);
	}, [traceCache, traceId]);

	// Build the span tree and flatten it so we can resolve flat index -> span
	const flatNodes = useMemo(() => {
		const tree = buildSpanTree(spans);
		return flattenSpanTree(tree);
	}, [spans]);

	// Trace timing for the header
	const timing = useMemo(() => getTraceDuration(spans), [spans]);

	// Track selected span ID derived from the flat index
	const selectedSpan = useMemo(() => {
		if (flatNodes.length === 0) return undefined;
		const idx = Math.min(selectedSpanIndex, flatNodes.length - 1);
		return flatNodes[idx]?.span;
	}, [flatNodes, selectedSpanIndex]);

	// When selection changes in the grid, update selected span index
	const handleSelectSpan = useCallback((index: number) => {
		setSelectedSpanIndex(index);
	}, []);

	// No-op for toggle (expand/collapse is managed inside TimelineGrid)
	const handleToggleExpand = useCallback((_spanId: string) => {}, []);

	// Global keyboard handler
	useInput((input, key) => {
		if (key.escape) {
			closeTimeline();
			return;
		}

		// Panel focus switching (only when not in an input mode)
		if (input === "t" && !key.ctrl && !key.meta) {
			setFocusPanel("timeline");
			return;
		}
		if (input === "d" && !key.ctrl && !key.meta) {
			setFocusPanel("detail");
			return;
		}
		if (input === "l" && !key.ctrl && !key.meta && !key.shift) {
			setFocusPanel("logs");
			return;
		}

		// Log pane controls
		if (input === "L") {
			setLogsCollapsed((prev) => !prev);
			return;
		}
		if (input === "A") {
			setFilterBySpan((prev) => !prev);
			return;
		}
	});

	if (!traceId) {
		return (
			<Box paddingX={1}>
				<Text dimColor>No trace selected</Text>
			</Box>
		);
	}

	// Calculate panel heights
	// Reserve 2 for header line + command bar
	const availableHeight = rows - 2;
	const logPaneHeight = logsCollapsed ? 5 : Math.floor(availableHeight * 0.25);
	const detailHeight = Math.floor(availableHeight * 0.25);
	const timelineHeight = availableHeight - logPaneHeight - detailHeight;

	// Command bar entries
	const commands = [
		{ key: "Esc", label: "back" },
		{ key: "t", label: "timeline" },
		{ key: "d", label: "detail" },
		{ key: "l", label: "logs" },
		{ key: "L", label: logsCollapsed ? "expand logs" : "collapse logs" },
		{ key: "A", label: filterBySpan ? "all logs" : "span logs" },
		{ key: "j/k", label: "navigate" },
		{ key: "Enter", label: "expand/collapse" },
	];

	return (
		<Box flexDirection="column" width={columns} height={rows}>
			{/* Header */}
			<Box
				height={1}
				flexShrink={0}
				paddingX={1}
				justifyContent="space-between"
			>
				<Text bold color="#5DADE2">
					Timeline
				</Text>
				<Text dimColor>
					trace:{traceId.slice(0, 8)}
					{"\u2026"} | {spans.length} spans |{" "}
					{formatDuration(timing.durationMs)}
				</Text>
			</Box>

			{/* Timeline Grid Panel */}
			<Box
				flexDirection="column"
				height={timelineHeight}
				borderStyle="single"
				borderColor={focusPanel === "timeline" ? "#5DADE2" : "gray"}
				overflow="hidden"
			>
				<Box height={1} flexShrink={0} paddingX={1}>
					<Text
						bold={focusPanel === "timeline"}
						color={focusPanel === "timeline" ? "#5DADE2" : "white"}
					>
						Timeline (t)
					</Text>
				</Box>
				<TimelineGrid
					spans={spans}
					traceId={traceId}
					isActive={focusPanel === "timeline"}
					selectedSpanIndex={selectedSpanIndex}
					onSelectSpan={handleSelectSpan}
					onToggleExpand={handleToggleExpand}
					width={Math.max(1, columns - 2)}
					height={Math.max(1, timelineHeight - 3)}
				/>
			</Box>

			{/* Detail Panel */}
			<Box
				flexDirection="column"
				height={detailHeight}
				borderStyle="single"
				borderColor={focusPanel === "detail" ? "#5DADE2" : "gray"}
				overflow="hidden"
			>
				<Box height={1} flexShrink={0} paddingX={1}>
					<Text
						bold={focusPanel === "detail"}
						color={focusPanel === "detail" ? "#5DADE2" : "white"}
					>
						Detail (d)
					</Text>
				</Box>
				<Box flexDirection="column" flexGrow={1} overflow="hidden" paddingX={1}>
					<TimelineDetail
						span={selectedSpan}
						isActive={focusPanel === "detail"}
					/>
				</Box>
			</Box>

			{/* Log Pane */}
			<Box
				flexDirection="column"
				height={logPaneHeight}
				borderStyle="single"
				borderColor={focusPanel === "logs" ? "#5DADE2" : "gray"}
				overflow="hidden"
			>
				<Box flexDirection="column" flexGrow={1} overflow="hidden" paddingX={1}>
					<TimelineLogPane
						traceId={traceId}
						selectedSpanId={selectedSpan?.spanId}
						filterBySpan={filterBySpan}
						collapsed={logsCollapsed}
						isActive={focusPanel === "logs"}
					/>
				</Box>
			</Box>

			{/* Command bar */}
			<CommandBar commands={commands} />
		</Box>
	);
}
