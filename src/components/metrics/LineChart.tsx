import { useMemo } from "react"
import { Box, Text } from "ink"
import asciichart from "asciichart"

import type { NumberDataPoint, Attribute } from "../../types/index.js"

/**
 * Cycle of ANSI color codes for multi-series charts.
 * These map to asciichart's built-in color constants.
 */
const SERIES_COLORS = [
	asciichart.cyan,
	asciichart.green,
	asciichart.yellow,
	asciichart.magenta,
	asciichart.blue,
	asciichart.red,
	asciichart.lightgray,
	asciichart.lightcyan,
	asciichart.lightgreen,
	asciichart.lightyellow,
] as string[]

/** Ink-compatible hex colors matching the ANSI series above. */
const SERIES_HEX = [
	"#00FFFF", // cyan
	"#00FF00", // green
	"#FFFF00", // yellow
	"#FF00FF", // magenta
	"#5555FF", // blue
	"#FF0000", // red
	"#AAAAAA", // lightgray
	"#55FFFF", // lightcyan
	"#55FF55", // lightgreen
	"#FFFF55", // lightyellow
]

export interface LineChartProps {
	dataPoints: NumberDataPoint[]
	width: number
	height: number
	groupIndex: number
	onChangeGroup: (delta: number) => void
}

/** Build a stable string key from an attribute set for grouping. */
function attrKey(attrs: Attribute[]): string {
	if (attrs.length === 0) return "__no_attrs__"
	const sorted = [...attrs].sort((a, b) => a.key.localeCompare(b.key))
	return sorted.map(a => `${a.key}=${String(a.value)}`).join(",")
}

/** Human-readable label for an attribute group. */
function attrLabel(attrs: Attribute[]): string {
	if (attrs.length === 0) return "(no attributes)"
	const sorted = [...attrs].sort((a, b) => a.key.localeCompare(b.key))
	return sorted.map(a => `${a.key}=${String(a.value)}`).join(", ")
}

/** Group data points by their attribute combinations. */
function groupByAttributes(
	dataPoints: NumberDataPoint[],
): Map<string, { label: string; points: NumberDataPoint[] }> {
	const groups = new Map<string, { label: string; points: NumberDataPoint[] }>()

	for (const dp of dataPoints) {
		const key = attrKey(dp.attributes)
		let group = groups.get(key)
		if (!group) {
			group = { label: attrLabel(dp.attributes), points: [] }
			groups.set(key, group)
		}
		group.points.push(dp)
	}

	// Sort points within each group by timestamp
	for (const group of groups.values()) {
		group.points.sort((a, b) => {
			if (a.timeUnixNano < b.timeUnixNano) return -1
			if (a.timeUnixNano > b.timeUnixNano) return 1
			return 0
		})
	}

	return groups
}

/**
 * Build a number array for asciichart by mapping timestamps to positions
 * and linearly interpolating gaps.
 */
function buildSeries(
	points: NumberDataPoint[],
	startNano: bigint,
	durationNano: bigint,
	chartWidth: number,
): number[] {
	if (points.length === 0) return []
	if (chartWidth <= 0) return []

	// Single point: fill the whole width
	if (points.length === 1 || durationNano === 0n) {
		return new Array(Math.max(chartWidth, 1)).fill(points[0]!.value)
	}

	// Map each point to an x-position
	const mapped: Array<{ x: number; y: number }> = []
	for (const p of points) {
		const relNano = p.timeUnixNano - startNano
		const x = Math.round(
			(Number(relNano) / Number(durationNano)) * (chartWidth - 1),
		)
		mapped.push({ x: Math.max(0, Math.min(chartWidth - 1, x)), y: p.value })
	}

	// Build array with linear interpolation between known points
	const result = new Array<number>(chartWidth)

	// Fill known positions (last write wins for overlapping positions)
	const known = new Map<number, number>()
	for (const m of mapped) {
		known.set(m.x, m.y)
	}

	// Get sorted known positions
	const sortedPositions = [...known.entries()].sort((a, b) => a[0] - b[0])

	if (sortedPositions.length === 1) {
		result.fill(sortedPositions[0]![1])
		return result
	}

	// Fill before first known point
	for (let i = 0; i < sortedPositions[0]![0]; i++) {
		result[i] = sortedPositions[0]![1]
	}

	// Interpolate between known points
	for (let s = 0; s < sortedPositions.length - 1; s++) {
		const [x0, y0] = sortedPositions[s]!
		const [x1, y1] = sortedPositions[s + 1]!
		result[x0] = y0
		result[x1] = y1

		const dx = x1 - x0
		if (dx > 1) {
			for (let i = 1; i < dx; i++) {
				result[x0 + i] = y0 + ((y1 - y0) * i) / dx
			}
		}
	}

	// Fill after last known point
	const lastPos = sortedPositions[sortedPositions.length - 1]!
	for (let i = lastPos[0] + 1; i < chartWidth; i++) {
		result[i] = lastPos[1]
	}

	return result
}

