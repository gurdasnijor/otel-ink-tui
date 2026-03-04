import { Box, Text, useInput, useStdout } from "ink";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { useOtelStore } from "../../store/index.js";
import { getRootSpan, hasErrorForTrace } from "../../store/trace-cache.js";
import type { SpanData } from "../../types/index.js";
import {
	formatDuration,
	formatTimestamp,
	getServiceColor,
} from "../../utils/index.js";
import { CommandBar } from "../shared/CommandBar.js";
import { FilterInput } from "../shared/FilterInput.js";
import { PanelLayout } from "../shared/PanelLayout.js";
import { type Column, Table } from "../shared/Table.js";
import { TraceDetail } from "./TraceDetail.js";

// ─── Types ─────────────────────────────────────────────────────────────────

/**
 * A row in the traces table. Represents a unique (traceId, serviceName) pair.
 * The "root" span for that service within that trace is shown.
 */
interface TraceRow {
	traceId: string;
	serviceName: string;
	rootSpan: SpanData;
	hasError: boolean;
	spanCount: number;
}

// ─── Focus state ───────────────────────────────────────────────────────────

type FocusPanel = "table" | "detail" | "filter";

// ─── Sort label helper ─────────────────────────────────────────────────────

function getSortLabel(sort: string): string | undefined {
	switch (sort) {
		case "latency-desc":
			return "\u25BC latency";
		case "latency-asc":
			return "\u25B2 latency";
		default:
			return undefined;
	}
}

function getSortHeaderExtra(sort: string): string {
	switch (sort) {
		case "latency-desc":
			return "\u25BC";
		case "latency-asc":
			return "\u25B2";
		default:
			return "";
	}
}

// ─── Component ─────────────────────────────────────────────────────────────

/**
 * Main traces view with a resizable table + detail split layout.
 *
 * Features:
 *   - Horizontal split: ~65% table, ~35% detail (resizable with Ctrl+H/L)
 *   - d key -> focus detail panel, t key -> focus table
 *   - / activates filter input
 *   - Ctrl+S -> cycle sort
 *   - Ctrl+F -> toggle full datetime display
 *   - Ctrl+X -> clear all data (flush store)
 *   - Enter on selected row -> open timeline for that trace
 */
