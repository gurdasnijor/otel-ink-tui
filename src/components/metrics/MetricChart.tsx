import { useState } from "react"
import { Box, Text, useInput } from "ink"

import type {
	MetricData,
	NumberDataPoint,
	HistogramDataPoint,
} from "../../types/index.js"
import { LineChart } from "./LineChart.js"
import { HistogramChart } from "./HistogramChart.js"

export interface MetricChartProps {
	metric: MetricData | null
	isActive: boolean
	width: number
	height: number
}

/** Short type labels for display. */
function typeLabel(type: string): string {
	switch (type) {
		case "gauge":
			return "Gauge"
		case "sum":
			return "Sum"
		case "histogram":
			return "Hist"
		case "exponential_histogram":
			return "ExpH"
		case "summary":
			return "Summ"
		default:
			return type
	}
}

/**
 * Chart dispatcher that renders the appropriate chart type
 * based on the selected metric's type.
 *
 * - Gauge / Sum / ExponentialHistogram / Summary -> LineChart
 * - Histogram -> HistogramChart
 *
 * When active, left/right arrows navigate between attribute groups
 * (line chart) or data points (histogram).
 */
export function MetricChart({
	metric,
	isActive,
	width,
	height,
}: MetricChartProps) {
	const [groupIndex, setGroupIndex] = useState(0)
	const [pointIndex, setPointIndex] = useState(0)

	const isHistogram = metric?.type === "histogram"

	useInput(
		(_input, key) => {
			if (key.leftArrow) {
				if (isHistogram) {
					setPointIndex(prev => Math.max(0, prev - 1))
				} else {
					setGroupIndex(prev => Math.max(0, prev - 1))
				}
			} else if (key.rightArrow) {
				if (isHistogram) {
					setPointIndex(prev => prev + 1)
				} else {
					setGroupIndex(prev => prev + 1)
				}
			}
		},
		{ isActive },
	)

	if (!metric) {
		return (
			<Box
				flexDirection="column"
				borderStyle="round"
				borderColor={isActive ? "#5DADE2" : undefined}
				borderDimColor={!isActive}
				flexGrow={1}
				paddingX={1}
			>
				<Text bold color="#F4D03F">
					Chart
				</Text>
				<Box flexGrow={1} justifyContent="center" alignItems="center">
					<Text dimColor>Select a metric to view chart</Text>
				</Box>
			</Box>
		)
	}

	const titleInfo = isHistogram
		? `[${Math.min(pointIndex + 1, metric.dataPoints.length)}/${metric.dataPoints.length}]`
		: (() => {
				// Count unique attribute groups for line chart
				const seen = new Set<string>()
				for (const dp of metric.dataPoints as NumberDataPoint[]) {
					const key = dp.attributes
						.map(a => `${a.key}=${String(a.value)}`)
						.sort()
						.join(",")
					seen.add(key || "__no_attrs__")
				}
				const total = seen.size
				return `[${Math.min(groupIndex + 1, total)}/${total}]`
			})()

	// Inner dimensions: account for border (2) + padding (2)
	const innerWidth = Math.max(width - 4, 10)
	// Account for border (2) + title (1)
	const innerHeight = Math.max(height - 3, 5)

	return (
		<Box
			flexDirection="column"
			borderStyle="round"
			borderColor={isActive ? "#5DADE2" : undefined}
			borderDimColor={!isActive}
			flexGrow={1}
			overflow="hidden"
		>
			{/* Title */}
			<Box paddingX={1} height={1} flexShrink={0}>
				<Text bold color="#F4D03F">
					Chart
				</Text>
				<Text dimColor>
					{" "}
					{metric.name} {titleInfo} ({"\u2190"} {"\u2192"})
				</Text>
				<Text dimColor> [{typeLabel(metric.type)}]</Text>
			</Box>

			{/* Chart content */}
			{isHistogram ? (
				<HistogramChart
					dataPoints={metric.dataPoints as HistogramDataPoint[]}
					width={innerWidth}
					height={innerHeight}
					pointIndex={pointIndex}
					onChangePoint={d => setPointIndex(prev => Math.max(0, prev + d))}
				/>
			) : (
				<LineChart
					dataPoints={metric.dataPoints as NumberDataPoint[]}
					width={innerWidth}
					height={innerHeight}
					groupIndex={groupIndex}
					onChangeGroup={d => setGroupIndex(prev => Math.max(0, prev + d))}
				/>
			)}
		</Box>
	)
}
