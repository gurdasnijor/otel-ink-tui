import { Box, Text, useInput } from "ink";
import { useMemo, useState } from "react";
import { useOtelStore } from "../../store/index.js";
import { getLogsByTraceId } from "../../store/log-cache.js";
import type { LogData } from "../../types/index.js";
import { SEVERITY_COLORS } from "../../utils/colors.js";
import { formatTimestamp } from "../../utils/datetime.js";

export interface TimelineLogPaneProps {
	traceId: string;
	selectedSpanId?: string;
	filterBySpan: boolean;
	collapsed: boolean;
	isActive: boolean;
}

/** Number of visible rows in collapsed mode. */
const COLLAPSED_ROWS = 3;

/**
 * Bottom log pane showing logs correlated with the current trace.
 *
 * Features:
 *   - Shows logs matching the traceId.
 *   - When filterBySpan=true, only shows logs matching selectedSpanId.
 *   - Columns: timestamp, severity (colored), service, body (truncated).
 *   - Collapsed mode: show only 3 rows.
 *   - Keyboard: j/k or arrows to scroll when active.
 */
export function TimelineLogPane({
	traceId,
	selectedSpanId,
	filterBySpan,
	collapsed,
	isActive,
}: TimelineLogPaneProps) {
	const logCache = useOtelStore((s) => s.logCache);
	const [scrollOffset, setScrollOffset] = useState(0);

	// Get all logs for this trace
	const allLogs = useMemo(
		() => getLogsByTraceId(logCache, traceId),
		[logCache, traceId],
	);

	// Apply span filter if active
	const filteredLogs = useMemo(() => {
		if (!filterBySpan || !selectedSpanId) return allLogs;
		return allLogs.filter((log) => log.spanId === selectedSpanId);
	}, [allLogs, filterBySpan, selectedSpanId]);

	// Sort by timestamp
	const sortedLogs = useMemo(
		() =>
			[...filteredLogs].sort((a, b) => {
				if (a.timeUnixNano < b.timeUnixNano) return -1;
				if (a.timeUnixNano > b.timeUnixNano) return 1;
				return 0;
			}),
		[filteredLogs],
	);

	const visibleRows = collapsed
		? COLLAPSED_ROWS
		: Math.max(COLLAPSED_ROWS, sortedLogs.length);
	const maxScroll = Math.max(0, sortedLogs.length - visibleRows);

	// Clamp scroll
	const adjustedScroll = Math.max(0, Math.min(scrollOffset, maxScroll));
	if (adjustedScroll !== scrollOffset) {
		setScrollOffset(adjustedScroll);
	}

	useInput(
		(input, key) => {
			if (sortedLogs.length === 0) return;

			if (input === "j" || key.downArrow) {
				setScrollOffset((prev) => Math.min(prev + 1, maxScroll));
			} else if (input === "k" || key.upArrow) {
				setScrollOffset((prev) => Math.max(prev - 1, 0));
			} else if (input === "g" && !key.shift) {
				setScrollOffset(0);
			} else if (input === "G") {
				setScrollOffset(maxScroll);
			}
		},
		{ isActive },
	);

	const visibleLogs = sortedLogs.slice(
		adjustedScroll,
		adjustedScroll + visibleRows,
	);

	const filterLabel = filterBySpan ? "span" : "all";
	const titleText = `Logs (l) \u2014 ${sortedLogs.length} logs found (L: collapse, A: toggle ${filterLabel} filter)`;

	return (
		<Box flexDirection="column" overflow="hidden">
			{/* Title bar */}
			<Box height={1} flexShrink={0}>
				<Text bold color={isActive ? "#5DADE2" : "#F4D03F"} wrap="truncate">
					{titleText}
				</Text>
			</Box>

			{/* Separator */}
			<Box height={1} flexShrink={0}>
				<Text dimColor>{"\u2500".repeat(200)}</Text>
			</Box>

			{/* Log rows */}
			{visibleLogs.length === 0 ? (
				<Box paddingX={1}>
					<Text dimColor>
						{sortedLogs.length === 0
							? "No logs found for this trace"
							: "No logs match the current filter"}
					</Text>
				</Box>
			) : (
				visibleLogs.map((log, i) => {
					const logKey = `${log.timeUnixNano}-${log.serviceName}-${i}`;
					return <LogRow key={logKey} log={log} />;
				})
			)}

			{/* Scroll indicator */}
			{sortedLogs.length > visibleRows && (
				<Box
					height={1}
					flexShrink={0}
					justifyContent="flex-end"
					paddingRight={1}
				>
					<Text dimColor>
						{adjustedScroll + 1}-
						{Math.min(adjustedScroll + visibleRows, sortedLogs.length)}/
						{sortedLogs.length}
					</Text>
				</Box>
			)}
		</Box>
	);
}

// ─── Individual log row ────────────────────────────────────────────────────

function LogRow({ log }: { log: LogData }) {
	const timestamp = formatTimestamp(log.timeUnixNano);
	const severityColor =
		SEVERITY_COLORS[log.severityText] ?? SEVERITY_COLORS.UNSPECIFIED;
	const severity = log.severityText.padEnd(5);

	// Truncate body for display
	const maxBodyLen = 60;
	const body =
		log.body.length > maxBodyLen
			? `${log.body.slice(0, maxBodyLen - 1)}\u2026`
			: log.body;

	return (
		<Box height={1}>
			<Box width={13} flexShrink={0}>
				<Text dimColor>{timestamp}</Text>
			</Box>
			<Text> </Text>
			<Box width={7} flexShrink={0}>
				<Text color={severityColor} bold>
					{severity}
				</Text>
			</Box>
			<Text> </Text>
			<Box width={14} flexShrink={0}>
				<Text color="#AF7AC5" wrap="truncate">
					{log.serviceName}
				</Text>
			</Box>
			<Text> </Text>
			<Box flexGrow={1}>
				<Text wrap="truncate">{body}</Text>
			</Box>
		</Box>
	);
}
