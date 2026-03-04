import { useState, useCallback, useMemo } from "react"
import { Box, Text, useInput, useStdout } from "ink"
import { useOtelStore } from "../../store/index.js"
import { CommandBar } from "../shared/CommandBar.js"
import { LogTable } from "./LogTable.js"
import { LogDetail } from "./LogDetail.js"
import { LogBody } from "./LogBody.js"

// ── Focus panels ─────────────────────────────────────────────────────

type FocusPanel = "table" | "detail" | "body"

// ── Filter input ─────────────────────────────────────────────────────

interface FilterInputProps {
	value: string
	onChange: (value: string) => void
	onSubmit: () => void
}

function FilterInput({ value, onChange, onSubmit }: FilterInputProps) {
	useInput(
		(input, key) => {
			if (key.return || key.escape) {
				onSubmit()
				return
			}
			if (key.backspace || key.delete) {
				onChange(value.slice(0, -1))
				return
			}
			// Only accept printable characters
			if (input && !key.ctrl && !key.meta) {
				onChange(value + input)
			}
		},
		{ isActive: true },
	)

	return (
		<Box height={1} paddingX={1}>
			<Text bold color="#F4D03F">
				/{" "}
			</Text>
			<Text>{value}</Text>
			<Text color="#5DADE2">{"\u2588"}</Text>
		</Box>
	)
}

// ── Command definitions ──────────────────────────────────────────────

const COMMANDS = [
	{ key: "/", label: "filter" },
	{ key: "^F", label: "datetime" },
	{ key: "y", label: "copy" },
	{ key: "^X", label: "clear" },
	{ key: "d", label: "detail" },
	{ key: "o", label: "table" },
	{ key: "b", label: "body" },
]

// ── Resize limits ────────────────────────────────────────────────────

const MIN_PANEL_PCT = 20
const MAX_PANEL_PCT = 80
const RESIZE_STEP = 5

// ── Main component ──────────────────────────────────────────────────

/**
 * LogsPage: Main logs view with 3-panel layout.
 *
 * Top area: horizontal split between LogTable (left) and LogDetail (right).
 * Bottom area: LogBody panel.
 *
 * Layout is resizable via Ctrl+H/L (horizontal) and Ctrl+K/J (vertical).
 * Focus management: o = table, d = detail, b = body.
 */
export function LogsPage() {
	const { stdout } = useStdout()
	const termHeight = stdout.rows || 24

	// Focus state
	const [activePanel, setActivePanel] = useState<FocusPanel>("table")
	const [filterMode, setFilterMode] = useState(false)

	// Layout percentages
	const [horizontalSplit, setHorizontalSplit] = useState(55) // table width %
	const [verticalSplit, setVerticalSplit] = useState(80) // top area height %

	// Store selectors
	const filteredLogs = useOtelStore(s => s.filteredLogs)
	const selectedLogIndex = useOtelStore(s => s.selectedLogIndex)
	const logFilter = useOtelStore(s => s.logFilter)
	const setLogFilter = useOtelStore(s => s.setLogFilter)

	// Selected log
	const selectedLog = useMemo(() => {
		if (filteredLogs.length === 0) return null
		const idx = Math.min(selectedLogIndex, filteredLogs.length - 1)
		return filteredLogs[idx] ?? null
	}, [filteredLogs, selectedLogIndex])

	// Filter activation
	const activateFilter = useCallback(() => {
		setFilterMode(true)
	}, [])

	const deactivateFilter = useCallback(() => {
		setFilterMode(false)
	}, [])

	const handleFilterChange = useCallback(
		(value: string) => {
			setLogFilter(value)
		},
		[setLogFilter],
	)

	// Panel focus shortcuts and resize (only when not in filter mode)
	useInput(
		(input, key) => {
			if (filterMode) return

			// Panel focus
			if (input === "o") {
				setActivePanel("table")
				return
			}
			if (input === "d") {
				setActivePanel("detail")
				return
			}
			if (input === "b") {
				setActivePanel("body")
				return
			}

			// Tab to cycle focus
			if (key.tab) {
				setActivePanel(prev => {
					if (prev === "table") return "detail"
					if (prev === "detail") return "body"
					return "table"
				})
				return
			}

			// Resize horizontal split: Ctrl+H (shrink table) / Ctrl+L (grow table)
			if (key.ctrl && input === "h") {
				setHorizontalSplit(prev => Math.max(MIN_PANEL_PCT, prev - RESIZE_STEP))
				return
			}
			if (key.ctrl && input === "l") {
				setHorizontalSplit(prev => Math.min(MAX_PANEL_PCT, prev + RESIZE_STEP))
				return
			}

			// Resize vertical split: Ctrl+K (shrink body) / Ctrl+J (grow body)
			if (key.ctrl && input === "k") {
				setVerticalSplit(prev => Math.min(MAX_PANEL_PCT, prev + RESIZE_STEP))
				return
			}
			if (key.ctrl && input === "j") {
				setVerticalSplit(prev => Math.max(MIN_PANEL_PCT, prev - RESIZE_STEP))
				return
			}
		},
		{ isActive: !filterMode },
	)

	// Compute layout dimensions
	const availableHeight = Math.max(4, termHeight - 4) // reserve for tab bar + command bar
	const topHeight = Math.max(
		3,
		Math.floor((availableHeight * verticalSplit) / 100),
	)
	const bottomHeight = Math.max(3, availableHeight - topHeight)

	return (
		<Box flexDirection="column" flexGrow={1} overflow="hidden">
			{/* Top area: Table + Detail */}
			<Box height={topHeight} flexShrink={0}>
				{/* Log Table (left) */}
				<Box width={`${horizontalSplit}%`} flexShrink={0}>
					<LogTable
						logs={filteredLogs}
						isActive={activePanel === "table" && !filterMode}
						onActivateFilter={activateFilter}
					/>
				</Box>

				{/* Log Detail (right) */}
				<Box width={`${100 - horizontalSplit}%`} flexShrink={0}>
					<LogDetail
						log={selectedLog}
						isActive={activePanel === "detail" && !filterMode}
					/>
				</Box>
			</Box>

			{/* Bottom area: Body */}
			<Box height={bottomHeight} flexShrink={0}>
				<Box flexGrow={1}>
					<LogBody
						body={selectedLog?.body ?? ""}
						attributes={selectedLog?.attributes ?? []}
						isActive={activePanel === "body" && !filterMode}
					/>
				</Box>
			</Box>

			{/* Filter input or Command bar */}
			{filterMode ? (
				<FilterInput
					value={logFilter}
					onChange={handleFilterChange}
					onSubmit={deactivateFilter}
				/>
			) : (
				<CommandBar commands={COMMANDS} />
			)}
		</Box>
	)
}
