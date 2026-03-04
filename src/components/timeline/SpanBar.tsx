import { Text } from "ink";

export interface SpanBarProps {
	/** Start position as a ratio of the total trace duration (0-1). */
	startRatio: number;
	/** End position as a ratio of the total trace duration (0-1). */
	endRatio: number;
	/** Color for the span bar. */
	color: string;
	/** Whether this span has an error status. */
	isError: boolean;
	/** Whether this row is currently selected. */
	isSelected: boolean;
	/** Available character width for the bar area. */
	barWidth: number;
}

/**
 * Renders a single span bar as a line of block characters at the correct
 * horizontal position within the available width.
 *
 * Uses full block characters for the bar, spaces for padding.
 * Error spans are rendered in red. Selected spans get inverse styling.
 */
export function SpanBar({
	startRatio,
	endRatio,
	color,
	isError,
	isSelected,
	barWidth,
}: SpanBarProps) {
	if (barWidth <= 0) {
		return <Text> </Text>;
	}

	const startCol = Math.floor(startRatio * barWidth);
	const endCol = Math.max(startCol + 1, Math.ceil(endRatio * barWidth));

	const clampedStart = Math.max(0, Math.min(startCol, barWidth - 1));
	const clampedEnd = Math.max(clampedStart + 1, Math.min(endCol, barWidth));

	const leadingSpaces = " ".repeat(clampedStart);
	const barChars = "\u2588".repeat(clampedEnd - clampedStart);
	const trailingSpaces = " ".repeat(Math.max(0, barWidth - clampedEnd));

	const barColor = isError ? "#E74C3C" : color;

	if (isSelected) {
		return (
			<Text wrap="truncate">
				<Text>{leadingSpaces}</Text>
				<Text color={barColor} bold>
					{barChars}
				</Text>
				<Text>{trailingSpaces}</Text>
			</Text>
		);
	}

	return (
		<Text wrap="truncate">
			<Text>{leadingSpaces}</Text>
			<Text color={barColor}>{barChars}</Text>
			<Text>{trailingSpaces}</Text>
		</Text>
	);
}
