import { useMemo, useState } from "react"
import { Box, Text, useInput } from "ink"

import type { MetricData } from "../../types/index.js"

export interface MetricDetailProps {
	metric: MetricData | null
	isActive: boolean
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
			return "Histogram"
		case "exponential_histogram":
			return "ExponentialHistogram"
		case "summary":
			return "Summary"
		default:
			return type
	}
}

/**
 * Build the detail tree as an array of lines for the selected metric.
 *
 * Structure:
 *   Resource
 *   +-- service.name: ...
 *   +-- (sorted resource attributes)
 *
 *   Scope
 *   +-- name: ...
 *   +-- version: ...
 *
 *   Metric
 *   +-- name: ...
 *   +-- type: ...
 *   +-- description: ...
 *   +-- unit: ...
 *   +-- Data Points: N
 */
function buildDetailLines(metric: MetricData): string[] {
	const lines: string[] = []

	// Resource section
	lines.push("Resource")
	const resAttrs = [...metric.resource.attributes].sort((a, b) =>
		a.key.localeCompare(b.key),
	)
	for (let i = 0; i < resAttrs.length; i++) {
		const attr = resAttrs[i]!
		const prefix =
			i === resAttrs.length - 1 ? "\u2514\u2500\u2500 " : "\u251C\u2500\u2500 "
		lines.push(`${prefix}${attr.key}: ${String(attr.value)}`)
	}
	if (resAttrs.length === 0) {
		lines.push("\u2514\u2500\u2500 (no attributes)")
	}

	lines.push("")

	// Scope section
	lines.push("Scope")
	const scopeLines: Array<{ label: string; value: string }> = []
	if (metric.scope.name) {
		scopeLines.push({ label: "name", value: metric.scope.name })
	}
	if (metric.scope.version) {
		scopeLines.push({ label: "version", value: metric.scope.version })
	}
	if (metric.scope.attributes.length > 0) {
		for (const attr of metric.scope.attributes) {
			scopeLines.push({
				label: attr.key,
				value: String(attr.value),
			})
		}
	}
	for (let i = 0; i < scopeLines.length; i++) {
		const item = scopeLines[i]!
		const prefix =
			i === scopeLines.length - 1
				? "\u2514\u2500\u2500 "
				: "\u251C\u2500\u2500 "
		lines.push(`${prefix}${item.label}: ${item.value}`)
	}
	if (scopeLines.length === 0) {
		lines.push("\u2514\u2500\u2500 (no scope)")
	}

	lines.push("")

	// Metric section
	lines.push("Metric")
	const metricFields: Array<{ label: string; value: string }> = [
		{ label: "name", value: metric.name },
		{ label: "type", value: typeLabel(metric.type) },
	]
	if (metric.description) {
		metricFields.push({
			label: "description",
			value: metric.description,
		})
	}
	if (metric.unit) {
		metricFields.push({ label: "unit", value: metric.unit })
	}
	if (metric.aggregationTemporality !== "UNSPECIFIED") {
		metricFields.push({
			label: "temporality",
			value: metric.aggregationTemporality,
		})
	}
	if (metric.type === "sum") {
		metricFields.push({
			label: "monotonic",
			value: String(metric.isMonotonic),
		})
	}
	metricFields.push({
		label: "Data Points",
		value: String(metric.dataPoints.length),
	})

	for (let i = 0; i < metricFields.length; i++) {
		const field = metricFields[i]!
		const prefix =
			i === metricFields.length - 1
				? "\u2514\u2500\u2500 "
				: "\u251C\u2500\u2500 "
		lines.push(`${prefix}${field.label}: ${field.value}`)
	}

	return lines
}

/**
 * Detail tree panel for the selected metric.
 *
 * Shows resource attributes, instrumentation scope, and metric metadata
 * in a tree-like view. Supports scrolling when active.
 */
export function MetricDetail({ metric, isActive, height }: MetricDetailProps) {
	const [scrollOffset, setScrollOffset] = useState(0)

	const lines = useMemo(() => {
		if (!metric) return []
		return buildDetailLines(metric)
	}, [metric])

	// Reserve space for border (2) + title (1)
	const viewportHeight = Math.max(height - 3, 1)
	const maxScroll = Math.max(0, lines.length - viewportHeight)

	useInput(
		(input, key) => {
			if (input === "j" || key.downArrow) {
				setScrollOffset(prev => Math.min(prev + 1, maxScroll))
			} else if (input === "k" || key.upArrow) {
				setScrollOffset(prev => Math.max(prev - 1, 0))
			} else if (key.ctrl && input === "d") {
				setScrollOffset(prev =>
					Math.min(prev + Math.floor(viewportHeight / 2), maxScroll),
				)
			} else if (key.ctrl && input === "u") {
				setScrollOffset(prev =>
					Math.max(prev - Math.floor(viewportHeight / 2), 0),
				)
			} else if (input === "g" && !key.shift) {
				setScrollOffset(0)
			} else if (input === "G") {
				setScrollOffset(maxScroll)
			}
		},
		{ isActive },
	)

	// Reset scroll when metric changes
	const metricKey = metric ? `${metric.serviceName}:${metric.name}` : ""
	useMemo(() => {
		setScrollOffset(0)
	}, [metricKey])

	const visibleLines = lines.slice(scrollOffset, scrollOffset + viewportHeight)

	const hasOverflow = lines.length > viewportHeight
	const scrollPercent =
		maxScroll > 0 ? Math.round((scrollOffset / maxScroll) * 100) : 0

	return (
		<Box
			flexDirection="column"
			borderStyle="round"
			borderColor={isActive ? "#5DADE2" : undefined}
			borderDimColor={!isActive}
			flexGrow={1}
			paddingX={1}
			overflow="hidden"
		>
			{/* Title */}
			<Box height={1} flexShrink={0}>
				<Text bold color="#F4D03F">
					Detail
				</Text>
				{hasOverflow && <Text dimColor> [{scrollPercent}%]</Text>}
			</Box>

			{/* Content */}
			{!metric ? (
				<Box flexGrow={1} justifyContent="center" alignItems="center">
					<Text dimColor>Select a metric to view details</Text>
				</Box>
			) : (
				<Box flexDirection="column" flexGrow={1}>
					{visibleLines.map((line, i) => {
						// Section headers
						if (line === "Resource" || line === "Scope" || line === "Metric") {
							return (
								<Text key={scrollOffset + i} bold color="#5DADE2">
									{line}
								</Text>
							)
						}
						// Empty separator lines
						if (line === "") {
							return <Text key={scrollOffset + i}> </Text>
						}
						// Tree entries: color the key and value differently
						const colonIdx = line.indexOf(": ")
						if (colonIdx !== -1) {
							const keyPart = line.slice(0, colonIdx + 1)
							const valuePart = line.slice(colonIdx + 1)
							return (
								<Text key={scrollOffset + i} wrap="truncate">
									<Text dimColor>{keyPart}</Text>
									<Text>{valuePart}</Text>
								</Text>
							)
						}
						return (
							<Text key={scrollOffset + i} dimColor wrap="truncate">
								{line}
							</Text>
						)
					})}
				</Box>
			)}
		</Box>
	)
}
