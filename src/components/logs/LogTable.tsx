import { useState, useCallback, useMemo, useEffect } from "react"
import { Box, Text, useInput, useStdout } from "ink"
import type { LogData } from "../../types/index.js"
import { useOtelStore } from "../../store/index.js"
import { formatTimestamp } from "../../utils/datetime.js"
import { getServiceColor, SEVERITY_COLORS } from "../../utils/colors.js"
import clipboard from "clipboardy"

export interface LogTableProps {
	logs: LogData[]
	isActive: boolean
	onActivateFilter: () => void
}

// ── Column widths ────────────────────────────────────────────────────

const COL_TRACE_ID = 8
const COL_SERVICE = 12
const COL_TIME_SHORT = 12 // HH:mm:ss.SSS
const COL_TIME_FULL = 26 // YYYY-MM-DD HH:mm:ss.SSSSSSZ
const COL_SEVERITY = 5
const COL_EVENT = 10
const COL_PADDING = 7 // spaces between columns + borders

// ── Helpers ──────────────────────────────────────────────────────────

function truncate(s: string, maxLen: number): string {
	if (s.length <= maxLen) return s.padEnd(maxLen)
	return `${s.slice(0, maxLen - 2)}..`
}

function padRight(s: string, len: number): string {
	if (s.length >= len) return s.slice(0, len)
	return s + " ".repeat(len - s.length)
}

function severityShort(sev: string): string {
	switch (sev) {
		case "FATAL":
			return "FATAL"
		case "ERROR":
			return "ERROR"
		case "WARN":
			return " WARN"
		case "INFO":
			return " INFO"
		case "DEBUG":
			return "DEBUG"
		case "TRACE":
			return "TRACE"
		default:
			return " ??? "
	}
}

/**
 * Get a single-line preview of the log body, stripping newlines.
 */
function bodyPreview(body: string, maxLen: number): string {
	const singleLine = body.replace(/[\n\r]+/g, " ").trim()
	if (singleLine.length <= maxLen) return singleLine
	if (maxLen <= 2) return singleLine.slice(0, maxLen)
	return `${singleLine.slice(0, maxLen - 1)}\u2026`
}

// ── Component ────────────────────────────────────────────────────────

/**
 * Log table with virtual scrolling, severity coloring, and trace correlation.
 *
 * Keyboard shortcuts:
 *   j/k or arrow keys: navigate
 *   g/G:               jump to first/last
 *   /:                 activate filter
 *   Ctrl+F:            toggle full datetime
 *   y:                 copy selected log body to clipboard
 *   Ctrl+X:            clear all data
 *   Enter:             open timeline if selected log has a trace in cache
 */
