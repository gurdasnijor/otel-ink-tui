import { useState, useMemo } from "react"
import { Box, useInput, useStdout } from "ink"

import { useOtelStore } from "../../store/index.js"
import { PanelLayout } from "../shared/PanelLayout.js"
import { CommandBar } from "../shared/CommandBar.js"
import { MetricTable } from "./MetricTable.js"
import { MetricDetail } from "./MetricDetail.js"
import { MetricChart } from "./MetricChart.js"

/** Which panel currently has focus. */
type FocusPanel = "table" | "detail" | "chart"

const COMMANDS = [
	{ key: "/", label: "filter" },
	{ key: "^X", label: "clear" },
	{ key: "m", label: "table" },
	{ key: "d", label: "detail" },
	{ key: "c", label: "chart" },
	{ key: "j/k", label: "navigate" },
	{ key: "\u2190 \u2192", label: "series" },
	{ key: "^H/^L", label: "resize H" },
	{ key: "^K/^J", label: "resize V" },
]

/**
 * Main metrics page with a 3-panel layout:
 *
 *   Left (25%):  MetricTable   - scrollable metric list with filter
 *   Right top (40%):  MetricDetail - tree view of selected metric
 *   Right bottom (60%): MetricChart  - line chart or histogram
 *
 * Focus: m = table, d = detail, c = chart
 * Panels are resizable via PanelLayout.
 */
export function MetricsPage() {
	const { stdout } = useStdout()
	const [focus, setFocus] = useState<FocusPanel>("table")

	// Store state
	const filteredMetrics = useOtelStore(s => s.filteredMetrics)
	const selectedMetricIndex = useOtelStore(s => s.selectedMetricIndex)
	const metricFilter = useOtelStore(s => s.metricFilter)
	const setMetricFilter = useOtelStore(s => s.setMetricFilter)
	const setSelectedMetricIndex = useOtelStore(s => s.setSelectedMetricIndex)

	// The currently selected metric (or null if no metrics / out of range)
	const selectedMetric = useMemo(() => {
		if (
			filteredMetrics.length === 0 ||
			selectedMetricIndex >= filteredMetrics.length
		) {
			return null
		}
		return filteredMetrics[selectedMetricIndex] ?? null
	}, [filteredMetrics, selectedMetricIndex])

	// Focus switching: only when not in filter mode inside the table
	useInput(
		(input, _key) => {
			if (input === "m") {
				setFocus("table")
			} else if (input === "d") {
				setFocus("detail")
			} else if (input === "c") {
				setFocus("chart")
			}
		},
		{ isActive: true },
	)

	// Terminal dimensions for chart sizing
	const termWidth = stdout.columns || 80
	const termHeight = stdout.rows || 24

	// Approximate dimensions for the chart panel
	// Right column is ~75% of width, chart is ~60% of right height
	const rightWidth = Math.floor(termWidth * 0.75)
	const rightHeight = Math.max(termHeight - 4, 10) // minus tab bar + command bar
	const chartHeight = Math.floor(rightHeight * 0.6)
	const detailHeight = Math.floor(rightHeight * 0.4)

	return (
		<Box flexDirection="column" flexGrow={1}>
			{/* Main content area */}
			<PanelLayout
				direction="horizontal"
				defaultRatio={0.25}
				minFirst={20}
				minSecond={30}
				isActive={true}
			>
				{/* Left: Metric Table */}
				<MetricTable
					metrics={filteredMetrics}
					selectedIndex={selectedMetricIndex}
					onSelect={setSelectedMetricIndex}
					isActive={focus === "table"}
					height={rightHeight}
					filterText={metricFilter}
					onFilterChange={setMetricFilter}
				/>

				{/* Right: Detail + Chart vertical split */}
				<PanelLayout
					direction="vertical"
					defaultRatio={0.4}
					minFirst={6}
					minSecond={8}
					isActive={true}
				>
					{/* Detail panel */}
					<MetricDetail
						metric={selectedMetric}
						isActive={focus === "detail"}
						height={detailHeight}
					/>

					{/* Chart panel */}
					<MetricChart
						metric={selectedMetric}
						isActive={focus === "chart"}
						width={rightWidth}
						height={chartHeight}
					/>
				</PanelLayout>
			</PanelLayout>

			{/* Command bar */}
			<CommandBar commands={COMMANDS} />
		</Box>
	)
}
