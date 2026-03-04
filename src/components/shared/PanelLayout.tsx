import { useState, type ReactNode } from "react";
import { Box, useInput } from "ink";

export interface PanelLayoutProps {
	direction: "horizontal" | "vertical";
	defaultRatio?: number;
	minFirst?: number;
	minSecond?: number;
	children: [ReactNode, ReactNode];
	isActive?: boolean;
}

const RESIZE_STEP = 0.05;

/**
 * Resizable split panel that distributes space between exactly two children.
 *
 * When active, supports keyboard-driven resize:
 *   - Horizontal: Ctrl+H shrinks first panel, Ctrl+L grows it
 *   - Vertical:   Ctrl+K shrinks first panel, Ctrl+J grows it
 *
 * Enforces minimum sizes for each panel.
 */
export function PanelLayout({
	direction,
	defaultRatio = 0.5,
	minFirst = 4,
	minSecond = 4,
	children,
	isActive = false,
}: PanelLayoutProps) {
	const [ratio, setRatio] = useState(defaultRatio);

	useInput(
		(input, key) => {
			if (!key.ctrl) return;

			let newRatio = ratio;

			if (direction === "horizontal") {
				if (input === "h") {
					newRatio = ratio - RESIZE_STEP;
				} else if (input === "l") {
					newRatio = ratio + RESIZE_STEP;
				}
			} else {
				if (input === "k") {
					newRatio = ratio - RESIZE_STEP;
				} else if (input === "j") {
					newRatio = ratio + RESIZE_STEP;
				}
			}

			// Clamp to valid range (roughly 10%..90%)
			newRatio = Math.max(0.1, Math.min(0.9, newRatio));
			if (newRatio !== ratio) {
				setRatio(newRatio);
			}
		},
		{ isActive },
	);

	const flexDirection = direction === "horizontal" ? "row" as const : "column" as const;

	// Use integer flexGrow values scaled to 100 for precision
	const firstFlex = Math.round(ratio * 100);
	const secondFlex = 100 - firstFlex;

	return (
		<Box flexDirection={flexDirection} flexGrow={1}>
			<Box
				flexGrow={firstFlex}
				flexShrink={1}
				flexDirection="column"
				minWidth={direction === "horizontal" ? minFirst : undefined}
				minHeight={direction === "vertical" ? minFirst : undefined}
			>
				{children[0]}
			</Box>
			<Box
				flexGrow={secondFlex}
				flexShrink={1}
				flexDirection="column"
				minWidth={direction === "horizontal" ? minSecond : undefined}
				minHeight={direction === "vertical" ? minSecond : undefined}
			>
				{children[1]}
			</Box>
		</Box>
	);
}
