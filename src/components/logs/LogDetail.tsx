import { useState, useCallback, useMemo } from "react"
import { Box, Text, useInput } from "ink"
import type { LogData, Attribute } from "../../types/index.js"
import { formatTimestamp } from "../../utils/datetime.js"
import { useOtelStore } from "../../store/index.js"

export interface LogDetailProps {
	log: LogData | null
	isActive: boolean
}

// ── Tree node types ──────────────────────────────────────────────────

interface TreeNode {
	label: string
	value?: string
	valueColor?: string
	valueBold?: boolean
	valueDim?: boolean
	/** A clickable action when Enter is pressed on this node */
	action?: () => void
	/** Suffix shown after the value */
	suffix?: string
	suffixColor?: string
	children?: TreeNode[]
}

// ── Helpers ──────────────────────────────────────────────────────────

function attributeValueToString(value: unknown): string {
	if (value === null || value === undefined) return "null"
	if (typeof value === "string") return value
	if (typeof value === "number" || typeof value === "boolean")
		return String(value)
	if (typeof value === "bigint") return value.toString()
	if (Array.isArray(value)) {
		return `[${value.map(v => attributeValueToString(v)).join(", ")}]`
	}
	// Attribute[] (nested key-value)
	if (
		typeof value === "object" &&
		"key" in (value as Record<string, unknown>)
	) {
		const attr = value as Attribute
		return `${attr.key}: ${attributeValueToString(attr.value)}`
	}
	return JSON.stringify(value)
}

function sortedAttributes(attrs: Attribute[]): Attribute[] {
	return [...attrs].sort((a, b) => a.key.localeCompare(b.key))
}

function attributesToNodes(attrs: Attribute[]): TreeNode[] {
	return sortedAttributes(attrs).map(attr => ({
		label: attr.key,
		value: attributeValueToString(attr.value),
	}))
}

// ── Flattened tree row for rendering ────────────────────────────────

interface FlatRow {
	depth: number
	isLast: boolean
	ancestors: boolean[] // whether each ancestor is the last child
	node: TreeNode
	isHeader: boolean
}

function flattenTree(
	nodes: TreeNode[],
	depth: number,
	ancestors: boolean[],
): FlatRow[] {
	const rows: FlatRow[] = []
	for (let i = 0; i < nodes.length; i++) {
		const node = nodes[i]!
		const isLast = i === nodes.length - 1
		const isHeader = depth === 0

		rows.push({ depth, isLast, ancestors, node, isHeader })

		if (node.children && node.children.length > 0) {
			rows.push(
				...flattenTree(node.children, depth + 1, [...ancestors, isLast]),
			)
		}
	}
	return rows
}

// ── Component ────────────────────────────────────────────────────────

/**
 * Detail tree panel showing the full structure of a selected log record.
 *
 * Sections: Resource, Scopes, LogRecord (with attributes).
 * The trace ID shows a link indicator when the trace exists in cache.
 * Pressing Enter on the trace ID row navigates to the timeline.
 */
