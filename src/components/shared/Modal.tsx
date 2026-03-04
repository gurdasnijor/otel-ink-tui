import { useState, useMemo } from "react";
import { Box, Text, useInput, useStdout } from "ink";

export interface ModalProps {
	content: string;
	title?: string;
	onClose: () => void;
}

/**
 * Full-screen overlay modal for displaying large text content.
 * Centered box taking ~80% width, ~70% height.
 * Scrollable with j/k or Ctrl+J/K.
 * Escape or q to close.
 * Attempts to syntax-highlight JSON content.
 */
export function Modal({ content, title, onClose }: ModalProps) {
	const { stdout } = useStdout();
	const columns = stdout.columns || 80;
	const rows = stdout.rows || 24;

	const [scrollOffset, setScrollOffset] = useState(0);

	const modalWidth = Math.max(40, Math.floor(columns * 0.8));
	const modalHeight = Math.max(10, Math.floor(rows * 0.7));
	const contentWidth = modalWidth - 4; // border + padding
	const contentHeight = modalHeight - 2; // border

	// Try to parse as JSON for formatting
	const formattedLines = useMemo(() => {
		let text = content;
		try {
			const parsed = JSON.parse(content);
			text = JSON.stringify(parsed, null, 2);
		} catch {
			// Not JSON, use as-is
		}

		// Word-wrap lines to fit modal width
		const rawLines = text.split("\n");
		const wrapped: string[] = [];
		for (const line of rawLines) {
			if (line.length <= contentWidth) {
				wrapped.push(line);
			} else {
				let remaining = line;
				while (remaining.length > contentWidth) {
					wrapped.push(remaining.slice(0, contentWidth));
					remaining = remaining.slice(contentWidth);
				}
				wrapped.push(remaining);
			}
		}
		return wrapped;
	}, [content, contentWidth]);

	const maxScroll = Math.max(0, formattedLines.length - contentHeight);

	useInput((input, key) => {
		if (key.escape || input === "q") {
			onClose();
			return;
		}

		if (input === "j" || key.downArrow) {
			setScrollOffset((prev) => Math.min(prev + 1, maxScroll));
		} else if (input === "k" || key.upArrow) {
			setScrollOffset((prev) => Math.max(prev - 1, 0));
		} else if (key.ctrl && input === "d") {
			setScrollOffset((prev) =>
				Math.min(prev + Math.floor(contentHeight / 2), maxScroll),
			);
		} else if (key.ctrl && input === "u") {
			setScrollOffset((prev) =>
				Math.max(prev - Math.floor(contentHeight / 2), 0),
			);
		} else if (input === "g" && !key.shift) {
			setScrollOffset(0);
		} else if (input === "G") {
			setScrollOffset(maxScroll);
		}
	});

	const visibleLines = formattedLines.slice(
		scrollOffset,
		scrollOffset + contentHeight,
	);

	const scrollPercent =
		maxScroll > 0 ? Math.round((scrollOffset / maxScroll) * 100) : 100;

	// Determine if content is JSON for syntax highlighting
	let isJson = false;
	try {
		JSON.parse(content);
		isJson = true;
	} catch {
		// not JSON
	}

	return (
		<Box
			position="absolute"
			width={columns}
			height={rows}
			justifyContent="center"
			alignItems="center"
		>
			<Box
				flexDirection="column"
				width={modalWidth}
				height={modalHeight}
				borderStyle="round"
				borderColor="#5DADE2"
				paddingX={1}
			>
				{/* Header */}
				<Box justifyContent="space-between" height={1} flexShrink={0}>
					<Text bold color="#F4D03F">
						{title ?? "Detail"}
					</Text>
					<Box>
						{formattedLines.length > contentHeight && (
							<Text dimColor>[{scrollPercent}%] </Text>
						)}
						<Text dimColor>ESC to close</Text>
					</Box>
				</Box>

				{/* Separator */}
				<Box height={1} flexShrink={0}>
					<Text dimColor>
						{"\u2500".repeat(modalWidth - 4)}
					</Text>
				</Box>

				{/* Content */}
				<Box flexDirection="column" flexGrow={1} overflow="hidden">
					{visibleLines.map((line, i) => (
						<Box key={scrollOffset + i} height={1}>
							{isJson ? (
								<JsonLine line={line} />
							) : (
								<Text wrap="truncate">{line}</Text>
							)}
						</Box>
					))}
				</Box>
			</Box>
		</Box>
	);
}

/**
 * Simple JSON syntax highlighting for a single line.
 * Highlights keys, strings, numbers, booleans, and null.
 */
function JsonLine({ line }: { line: string }) {
	// Match JSON tokens for coloring
	const parts: Array<{ text: string; color?: string }> = [];
	let remaining = line;

	while (remaining.length > 0) {
		// Leading whitespace
		const wsMatch = remaining.match(/^(\s+)/);
		if (wsMatch) {
			parts.push({ text: wsMatch[1] });
			remaining = remaining.slice(wsMatch[1].length);
			continue;
		}

		// JSON key (quoted string followed by colon)
		const keyMatch = remaining.match(/^("(?:[^"\\]|\\.)*")(\s*:)/);
		if (keyMatch) {
			parts.push({ text: keyMatch[1]!, color: "#5DADE2" });
			parts.push({ text: keyMatch[2]! });
			remaining = remaining.slice(keyMatch[0].length);
			continue;
		}

		// String value
		const strMatch = remaining.match(/^("(?:[^"\\]|\\.)*")/);
		if (strMatch) {
			parts.push({ text: strMatch[1]!, color: "#58D68D" });
			remaining = remaining.slice(strMatch[1]!.length);
			continue;
		}

		// Number
		const numMatch = remaining.match(/^(-?\d+\.?\d*(?:[eE][+-]?\d+)?)/);
		if (numMatch) {
			parts.push({ text: numMatch[1]!, color: "#48C9B0" });
			remaining = remaining.slice(numMatch[1]!.length);
			continue;
		}

		// Boolean or null
		const boolMatch = remaining.match(/^(true|false|null)/);
		if (boolMatch) {
			parts.push({ text: boolMatch[1]!, color: "#F4D03F" });
			remaining = remaining.slice(boolMatch[1]!.length);
			continue;
		}

		// Any other character (brackets, commas, etc.)
		parts.push({ text: remaining[0]! });
		remaining = remaining.slice(1);
	}

	return (
		<Text wrap="truncate">
			{parts.map((part, i) => (
				<Text key={i} color={part.color}>
					{part.text}
				</Text>
			))}
		</Text>
	);
}
