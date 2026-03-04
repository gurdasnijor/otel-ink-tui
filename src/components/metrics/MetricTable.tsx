import { useState, useMemo, useCallback, useEffect } from "react"
import { Box, Text, useInput } from "ink"

import type { MetricData } from "../../types/index.js"
import { getServiceColor } from "../../utils/colors.js"

export interface MetricTableProps {
	metrics: MetricData[]
	selectedIndex: number
	onSelect: (index: number) => void
	isActive: boolean
	height: number
	filterText: string
	onFilterChange: (filter: string) => void
}

/** Short type labels for the Type column. */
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
			return type.slice(0, 5)
	}
}

/**
 * Metrics table panel.
 *
 * Columns:
 *   Service Name (12 chars) | Metric Name (flex) | Type (6 chars) | Points (6 chars, right-aligned)
 *
 * Keyboard:
 *   j/k or arrows: Navigate rows
 *   /: Enter filter mode (type to filter by service+name)
 *   Escape: Exit filter mode
 *   Ctrl+X: Clear filter and selection
 */
export function MetricTable({
	metrics,
	selectedIndex,
	onSelect,
	isActive,
	height,
	filterText,
	onFilterChange,
}: MetricTableProps) {
	const [filterMode, setFilterMode] = useState(false)
	const [scrollOffset, setScrollOffset] = useState(0)

	// Reserve rows for border (2) + header (1) + separator (1)
	const viewportRows = Math.max(height - 4, 1)

	// Keep selection in view
	useEffect(() => {
		if (selectedIndex < scrollOffset) {
			setScrollOffset(selectedIndex)
		} else if (selectedIndex >= scrollOffset + viewportRows) {
			setScrollOffset(selectedIndex - viewportRows + 1)
		}
	}, [selectedIndex, scrollOffset, viewportRows])

	// Clamp selection when metrics list changes
	useEffect(() => {
		if (metrics.length > 0 && selectedIndex >= metrics.length) {
			onSelect(metrics.length - 1)
		}
	}, [metrics.length, selectedIndex, onSelect])

	const handleInput = useCallback(
		(
			input: string,
			key: {
				upArrow: boolean
				downArrow: boolean
				escape: boolean
				return: boolean
				ctrl: boolean
				backspace: boolean
				delete: boolean
			},
		) => {
			// Filter mode input handling
			if (filterMode) {
				if (key.escape || key.return) {
					setFilterMode(false)
					return
				}
				if (key.backspace || key.delete) {
					onFilterChange(filterText.slice(0, -1))
					return
				}
				// Only accept printable characters
				if (input && input.length === 1 && !key.ctrl) {
					onFilterChange(filterText + input)
					return
				}
				return
			}

			// Normal mode
			if (input === "/") {
				setFilterMode(true)
				return
			}

			if (key.ctrl && input === "x") {
				onFilterChange("")
				onSelect(0)
				setScrollOffset(0)
				return
			}

			if (input === "j" || key.downArrow) {
				const next = Math.min(selectedIndex + 1, metrics.length - 1)
				onSelect(next)
			} else if (input === "k" || key.upArrow) {
				const prev = Math.max(selectedIndex - 1, 0)
				onSelect(prev)
			} else if (input === "g" && !key.ctrl) {
				onSelect(0)
				setScrollOffset(0)
			} else if (input === "G") {
				if (metrics.length > 0) {
					onSelect(metrics.length - 1)
				}
			}
		},
		[
			filterMode,
			filterText,
			metrics.length,
			onFilterChange,
			onSelect,
			selectedIndex,
		],
	)

	useInput(handleInput, { isActive })

	// Visible rows
	const visibleMetrics = useMemo(() => {
		return metrics.slice(scrollOffset, scrollOffset + viewportRows)
	}, [metrics, scrollOffset, viewportRows])

	return (
		<Box
			flexDirection="column"
			borderStyle="round"
			borderColor={isActive ? "#5DADE2" : undefined}
			borderDimColor={!isActive}
			flexGrow={1}
			overflow="hidden"
		>
			{/* Title / Filter */}
			<Box paddingX={1} height={1} flexShrink={0}>
				{filterMode ? (
					<>
						<Text color="#F4D03F">/</Text>
						<Text>{filterText}</Text>
						<Text color="#F4D03F">_</Text>
					</>
				) : (
					<>
						<Text bold color="#F4D03F">
							Metrics
						</Text>
						{filterText && <Text dimColor> [{filterText}]</Text>}
						<Text dimColor> ({metrics.length})</Text>
					</>
				)}
			</Box>

			{/* Header row */}
			<Box paddingX={1} height={1} flexShrink={0}>
				<Box width={12}>
					<Text bold dimColor>
						Service
					</Text>
				</Box>
				<Box flexGrow={1}>
					<Text bold dimColor>
						Name
					</Text>
				</Box>
				<Box width={6}>
					<Text bold dimColor>
						Type
					</Text>
				</Box>
				<Box width={6} justifyContent="flex-end">
					<Text bold dimColor>
						Pts
					</Text>
				</Box>
			</Box>

			{/* Separator */}
			<Box paddingX={1} height={1} flexShrink={0}>
				<Text dimColor>{"\u2500".repeat(200)}</Text>
			</Box>

			{/* Rows */}
			<Box flexDirection="column" flexGrow={1} overflow="hidden">
				{visibleMetrics.length === 0 ? (
					<Box paddingX={1}>
						<Text dimColor>
							{metrics.length === 0 ? "Waiting for metrics..." : "No matches"}
						</Text>
					</Box>
				) : (
					visibleMetrics.map((metric, i) => {
						const absoluteIndex = scrollOffset + i
						const isSelected = absoluteIndex === selectedIndex
						const svcColor = getServiceColor(metric.serviceName)

						return (
							<Box
								key={`${metric.serviceName}:${metric.name}:${absoluteIndex}`}
								paddingX={1}
								height={1}
							>
								{/* Selection indicator */}
								<Text
									color={isSelected ? "#5DADE2" : undefined}
									bold={isSelected}
								>
									{isSelected ? "\u25B8 " : "  "}
								</Text>

								{/* Service Name */}
								<Box width={10}>
									<Text color={svcColor} bold={isSelected} wrap="truncate">
										{metric.serviceName.slice(0, 10)}
									</Text>
								</Box>

								{/* Metric Name */}
								<Box flexGrow={1}>
									<Text
										bold={isSelected}
										color={isSelected ? "#FFFFFF" : undefined}
										wrap="truncate"
									>
										{metric.name}
									</Text>
								</Box>

								{/* Type */}
								<Box width={6}>
									<Text dimColor={!isSelected}>{typeLabel(metric.type)}</Text>
								</Box>

								{/* Points count */}
								<Box width={6} justifyContent="flex-end">
									<Text dimColor={!isSelected}>{metric.dataPoints.length}</Text>
								</Box>
							</Box>
						)
					})
				)}
			</Box>

			{/* Scroll indicator */}
			{metrics.length > viewportRows && (
				<Box paddingX={1} height={1} flexShrink={0}>
					<Text dimColor>
						{scrollOffset + 1}-
						{Math.min(scrollOffset + viewportRows, metrics.length)}/
						{metrics.length}
					</Text>
				</Box>
			)}
		</Box>
	)
}
