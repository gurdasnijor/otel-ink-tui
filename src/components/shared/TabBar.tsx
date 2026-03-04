import { Box, Text } from "ink";
import { useOtelStore } from "../../store/index.js";
import { PAGE_IDS } from "../../utils/constants.js";

const TAB_LABELS: Record<string, string> = {
	traces: "Traces",
	metrics: "Metrics",
	logs: "Logs",
	topology: "Topology",
};

/**
 * Top navigation bar with tab labels and right-aligned data stats.
 * Active tab is highlighted with bold + accent color.
 * Inactive tabs are dimmed. Pipe separators between tabs.
 */
export function TabBar() {
	const activePage = useOtelStore((s) => s.activePage);
	const spanCount = useOtelStore((s) => s.spans.length);
	const logCount = useOtelStore((s) => s.logs.length);
	const metricCount = useOtelStore((s) => s.metrics.length);

	return (
		<Box
			flexDirection="column"
			flexShrink={0}
		>
			<Box
				paddingX={1}
				justifyContent="space-between"
				height={1}
			>
				{/* Tab labels */}
				<Box>
					{PAGE_IDS.map((id, i) => {
						const isActive = id === activePage;
						return (
							<Box key={id}>
								{i > 0 && (
									<Text dimColor> {"\u2502"} </Text>
								)}
								<Text
									bold={isActive}
									color={isActive ? "#5DADE2" : undefined}
									dimColor={!isActive}
								>
									{TAB_LABELS[id] ?? id}
								</Text>
							</Box>
						);
					})}
				</Box>

				{/* Right-aligned stats */}
				<Box>
					<Text color="#F4D03F">{"\u26A1"}</Text>
					<Text dimColor>
						{" "}
						{spanCount} spans {"\u00B7"} {logCount} logs{" "}
						{"\u00B7"} {metricCount} metrics
					</Text>
				</Box>
			</Box>
			{/* Thin border line below tabs */}
			<Box height={1}>
				<Text dimColor>
					{"\u2500".repeat(200)}
				</Text>
			</Box>
		</Box>
	);
}