/**
 * Time-series line chart for numeric metrics (Gauge, Sum).
 *
 * Groups data points by attribute combinations, renders with asciichart
 * using different colors per group. Navigation between attribute groups
 * is handled by the parent via groupIndex and onChangeGroup.
 */
export function LineChart({
	dataPoints,
	width,
	height,
	groupIndex,
	onChangeGroup: _onChangeGroup,
}: LineChartProps) {
	const chart = useMemo(() => {
		if (dataPoints.length === 0) {
			return { text: "", groups: [], totalGroups: 0, currentLabel: "" }
		}

		const groupMap = groupByAttributes(dataPoints)
		const groupEntries = [...groupMap.values()]
		const totalGroups = groupEntries.length

		if (totalGroups === 0) {
			return { text: "", groups: [], totalGroups: 0, currentLabel: "" }
		}

		// Find global time window across all groups
		let earliest = dataPoints[0]!.timeUnixNano
		let latest = dataPoints[0]!.timeUnixNano
		for (const dp of dataPoints) {
			if (dp.timeUnixNano < earliest) earliest = dp.timeUnixNano
			if (dp.timeUnixNano > latest) latest = dp.timeUnixNano
		}
		const duration = latest - earliest

		// Label width for y-axis: estimate from values
		const labelWidth = 8
		// Reserve space for y-axis labels + borders
		const chartWidth = Math.max(width - labelWidth - 4, 10)
		// Reserve rows for title + legend
		const chartHeight = Math.max(height - 4, 3)

		// Build series for each group
		const allSeries: number[][] = []
		const legends: Array<{ label: string; colorIdx: number }> = []

		for (let i = 0; i < groupEntries.length; i++) {
			const group = groupEntries[i]!
			const series = buildSeries(group.points, earliest, duration, chartWidth)
			if (series.length > 0) {
				allSeries.push(series)
				legends.push({ label: group.label, colorIdx: i })
			}
		}

		if (allSeries.length === 0) {
			return { text: "", groups: [] as Array<{ label: string; colorIdx: number }>, totalGroups, currentLabel: "" }
		}

		// Build color array for asciichart
		const colors = legends.map(
			l => SERIES_COLORS[l.colorIdx % SERIES_COLORS.length]!,
		)

		const padding = "      "

		try {
			const plotText = asciichart.plot(allSeries, {
				height: chartHeight,
				colors,
				padding,
				format: (x: number) => {
					const s =
						x >= 1000
							? `${(x / 1000).toFixed(1)}k`
							: x >= 1
								? x.toFixed(1)
								: x.toFixed(2)
					return (padding + s).slice(-padding.length)
				},
			})

			const currentGroup = groupEntries[groupIndex % totalGroups]
			return {
				text: plotText,
				groups: legends,
				totalGroups,
				currentLabel: currentGroup?.label ?? "",
			}
		} catch {
			return {
				text: "(chart render error)",
				groups: legends,
				totalGroups,
				currentLabel: "",
			}
		}
	}, [dataPoints, width, height, groupIndex])

	if (dataPoints.length === 0) {
		return (
			<Box flexDirection="column" flexGrow={1} paddingX={1}>
				<Text dimColor>No data points to chart</Text>
			</Box>
		)
	}

	return (
		<Box flexDirection="column" flexGrow={1} overflow="hidden">
			{/* Chart body */}
			<Box flexDirection="column" flexGrow={1} paddingLeft={1}>
				{chart.text.split("\n").map((line: string, i: number) => (
					<Text key={i} wrap="truncate">
						{line}
					</Text>
				))}
			</Box>

			{/* Legend */}
			{chart.groups.length > 0 && (
				<Box paddingX={1} height={1} flexShrink={0}>
					{chart.groups.map((g, i) => (
						<Box key={g.label} marginRight={2}>
							<Text color={SERIES_HEX[g.colorIdx % SERIES_HEX.length]}>
								{"--"}
							</Text>
							<Text dimColor> {g.label}</Text>
						</Box>
					))}
				</Box>
			)}
		</Box>
	)
}
