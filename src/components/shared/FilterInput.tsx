import { useState } from "react";
import { Box, Text, useInput } from "ink";

export interface FilterInputProps {
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
	sortLabel?: string;
	onCycleSort?: () => void;
	isActive: boolean;
	onActivate: () => void;
	onDeactivate: () => void;
}

/**
 * Filter/search input bar with optional sort indicator.
 *
 * When inactive: shows dim placeholder or current filter value.
 * When active: full text input with cursor, Escape to cancel, Enter to confirm.
 * Sort indicator shown to the right, toggled with Ctrl+S.
 */
export function FilterInput({
	value,
	onChange,
	placeholder = "/ filter",
	sortLabel,
	onCycleSort,
	isActive,
	onActivate,
	onDeactivate,
}: FilterInputProps) {
	const [editValue, setEditValue] = useState(value);
	const [cursorPos, setCursorPos] = useState(value.length);

	// Handle activation from outside (when '/' is pressed in parent)
	useInput(
		(input, key) => {
			if (isActive) {
				// Active mode: handle text editing
				if (key.escape) {
					onDeactivate();
					return;
				}

				if (key.return) {
					onChange(editValue);
					onDeactivate();
					return;
				}

				if (key.backspace || key.delete) {
					if (cursorPos > 0) {
						const newVal =
							editValue.slice(0, cursorPos - 1) +
							editValue.slice(cursorPos);
						setEditValue(newVal);
						setCursorPos(cursorPos - 1);
						onChange(newVal);
					}
					return;
				}

				if (key.leftArrow) {
					setCursorPos(Math.max(0, cursorPos - 1));
					return;
				}

				if (key.rightArrow) {
					setCursorPos(Math.min(editValue.length, cursorPos + 1));
					return;
				}

				// Ctrl+S for sort cycling
				if (key.ctrl && input === "s") {
					onCycleSort?.();
					return;
				}

				// Regular character input
				if (input && !key.ctrl && !key.meta) {
					const newVal =
						editValue.slice(0, cursorPos) +
						input +
						editValue.slice(cursorPos);
					setEditValue(newVal);
					setCursorPos(cursorPos + input.length);
					onChange(newVal);
				}
			} else {
				// Inactive mode: '/' activates, Ctrl+S cycles sort
				if (input === "/") {
					setEditValue(value);
					setCursorPos(value.length);
					onActivate();
					return;
				}

				if (key.ctrl && input === "s") {
					onCycleSort?.();
				}
			}
		},
		{ isActive: true },
	);

	if (isActive) {
		// Render editable text with cursor
		const before = editValue.slice(0, cursorPos);
		const cursorChar = editValue[cursorPos] ?? " ";
		const after = editValue.slice(cursorPos + 1);

		return (
			<Box height={1} paddingX={1} flexShrink={0}>
				<Text color="#5DADE2">/</Text>
				<Text> </Text>
				<Text>{before}</Text>
				<Text inverse>{cursorChar}</Text>
				<Text>{after}</Text>
				<Box flexGrow={1} />
				{sortLabel && (
					<Text dimColor>
						^S {sortLabel}
					</Text>
				)}
			</Box>
		);
	}

	// Inactive state
	return (
		<Box height={1} paddingX={1} flexShrink={0}>
			{value ? (
				<>
					<Text color="#5DADE2">/</Text>
					<Text dimColor> {value}</Text>
				</>
			) : (
				<Text dimColor>{placeholder}</Text>
			)}
			<Box flexGrow={1} />
			{sortLabel && (
				<Text dimColor>
					^S {sortLabel}
				</Text>
			)}
		</Box>
	);
}
