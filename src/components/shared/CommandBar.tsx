import { Box, Text, useStdout } from "ink";

export interface CommandBarProps {
	commands: Array<{ key: string; label: string }>;
}

/**
 * Bottom command bar showing available keyboard shortcuts.
 * Each command is rendered as a bold key + dim label pair.
 * Truncates if too many commands for the terminal width.
 */
export function CommandBar({ commands }: CommandBarProps) {
	const { stdout } = useStdout();
	const maxWidth = stdout.columns || 80;

	// Build renderable commands, tracking cumulative width
	const rendered: Array<{ key: string; label: string }> = [];
	let usedWidth = 0;

	for (const cmd of commands) {
		// key + space + label + separator spacing
		const entryWidth = cmd.key.length + 1 + cmd.label.length + 2;
		if (usedWidth + entryWidth > maxWidth && rendered.length > 0) {
			break;
		}
		rendered.push(cmd);
		usedWidth += entryWidth;
	}

	return (
		<Box height={1} paddingX={1} flexShrink={0}>
			{rendered.map((cmd, i) => (
				<Box key={cmd.key + cmd.label} marginRight={2}>
					<Text bold color="#F4D03F">
						{cmd.key}
					</Text>
					<Text dimColor> {cmd.label}</Text>
				</Box>
			))}
		</Box>
	);
}
