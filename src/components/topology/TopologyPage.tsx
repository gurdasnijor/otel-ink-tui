import { useMemo } from "react"
import { Box, Text, useStdout } from "ink"
import { useOtelStore } from "../../store/index.js"
import { CommandBar } from "../shared/CommandBar.js"
import { ScrollableText } from "../shared/ScrollableText.js"
import {
	buildDependencyGraph,
	renderDependencyGraph,
} from "./DependencyGraph.js"

const COMMANDS = [
	{ key: "Tab", label: "next page" },
	{ key: "j/k", label: "scroll" },
	{ key: "Ctrl+D/U", label: "page scroll" },
	{ key: "g/G", label: "top/bottom" },
]

/**
 * Service topology page showing the dependency graph between services.
 *
 * Builds a dependency graph from the trace cache by analyzing
 * parent-child span relationships across service boundaries.
 * The graph auto-refreshes as new trace data arrives.
 */
export function TopologyPage() {
	const { stdout } = useStdout()
	const termWidth = stdout.columns || 80
	const termRows = stdout.rows || 24

	const traceCache = useOtelStore(s => s.traceCache)
	const spanCount = useOtelStore(s => s.spans.length)

	// Rebuild graph when trace data changes (spanCount is a cheap proxy)
	const graph = useMemo(
		() => buildDependencyGraph(traceCache),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[traceCache, spanCount],
	)

	// Render the ASCII graph
	const graphContent = useMemo(() => {
		// Reserve space for: title bar (1), border (2), command bar (1), legend (2)
		const availableHeight = termRows - 8
		const availableWidth = termWidth - 4

		return renderDependencyGraph(
			graph.nodes,
			graph.edges,
			availableWidth,
			availableHeight,
		)
	}, [graph, termWidth, termRows])

	const hasData = graph.nodes.length > 0

	// Build the legend line
	const legend = hasData
		? `${graph.nodes.length} services, ${graph.edges.length} dependencies | [!] = has errors | (N) = call count`
		: "Waiting for trace data to build service topology..."

	return (
		<Box flexDirection="column" flexGrow={1}>
			{/* Graph content area */}
			<Box flexGrow={1} flexDirection="column" paddingX={1}>
				{hasData ? (
					<ScrollableText
						content={graphContent}
						isActive={true}
						title="Service Topology"
						showBorder={true}
					/>
				) : (
					<Box
						flexGrow={1}
						flexDirection="column"
						borderStyle="round"
						borderDimColor
						paddingX={1}
					>
						<Box marginBottom={0}>
							<Text bold color="#F4D03F">
								Service Topology
							</Text>
						</Box>
						<Box flexGrow={1} alignItems="center" justifyContent="center">
							<Text dimColor>
								No trace data yet. Send OTLP traces to see the service
								dependency graph.
							</Text>
						</Box>
					</Box>
				)}
			</Box>

			{/* Legend */}
			<Box paddingX={2} height={1} flexShrink={0}>
				<Text dimColor>{legend}</Text>
			</Box>

			{/* Command bar */}
			<CommandBar commands={COMMANDS} />
		</Box>
	)
}
