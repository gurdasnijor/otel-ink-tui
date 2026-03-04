import { Text } from "ink";

export interface BadgeProps {
	label: string;
	color: string;
	bold?: boolean;
	inverse?: boolean;
}

/**
 * A compact status badge for severity levels, span status, etc.
 * Renders as a styled text label with configurable color and emphasis.
 */
export function Badge({ label, color, bold = false, inverse = false }: BadgeProps) {
	return (
		<Text color={inverse ? undefined : color} backgroundColor={inverse ? color : undefined} bold={bold} inverse={inverse}>
			{inverse ? ` ${label} ` : label}
		</Text>
	);
}