export function TracesPage() {
	const { stdout } = useStdout();
	const columns = stdout.columns || 80;
	const rows = stdout.rows || 24;

	// Store state
	const filteredSpans = useOtelStore((s) => s.filteredSpans);
	const traceCache = useOtelStore((s) => s.traceCache);
	const spanFilter = useOtelStore((s) => s.spanFilter);
	const spanSort = useOtelStore((s) => s.spanSort);
	const fullDatetime = useOtelStore((s) => s.fullDatetime);
	const selectedSpanIndex = useOtelStore((s) => s.selectedSpanIndex);

	// Store actions
	const setSpanFilter = useOtelStore((s) => s.setSpanFilter);
	const cycleSpanSort = useOtelStore((s) => s.cycleSpanSort);
	const toggleFullDatetime = useOtelStore((s) => s.toggleFullDatetime);
	const flush = useOtelStore((s) => s.flush);
	const openTimeline = useOtelStore((s) => s.openTimeline);
	const setSelectedSpanIndex = useOtelStore((s) => s.setSelectedSpanIndex);

	// Local UI state
	const [focusPanel, setFocusPanel] = useState<FocusPanel>("table");

	// Build trace rows: deduplicate by (traceId, serviceName), using the root span
	const traceRows = useMemo((): TraceRow[] => {
		const seen = new Set<string>();
		const rows: TraceRow[] = [];

		for (const span of filteredSpans) {
			const key = `${span.traceId}\0${span.serviceName}`;
			if (seen.has(key)) continue;
			seen.add(key);

			const rootSpan =
				getRootSpan(traceCache, span.traceId, span.serviceName) ?? span;
			const errorFlag = hasErrorForTrace(
				traceCache,
				span.traceId,
				span.serviceName,
			);

			// Count spans for this service in this trace
			const serviceSpans =
				traceCache.byTraceAndService.get(span.traceId)?.get(span.serviceName) ??
				[];

			rows.push({
				traceId: span.traceId,
				serviceName: span.serviceName,
				rootSpan,
				hasError: errorFlag,
				spanCount: serviceSpans.length,
			});
		}

		return rows;
	}, [filteredSpans, traceCache]);

	// Get service spans for the selected row (for the detail panel)
	const selectedRow = traceRows[selectedSpanIndex];
	const selectedServiceSpans = useMemo((): SpanData[] => {
		if (!selectedRow) return [];
		return (
			traceCache.byTraceAndService
				.get(selectedRow.traceId)
				?.get(selectedRow.serviceName) ?? []
		);
	}, [traceCache, selectedRow]);

	// Table columns
	const tableColumns = useMemo((): Column<TraceRow>[] => {
		const sortExtra = getSortHeaderExtra(spanSort);

		return [
			{
				key: "error",
				header: "",
				width: 3,
				render: (row: TraceRow): ReactNode =>
					row.hasError ? <Text color="#E74C3C">[!]</Text> : <Text> </Text>,
			},
			{
				key: "service",
				header: "Service",
				width: "flex" as const,
				render: (row: TraceRow): ReactNode => {
					const color = getServiceColor(row.serviceName);
					return <Text color={color}>{row.serviceName}</Text>;
				},
			},
			{
				key: "name",
				header: "Name",
				width: "flex" as const,
				render: (row: TraceRow): ReactNode => <Text>{row.rootSpan.name}</Text>,
			},
			{
				key: "latency",
				header: "Latency",
				width: 10,
				align: "right" as const,
				headerExtra: sortExtra,
				render: (row: TraceRow): ReactNode => {
					const dur = formatDuration(row.rootSpan.durationMs);
					const color =
						row.rootSpan.durationMs >= 1000
							? "#E74C3C"
							: row.rootSpan.durationMs >= 100
								? "#F39C12"
								: undefined;
					return <Text color={color}>{dur}</Text>;
				},
			},
			{
				key: "spans",
				header: "#",
				width: 4,
				align: "right" as const,
				render: (row: TraceRow): ReactNode => (
					<Text dimColor>{String(row.spanCount)}</Text>
				),
			},
			{
				key: "time",
				header: "Time",
				width: fullDatetime ? 28 : 13,
				render: (row: TraceRow): ReactNode => (
					<Text dimColor>
						{formatTimestamp(row.rootSpan.startTimeUnixNano, fullDatetime)}
					</Text>
				),
			},
		];
	}, [spanSort, fullDatetime]);

	// Handle row activation (Enter)
	const handleActivate = useCallback(
		(row: TraceRow, _index: number) => {
			openTimeline(row.traceId);
		},
		[openTimeline],
	);

	// Handle selection change
	const handleSelect = useCallback(
		(index: number) => {
			setSelectedSpanIndex(index);
		},
		[setSelectedSpanIndex],
	);

	// Filter activation/deactivation
	const handleFilterActivate = useCallback(() => {
		setFocusPanel("filter");
	}, []);

	const handleFilterDeactivate = useCallback(() => {
		setFocusPanel("table");
	}, []);

	// Global keyboard handler
	useInput(
		(input, key) => {
			// Don't handle keys when filter is active
			if (focusPanel === "filter") {
				// Only handle Ctrl+F and Ctrl+X in filter mode
				if (key.ctrl && input === "f") {
					toggleFullDatetime();
					return;
				}
				if (key.ctrl && input === "x") {
					flush();
					handleFilterDeactivate();
					return;
				}
				return;
			}

			// Panel focus switching
			if (input === "t" && !key.ctrl && !key.meta) {
				setFocusPanel("table");
				return;
			}
			if (input === "d" && !key.ctrl && !key.meta) {
				setFocusPanel("detail");
				return;
			}

			// Ctrl shortcuts
			if (key.ctrl) {
				if (input === "f") {
					toggleFullDatetime();
					return;
				}
				if (input === "x") {
					flush();
					return;
				}
			}
		},
		{ isActive: focusPanel !== "filter" },
	);

	// Reserve height for filter bar + command bar
	const contentHeight = Math.max(1, rows - 3);

	// Command bar entries
	const commands = [
		{ key: "/", label: "filter" },
		{ key: "^S", label: "sort" },
		{ key: "^F", label: "datetime" },
		{ key: "^X", label: "clear" },
		{ key: "d", label: "detail" },
		{ key: "t", label: "table" },
		{ key: "Enter", label: "timeline" },
		{ key: "j/k", label: "navigate" },
	];

	// Build table content
	const tableContent = (
		<Box flexDirection="column" flexGrow={1} overflow="hidden">
			<Box height={1} flexShrink={0} paddingX={1}>
				<Text
					bold={focusPanel === "table" || focusPanel === "filter"}
					color={
						focusPanel === "table" || focusPanel === "filter"
							? "#5DADE2"
							: "white"
					}
				>
					Traces (t)
				</Text>
				{traceRows.length > 0 && (
					<Text dimColor> \u2014 {traceRows.length} rows</Text>
				)}
			</Box>
			<Table
				columns={tableColumns}
				data={traceRows}
				selectedIndex={selectedSpanIndex}
				onSelect={handleSelect}
				onActivate={handleActivate}
				isActive={focusPanel === "table"}
				maxHeight={contentHeight - 1}
			/>
		</Box>
	);

	// Build detail content
	const detailContent = (
		<Box flexDirection="column" flexGrow={1} overflow="hidden">
			<Box height={1} flexShrink={0} paddingX={1}>
				<Text
					bold={focusPanel === "detail"}
					color={focusPanel === "detail" ? "#5DADE2" : "white"}
				>
					Detail (d)
				</Text>
			</Box>
			<Box flexDirection="column" flexGrow={1} overflow="hidden" paddingX={1}>
				<TraceDetail
					span={selectedRow?.rootSpan}
					serviceSpans={selectedServiceSpans}
					isActive={focusPanel === "detail"}
				/>
			</Box>
		</Box>
	);

	return (
		<Box flexDirection="column" width={columns} height={rows}>
			{/* Filter bar */}
			<FilterInput
				value={spanFilter}
				onChange={setSpanFilter}
				sortLabel={getSortLabel(spanSort)}
				onCycleSort={cycleSpanSort}
				isActive={focusPanel === "filter"}
				onActivate={handleFilterActivate}
				onDeactivate={handleFilterDeactivate}
			/>

			{/* Main content: table + detail split */}
			<Box flexGrow={1} overflow="hidden">
				<PanelLayout
					direction="horizontal"
					defaultRatio={0.65}
					minFirst={20}
					minSecond={15}
					isActive={focusPanel === "table" || focusPanel === "detail"}
				>
					{tableContent}
					{detailContent}
				</PanelLayout>
			</Box>

			{/* Command bar */}
			<CommandBar commands={commands} />
		</Box>
	);
}
