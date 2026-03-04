import { useState } from "react";
import { Box, Text, useInput } from "ink";

export interface ScrollableTextProps {
	content: string;
	isActive?: boolean;
	maxHeight?: number;
	title?: string;
	showBorder?: boolean;
}

/**
 * Scrollable text viewer for displaying large text content.
 * Supports j/k and Ctrl+J/K for scrolling.
 * Shows a scroll position indicator when content overflows.
 */
export function ScrollableText({
	content,
	isActive = false,
	maxHeight,
	title,
	showBorder = false,
}: ScrollableTextProps) {
	const [scrollOffset, setScrollOffset] = useState(0);
	const lines = content.split("\n");

	// Reserve space for border (2 lines top+bottom) and title
	const borderOverhead = showBorder ? 2 : 0;
	const viewportHeight = maxHeight
		? maxHeight - borderOverhead
		: Math.max(lines.length, 1);

	const maxScroll = Math.max(0, lines.length - viewportHeight);

	useInput(
		(input, key) => {
			if (input === "j" || key.downArrow) {
				setScrollOffset((prev) => Math.min(prev + 1, maxScroll));
			} else if (input === "k" || key.upArrow) {
				setScrollOffset((prev) => Math.max(prev - 1, 0));
			} else if (key.ctrl && input === "d") {
				setScrollOffset((prev) =>
					Math.min(prev + Math.floor(viewportHeight / 2), maxScroll),
				);
			} else if (key.ctrl && input === "u") {
				setScrollOffset((prev) =>
					Math.max(prev - Math.floor(viewportHeight / 2), 0),
				);
			} else if (input === "g" && !key.shift) {
				setScrollOffset(0);
			} else if (input === "G") {
				setScrollOffset(maxScroll);
			}
		},
		{ isActive },
	);

	const visibleLines = lines.slice(
		scrollOffset,
		scrollOffset + viewportHeight,
	);

	const hasOverflow = lines.length > viewportHeight;
	const scrollPercent =
		maxScroll > 0 ? Math.round((scrollOffset / maxScroll) * 100) : 0;

	const contentNode = (
		<Box flexDirection="column" flexGrow={1}>
			{visibleLines.map((line, i) => (
				<Text key={scrollOffset + i} wrap="truncate">
					{line}
				</Text>
			))}
		</Box>
	);

	if (showBorder) {
		return (
			<Box
				flexDirection="column"
				borderStyle="round"
				borderColor={isActive ? "#5DADE2" : undefined}
				borderDimColor={!isActive}
				paddingX={1}
				height={maxHeight}
			>
				{title && (
					<Box marginBottom={0}>
						<Text bold color="#F4D03F">
							{title}
						</Text>
						{hasOverflow && (
							<Text dimColor> [{scrollPercent}%]</Text>
						)}
					</Box>
				)}
				{contentNode}
			</Box>
		);
	}

	return (
		<Box flexDirection="column" height={maxHeight}>
			{title && (
				<Box>
					<Text bold color="#F4D03F">
						{title}
					</Text>
					{hasOverflow && (
						<Text dimColor> [{scrollPercent}%]</Text>
					)}
				</Box>
			)}
			{contentNode}
		</Box>
	);
}