export function LogDetail({ log, isActive }: LogDetailProps) {
	const [selectedIndex, setSelectedIndex] = useState(0)
	const [scrollOffset, setScrollOffset] = useState(0)

	const traceCache = useOtelStore(s => s.traceCache)
	const openTimeline = useOtelStore(s => s.openTimeline)

	// Build the tree structure from the selected log
	const tree = useMemo((): TreeNode[] => {
		if (!log) return []

		const traceInCache = !!log.traceId && traceCache.byTraceId.has(log.traceId)

		// Resource section
		const resourceNode: TreeNode = {
			label: "Resource",
			children: attributesToNodes(log.resource.attributes),
		}
		if (log.resource.droppedAttributesCount > 0) {
			resourceNode.children!.push({
				label: "dropped attributes",
				value: String(log.resource.droppedAttributesCount),
				valueColor: "#F39C12",
			})
		}

		// Scopes section
		const scopeChildren: TreeNode[] = [
			{ label: "name", value: log.scope.name || "(empty)" },
			{ label: "version", value: log.scope.version || "(empty)" },
		]
		if (log.scope.attributes.length > 0) {
			scopeChildren.push(...attributesToNodes(log.scope.attributes))
		}
		const scopeNode: TreeNode = {
			label: "Scopes",
			children: scopeChildren,
		}

		// LogRecord section
		const logChildren: TreeNode[] = []

		// Trace ID with link
		if (log.traceId) {
			logChildren.push({
				label: "trace id",
				value: log.traceId,
				valueColor: traceInCache ? "#5DADE2" : undefined,
				suffix: traceInCache ? " (\u{1F517})" : undefined,
				suffixColor: traceInCache ? "#5DADE2" : undefined,
				action: traceInCache
					? () => openTimeline(log.traceId as string)
					: undefined,
			})
		} else {
			logChildren.push({
				label: "trace id",
				value: "(none)",
				valueDim: true,
			})
		}

		// Span ID
		logChildren.push({
			label: "span id",
			value: log.spanId || "(none)",
			valueDim: !log.spanId,
		})

		// Timestamp
		logChildren.push({
			label: "timestamp",
			value: formatTimestamp(log.timeUnixNano, true),
		})

		// Observed timestamp
		logChildren.push({
			label: "observed timestamp",
			value: formatTimestamp(log.observedTimeUnixNano, true),
		})

		// Body (truncated)
		const bodyPreview =
			log.body.length > 60 ? `${log.body.slice(0, 57)}...` : log.body
		logChildren.push({
			label: "body",
			value: bodyPreview || "(empty)",
			valueDim: !log.body,
		})

		// Severity
		const severityColor = getSeverityColor(log.severityText)
		logChildren.push({
			label: "severity",
			value: `${log.severityText} (${log.severityNumber})`,
			valueColor: severityColor,
			valueBold: log.severityText === "FATAL",
		})

		// Flags
		logChildren.push({
			label: "flags",
			value: "0",
		})

		// Dropped attributes
		logChildren.push({
			label: "dropped attributes",
			value: String(log.droppedAttributesCount),
			valueColor: log.droppedAttributesCount > 0 ? "#F39C12" : undefined,
		})

		// Attributes subsection
		if (log.attributes.length > 0) {
			logChildren.push({
				label: "Attributes",
				children: attributesToNodes(log.attributes),
			})
		}

		const logRecordNode: TreeNode = {
			label: "LogRecord",
			children: logChildren,
		}

		return [resourceNode, scopeNode, logRecordNode]
	}, [log, traceCache, openTimeline])

	// Flatten the tree for rendering
	const flatRows = useMemo(() => flattenTree(tree, 0, []), [tree])
	const totalRows = flatRows.length

	// Clamp selection
	const clampedIndex = Math.min(
		Math.max(0, selectedIndex),
		Math.max(0, totalRows - 1),
	)
	if (clampedIndex !== selectedIndex && totalRows > 0) {
		setSelectedIndex(clampedIndex)
	}

	// Reset selection when log changes
	const prevLogRef = useState({ traceId: "", timeUnixNano: 0n })[0]
	if (
		log &&
		(prevLogRef.traceId !== log.traceId ||
			prevLogRef.timeUnixNano !== log.timeUnixNano)
	) {
		prevLogRef.traceId = log.traceId
		prevLogRef.timeUnixNano = log.timeUnixNano
		if (selectedIndex !== 0) setSelectedIndex(0)
		if (scrollOffset !== 0) setScrollOffset(0)
	}

	const handleSelect = useCallback(() => {
		if (clampedIndex >= 0 && clampedIndex < flatRows.length) {
			const row = flatRows[clampedIndex]
			if (row?.node.action) {
				row.node.action()
			}
		}
	}, [clampedIndex, flatRows])

	useInput(
		(input, key) => {
			if (!isActive || totalRows === 0) return

			if (input === "j" || key.downArrow) {
				setSelectedIndex(prev => Math.min(prev + 1, totalRows - 1))
			} else if (input === "k" || key.upArrow) {
				setSelectedIndex(prev => Math.max(prev - 1, 0))
			} else if (input === "g") {
				setSelectedIndex(0)
				setScrollOffset(0)
			} else if (input === "G") {
				setSelectedIndex(totalRows - 1)
			} else if (key.return) {
				handleSelect()
			}
		},
		{ isActive },
	)

	const borderColor = isActive ? "#5DADE2" : undefined

	if (!log) {
		return (
			<Box
				flexDirection="column"
				borderStyle="single"
				borderColor={borderColor}
				paddingX={1}
				overflow="hidden"
			>
				<Box height={1} flexShrink={0}>
					<Text
						bold
						color={isActive ? "#5DADE2" : undefined}
						dimColor={!isActive}
					>
						Detail (d)
					</Text>
				</Box>
				<Text dimColor>No log selected</Text>
			</Box>
		)
	}

	// Compute visible window
	const visibleRows = flatRows.slice(scrollOffset)

	// Auto-scroll to keep selection visible (estimate visible height)
	if (clampedIndex < scrollOffset) {
		setScrollOffset(clampedIndex)
	}

	return (
		<Box
			flexDirection="column"
			borderStyle="single"
			borderColor={borderColor}
			paddingX={1}
			overflow="hidden"
		>
			<Box height={1} flexShrink={0}>
				<Text
					bold
					color={isActive ? "#5DADE2" : undefined}
					dimColor={!isActive}
				>
					Detail (d)
				</Text>
			</Box>
			{visibleRows.map((row, visIdx) => {
				const globalIdx = scrollOffset + visIdx
				const isSelected = isActive && globalIdx === clampedIndex

				return (
					<Box key={`detail-${globalIdx}`}>
						<Text inverse={isSelected}>{renderTreeRow(row)}</Text>
					</Box>
				)
			})}
		</Box>
	)
}

// ── Row rendering helpers ────────────────────────────────────────────

function renderTreePrefix(row: FlatRow): string {
	if (row.depth === 0) return ""

	let prefix = ""
	// Draw continuation lines for ancestors
	for (let d = 1; d < row.depth; d++) {
		const ancestorIsLast = row.ancestors[d]
		prefix += ancestorIsLast ? "    " : "\u2502   "
	}

	// This node's connector
	prefix += row.isLast ? "\u2514\u2500\u2500 " : "\u251C\u2500\u2500 "
	return prefix
}

function renderTreeRow(row: FlatRow): string {
	const prefix = renderTreePrefix(row)

	if (row.isHeader) {
		// Section headers (Resource, Scopes, LogRecord)
		return `${row.node.label}`
	}

	if (row.node.children && row.node.children.length > 0) {
		// Subsection with children (like Attributes)
		return `${prefix}${row.node.label}`
	}

	const value = row.node.value ?? ""
	const suffix = row.node.suffix ?? ""
	return `${prefix}${row.node.label}: ${value}${suffix}`
}

// ── Severity color helper ────────────────────────────────────────────

function getSeverityColor(severity: string): string {
	switch (severity) {
		case "FATAL":
			return "#FF0000"
		case "ERROR":
			return "#E74C3C"
		case "WARN":
			return "#F39C12"
		case "INFO":
			return "#3498DB"
		case "DEBUG":
			return "#7F8C8D"
		case "TRACE":
			return "#566573"
		default:
			return "#ABB2B9"
	}
}
