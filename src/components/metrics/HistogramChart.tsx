import { useMemo } from "react"
import { Box, Text } from "ink"

import type { HistogramDataPoint, Attribute } from "../../types/index.js"

export interface HistogramChartProps {
	dataPoints: HistogramDataPoint[]
	width: number
	height: number
	pointIndex: number
	onChangePoint: (delta: number) => void
}

/** Build human-readable bucket labels from explicit bounds. */
function buildBucketLabels(bounds: number[]): string[] {
	if (bounds.length === 0) return ["inf"]

	const labels: string[] = []
	for (let i = 0; i <= bounds.length; i++) {
		if (i === 0) {
			labels.push(`\u2264${formatBound(bounds[0]!)}`)
		} else if (i === bounds.length) {
			labels.push(`\u2265${formatBound(bounds[i - 1]!)}`)
		} else {
			labels.push(`${formatBound(bounds[i - 1]!)}-${formatBound(bounds[i]!)}`)
		}
	}
	return labels
}

/** Format a bound value compactly. */
function formatBound(n: number): string {
	if (Number.isInteger(n)) return String(n)
	if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`
	if (Math.abs(n) >= 1) return n.toFixed(1)
	return n.toFixed(2)
}

/** Format a count compactly. */
function formatCount(n: number): string {
	if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
	if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
	return String(n)
}

/** Build attribute label for display. */
function attrLabel(attrs: Attribute[]): string {
	if (attrs.length === 0) return ""
	const sorted = [...attrs].sort((a, b) => a.key.localeCompare(b.key))
	return sorted.map(a => `${a.key}=${String(a.value)}`).join(", ")
}

/**
 * Horizontal bar chart for histogram data points.
 *
 * Renders bucket distribution with block characters, stats summary,
 * and attribute labels. Navigate between data points with pointIndex.
 */
export function HistogramChart({
	dataPoints,
	width,
	height: _height,
	pointIndex,
	onChangePoint: _onChangePoint,
}: HistogramChartProps) {
	const chart = useMemo(() => {
		if (dataPoints.length === 0) {
			return null
		}

		const idx = Math.max(0, Math.min(pointIndex, dataPoints.length - 1))
		const dp = dataPoints[idx]!

		const labels = buildBucketLabels(dp.explicitBounds)
		const counts = dp.bucketCounts

		// Find the max label width for alignment
		const maxLabelWidth = Math.max(
			...labels.map(l => l.length),
			7, // minimum
		)

		// Find max count for scaling
		const maxCount = Math.max(...counts, 1)

		// Max count string width
		const maxCountStr = formatCount(maxCount)
		const countWidth = Math.max(maxCountStr.length, 4)

		// Bar area width: total - label - spaces - count
		const barAreaWidth = Math.max(width - maxLabelWidth - countWidth - 6, 5)

		// Build rows
		const rows: Array<{
			label: string
			bar: string
			count: string
			fraction: number
		}> = []

		for (let i = 0; i < labels.length && i < counts.length; i++) {
			const label = labels[i]!
			const count = counts[i]!
			const fraction = maxCount > 0 ? count / maxCount : 0
			const barLen = Math.round(fraction * barAreaWidth)
			const bar = "\u2588".repeat(barLen)
			rows.push({
				label: label.padStart(maxLabelWidth),
				bar,
				count: formatCount(count),
				fraction,
			})
		}

		// Stats
		const stats = {
			count: dp.count,
			sum: dp.sum,
			min: dp.min,
			max: dp.max,
		}

		const attrs = attrLabel(dp.attributes)

		return {
			rows,
			stats,
			attrs,
			currentIndex: idx + 1,
			totalPoints: dataPoints.length,
		}
	}, [dataPoints, width, pointIndex, _height])

	if (!chart || dataPoints.length === 0) {
		return (
			<Box flexDirection="column" flexGrow={1} paddingX={1}>
				<Text dimColor>No histogram data</Text>
			</Box>
		)
	}

	return (
		<Box flexDirection="column" flexGrow={1} overflow="hidden">
			{/* Bars */}
			<Box flexDirection="column" flexGrow={1} paddingX={1} overflow="hidden">
				{chart.rows.map((row, i) => (
					<Box key={i} height={1}>
						<Text dimColor>{row.label} </Text>
						<Text color="#00FFFF">{row.bar}</Text>
						<Text> </Text>
						<Text dimColor>{row.count}</Text>
					</Box>
				))}
			</Box>

			{/* Stats line */}
			<Box paddingX={1} height={1} flexShrink={0}>
				<Text dimColor>
					Count: <Text color="#F4D03F">{formatCount(chart.stats.count)}</Text>
					{"  "}Sum: <Text color="#F4D03F">{chart.stats.sum.toFixed(2)}</Text>
					{"  "}Min: <Text color="#F4D03F">{chart.stats.min.toFixed(2)}</Text>
					{"  "}Max: <Text color="#F4D03F">{chart.stats.max.toFixed(2)}</Text>
				</Text>
			</Box>

			{/* Attributes */}
			{chart.attrs && (
				<Box paddingX={1} height={1} flexShrink={0}>
					<Text dimColor>{chart.attrs}</Text>
				</Box>
			)}
		</Box>
	)
}