export function LogTable({ logs, isActive, onActivateFilter }: LogTableProps) {
	const { stdout } = useStdout()
	const termWidth = stdout.columns || 80

	const selectedLogIndex = useOtelStore(s => s.selectedLogIndex)
	const setSelectedLogIndex = useOtelStore(s => s.setSelectedLogIndex)
	const fullDatetime = useOtelStore(s => s.fullDatetime)
	const toggleFullDatetime = useOtelStore(s => s.toggleFullDatetime)
	const traceCache = useOtelStore(s => s.traceCache)
	const openTimeline = useOtelStore(s => s.openTimeline)
	const flush = useOtelStore(s => s.flush)

	const [scrollOffset, setScrollOffset] = useState(0)
	const totalLogs = logs.length

	// Clamp index when logs change
	useEffect(() => {
		if (totalLogs === 0) {
			if (selectedLogIndex !== 0) setSelectedLogIndex(0)
			return
		}
		if (selectedLogIndex >= totalLogs) {
			setSelectedLogIndex(totalLogs - 1)
		}
	}, [totalLogs, selectedLogIndex, setSelectedLogIndex])

	// Compute column widths
	const timeColWidth = fullDatetime ? COL_TIME_FULL : COL_TIME_SHORT
	const fixedWidth =
		COL_TRACE_ID +
		COL_SERVICE +
		timeColWidth +
		COL_SEVERITY +
		COL_EVENT +
		COL_PADDING
	const bodyColWidth = Math.max(10, termWidth - fixedWidth - 4) // 4 for border

	// Compute visible area height (will be constrained by parent)
	const estimatedVisibleRows = Math.max(1, (stdout.rows || 24) - 10)

	// Auto-scroll to keep selection visible
	useEffect(() => {
		if (selectedLogIndex < scrollOffset) {
			setScrollOffset(selectedLogIndex)
		} else if (selectedLogIndex >= scrollOffset + estimatedVisibleRows) {
			setScrollOffset(selectedLogIndex - estimatedVisibleRows + 1)
		}
	}, [selectedLogIndex, scrollOffset, estimatedVisibleRows])

	const navigateUp = useCallback(() => {
		setSelectedLogIndex(Math.max(0, selectedLogIndex - 1))
	}, [selectedLogIndex, setSelectedLogIndex])

	const navigateDown = useCallback(() => {
		setSelectedLogIndex(Math.min(totalLogs - 1, selectedLogIndex + 1))
	}, [selectedLogIndex, totalLogs, setSelectedLogIndex])

	const goFirst = useCallback(() => {
		setSelectedLogIndex(0)
		setScrollOffset(0)
	}, [setSelectedLogIndex])

	const goLast = useCallback(() => {
		if (totalLogs > 0) {
			setSelectedLogIndex(totalLogs - 1)
		}
	}, [totalLogs, setSelectedLogIndex])

	const copyBody = useCallback(() => {
		if (totalLogs === 0) return
		const log = logs[selectedLogIndex]
		if (log) {
			try {
				clipboard.writeSync(log.body)
			} catch {
				// Clipboard may not be available in all environments
			}
		}
	}, [logs, selectedLogIndex, totalLogs])

	const handleEnter = useCallback(() => {
		if (totalLogs === 0) return
		const log = logs[selectedLogIndex]
		if (log?.traceId && traceCache.byTraceId.has(log.traceId)) {
			openTimeline(log.traceId)
		}
	}, [logs, selectedLogIndex, totalLogs, traceCache, openTimeline])

	useInput(
		(input, key) => {
			if (!isActive) return

			if (input === "j" || key.downArrow) {
				navigateDown()
			} else if (input === "k" || key.upArrow) {
				navigateUp()
			} else if (input === "g" && !key.ctrl) {
				goFirst()
			} else if (input === "G") {
				goLast()
			} else if (input === "/") {
				onActivateFilter()
			} else if (input === "f" && key.ctrl) {
				toggleFullDatetime()
			} else if (input === "y") {
				copyBody()
			} else if (input === "x" && key.ctrl) {
				flush()
			} else if (key.return) {
				handleEnter()
			}
		},
		{ isActive },
	)

	const borderColor = isActive ? "#5DADE2" : undefined

	// Visible rows
	const visibleLogs = useMemo(() => {
		return logs.slice(scrollOffset, scrollOffset + estimatedVisibleRows)
	}, [logs, scrollOffset, estimatedVisibleRows])

	return (
		<Box
			flexDirection="column"
			borderStyle="single"
			borderColor={borderColor}
			overflow="hidden"
		>
			{/* Title */}
			<Box height={1} flexShrink={0} paddingX={1}>
				<Text
					bold
					color={isActive ? "#5DADE2" : undefined}
					dimColor={!isActive}
				>
					Logs (o)
				</Text>
				<Text dimColor> [{totalLogs}]</Text>
			</Box>

			{/* Header row */}
			<Box height={1} flexShrink={0} paddingX={1}>
				<Text bold dimColor>
					{padRight("TraceID", COL_TRACE_ID)} {padRight("Service", COL_SERVICE)}{" "}
					{padRight("Time", timeColWidth)} {padRight("Sev", COL_SEVERITY)}{" "}
					{padRight("Event", COL_EVENT)} Body
				</Text>
			</Box>

			{/* Log rows */}
			{totalLogs === 0 ? (
				<Box paddingX={1} paddingY={1}>
					<Text dimColor>No log records received yet...</Text>
				</Box>
			) : (
				visibleLogs.map((log, visIdx) => {
					const globalIdx = scrollOffset + visIdx
					const isSelected = globalIdx === selectedLogIndex
					const traceInCache =
						!!log.traceId && traceCache.byTraceId.has(log.traceId)

					return (
						<Box key={`log-${globalIdx}`} height={1} paddingX={1}>
							{isSelected ? (
								<Text inverse>
									{renderLogRow(
										log,
										fullDatetime,
										timeColWidth,
										bodyColWidth,
										traceInCache,
									)}
								</Text>
							) : (
								<>
									{/* Trace ID */}
									<Text
										color={traceInCache ? "#5DADE2" : undefined}
										dimColor={!traceInCache}
									>
										{truncate(log.traceId || "--------", COL_TRACE_ID)}
									</Text>
									<Text> </Text>

									{/* Service */}
									<Text color={getServiceColor(log.serviceName)}>
										{truncate(log.serviceName, COL_SERVICE)}
									</Text>
									<Text> </Text>

									{/* Timestamp */}
									<Text>
										{padRight(
											formatTimestamp(log.timeUnixNano, fullDatetime),
											timeColWidth,
										)}
									</Text>
									<Text> </Text>

									{/* Severity */}
									<SeverityBadge severity={log.severityText} />
									<Text> </Text>

									{/* Event name */}
									<Text dimColor={!log.eventName}>
										{truncate(log.eventName || "----------", COL_EVENT)}
									</Text>
									<Text> </Text>

									{/* Body preview */}
									<Text dimColor>{bodyPreview(log.body, bodyColWidth)}</Text>
								</>
							)}
						</Box>
					)
				})
			)}
		</Box>
	)
}

// ── Severity badge ───────────────────────────────────────────────────

function SeverityBadge({ severity }: { severity: string }) {
	const color =
		SEVERITY_COLORS[severity as keyof typeof SEVERITY_COLORS] ?? "#ABB2B9"
	const isFatal = severity === "FATAL"

	return (
		<Text color={color} bold={isFatal || severity === "ERROR"}>
			{severityShort(severity)}
		</Text>
	)
}

// ── Plain text row for inverse rendering ────────────────────────────

function renderLogRow(
	log: LogData,
	fullDatetime: boolean,
	timeColWidth: number,
	bodyColWidth: number,
	_traceInCache: boolean,
): string {
	const traceId = truncate(log.traceId || "--------", COL_TRACE_ID)
	const service = truncate(log.serviceName, COL_SERVICE)
	const time = padRight(
		formatTimestamp(log.timeUnixNano, fullDatetime),
		timeColWidth,
	)
	const sev = severityShort(log.severityText)
	const event = truncate(log.eventName || "----------", COL_EVENT)
	const body = bodyPreview(log.body, bodyColWidth)

	return `${traceId} ${service} ${time} ${sev} ${event} ${body}`
}
