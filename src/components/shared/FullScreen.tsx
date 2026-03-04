import { useEffect, useState, type ReactNode } from "react";
import { Box, useStdout } from "ink";

interface FullScreenProps {
	children: ReactNode;
}

/**
 * Enters the terminal's alternate screen buffer on mount and
 * exits on unmount, providing full terminal dimensions to children.
 */
export function FullScreen({ children }: FullScreenProps) {
	const { stdout } = useStdout();
	const [dimensions, setDimensions] = useState({
		columns: stdout.columns || 80,
		rows: stdout.rows || 24,
	});

	// Enter/exit alternate screen buffer
	useEffect(() => {
		stdout.write("\x1b[?1049h");
		// Hide cursor for cleaner TUI
		stdout.write("\x1b[?25l");

		return () => {
			// Show cursor again
			stdout.write("\x1b[?25h");
			stdout.write("\x1b[?1049l");
		};
	}, [stdout]);

	// Track terminal resize
	useEffect(() => {
		const onResize = () => {
			setDimensions({
				columns: stdout.columns || 80,
				rows: stdout.rows || 24,
			});
		};

		stdout.on("resize", onResize);
		return () => {
			stdout.off("resize", onResize);
		};
	}, [stdout]);

	return (
		<Box
			width={dimensions.columns}
			height={dimensions.rows}
			flexDirection="column"
			overflow="hidden"
		>
			{children}
		</Box>
	);
}
