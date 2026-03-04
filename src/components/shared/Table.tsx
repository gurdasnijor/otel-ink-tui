import { useState, useMemo } from "react";
import { Box, Text, useInput } from "ink";
import type { ReactNode } from "react";

export interface Column<T> {
	key: string;
	header: string;
	width?: number | "flex";
	align?: "left" | "right";
	render: (item: T, index: number) => ReactNode;
	headerExtra?: string;
}

export interface TableProps<T> {
	columns: Column<T>[];
	data: T[];
	selectedIndex: number;
	onSelect: (index: number) => void;
	onActivate?: (item: T, index: number) => void;
	isActive?: boolean;
	maxHeight?: number;
}

/**
 * High-quality virtual table with keyboard navigation.
 *
 * Features:
 * - Virtual rendering: only visible rows are rendered
 * - Bold yellow header with sort indicators
 * - Selected row uses inverse colors for high contrast
 * - Fixed and flex column sizing
 * - j/k, arrows, g/G for navigation; Enter to activate
 * - Smooth scroll to keep selected row visible
 */
export function Table<T>({
	columns,
	data,
	selectedIndex,
	onSelect,
	onActivate,
	isActive = false,
	maxHeight,
}: TableProps<T>) {
	const [scrollOffset, setScrollOffset] = useState(0);

	// Header takes 2 rows (header + separator)
	const headerHeight = 2;
	const viewportRows = maxHeight
		? Math.max(1, maxHeight - headerHeight)
		: data.length;

	// Keep selected row in viewport
	const adjustedScroll = useMemo(() => {
		let s = scrollOffset;

		// If selected is above viewport, scroll up
		if (selectedIndex < s) {
			s = selectedIndex;
		}
		// If selected is below viewport, scroll down
		if (selectedIndex >= s + viewportRows) {
			s = selectedIndex - viewportRows + 1;
		}
		// Clamp
		const maxScroll = Math.max(0, data.length - viewportRows);
		s = Math.max(0, Math.min(s, maxScroll));

		return s;
	}, [selectedIndex, scrollOffset, viewportRows, data.length]);

	// Sync back to state if scroll was adjusted
	if (adjustedScroll !== scrollOffset) {
		setScrollOffset(adjustedScroll);
	}

	useInput(
		(input, key) => {
			if (data.length === 0) return;

			if (input === "j" || key.downArrow) {
				const next = Math.min(selectedIndex + 1, data.length - 1);
				onSelect(next);
			} else if (input === "k" || key.upArrow) {
				const prev = Math.max(selectedIndex - 1, 0);
				onSelect(prev);
			} else if (input === "g" && !key.shift) {
				onSelect(0);
			} else if (input === "G") {
				onSelect(data.length - 1);
			} else if (key.pageDown) {
				const next = Math.min(
					selectedIndex + viewportRows,
					data.length - 1,
				);
				onSelect(next);
			} else if (key.pageUp) {
				const prev = Math.max(selectedIndex - viewportRows, 0);
				onSelect(prev);
			} else if (key.return && onActivate) {
				const item = data[selectedIndex];
				if (item) {
					onActivate(item, selectedIndex);
				}
			}
		},
		{ isActive },
	);

	// Compute column widths
	const columnWidths = useMemo(() => {
		// Find total available width by summing all fixed widths
		// and distributing the rest among flex columns.
		// We'll use a simple heuristic: flex columns split evenly.
		const widths: number[] = [];
		let fixedTotal = 0;
		let flexCount = 0;

		for (const col of columns) {
			if (col.width === "flex" || col.width === undefined) {
				flexCount++;
				widths.push(0); // placeholder
			} else {
				widths.push(col.width);
				fixedTotal += col.width;
			}
		}

		// Give flex columns a reasonable default
		// The actual available width isn't known without measuring,
		// so we use a generous default that Ink's flex layout will handle.
		const flexWidth = Math.max(10, 20);
		for (let i = 0; i < widths.length; i++) {
			if (widths[i] === 0) {
				widths[i] = flexWidth;
			}
		}

		return widths;
	}, [columns]);

	// Visible data slice
	const visibleData = data.slice(
		adjustedScroll,
		adjustedScroll + viewportRows,
	);

	return (
		<Box flexDirection="column" flexGrow={1} overflow="hidden">
			{/* Header */}
			<Box height={1} flexShrink={0}>
				{columns.map((col, ci) => {
					const w = columnWidths[ci]!;
					const headerText = col.header + (col.headerExtra ? ` ${col.headerExtra}` : "");
					const isFlexCol = col.width === "flex" || col.width === undefined;

					return (
						<Box
							key={col.key}
							width={isFlexCol ? undefined : w}
							flexGrow={isFlexCol ? 1 : 0}
							flexShrink={isFlexCol ? 1 : 0}
							paddingRight={1}
							justifyContent={col.align === "right" ? "flex-end" : "flex-start"}
						>
							<Text bold color="#F4D03F" wrap="truncate">
								{headerText}
							</Text>
						</Box>
					);
				})}
			</Box>

			{/* Separator */}
			<Box height={1} flexShrink={0}>
				<Text dimColor>
					{"\u2500".repeat(200)}
				</Text>
			</Box>

			{/* Rows */}
			{visibleData.length === 0 ? (
				<Box paddingX={1} paddingY={1}>
					<Text dimColor>No data</Text>
				</Box>
			) : (
				visibleData.map((item, vi) => {
					const actualIndex = adjustedScroll + vi;
					const isSelected = actualIndex === selectedIndex;

					return (
						<Box key={actualIndex} height={1}>
							{columns.map((col, ci) => {
								const w = columnWidths[ci]!;
								const isFlexCol = col.width === "flex" || col.width === undefined;

								return (
									<Box
										key={col.key}
										width={isFlexCol ? undefined : w}
										flexGrow={isFlexCol ? 1 : 0}
										flexShrink={isFlexCol ? 1 : 0}
										paddingRight={1}
										justifyContent={col.align === "right" ? "flex-end" : "flex-start"}
									>
										{isSelected ? (
											<Text inverse wrap="truncate">
												{renderToString(col.render(item, actualIndex))}
											</Text>
										) : (
											<Text wrap="truncate">
												{col.render(item, actualIndex)}
											</Text>
										)}
									</Box>
								);
							})}
						</Box>
					);
				})
			)}

			{/* Scroll indicator */}
			{data.length > viewportRows && (
				<Box height={1} flexShrink={0} justifyContent="flex-end" paddingRight={1}>
					<Text dimColor>
						{adjustedScroll + 1}-{Math.min(adjustedScroll + viewportRows, data.length)}/{data.length}
					</Text>
				</Box>
			)}
		</Box>
	);
}

/**
 * Extract plain text from a ReactNode for use in inverse-colored rows.
 * This is a best-effort helper — for complex nodes the render result
 * passes through as-is.
 */
function renderToString(node: ReactNode): ReactNode {
	if (typeof node === "string" || typeof node === "number") {
		return String(node);
	}
	return node;
}
