import type { SeverityText } from "../types/logs.js";
import { SpanKind } from "../types/spans.js";

/**
 * A palette of 10 visually distinct colors for service assignment.
 * Chosen to be legible on both dark and light terminal backgrounds.
 */
const SERVICE_PALETTE: readonly string[] = [
	"#5DADE2", // sky blue
	"#58D68D", // green
	"#F4D03F", // yellow
	"#EB984E", // orange
	"#AF7AC5", // purple
	"#EC7063", // salmon
	"#48C9B0", // teal
	"#F1948A", // pink
	"#85C1E9", // light blue
	"#82E0AA", // mint
] as const;

/**
 * Fixed color mappings for well-known Smithery services.
 * These take priority over the hash-based assignment so colours stay
 * consistent across runs and across different data sets.
 */
const SMITHERY_SERVICE_COLORS: Record<string, string> = {
	"smithery-gateway": "#5DADE2",
	"smithery-registry": "#58D68D",
	"smithery-auth": "#AF7AC5",
	"smithery-host": "#EB984E",
	"smithery-connect": "#48C9B0",
	"smithery-api": "#F4D03F",
	"smithery-web": "#EC7063",
	"smithery-billing": "#F1948A",
	"smithery-composio": "#85C1E9",
	"smithery-debugger": "#82E0AA",
};

/**
 * Simple FNV-1a 32-bit hash for stable colour assignment.
 */
function fnv1a(str: string): number {
	let hash = 0x811c9dc5;
	for (let i = 0; i < str.length; i++) {
		hash ^= str.charCodeAt(i);
		hash = (hash * 0x01000193) >>> 0;
	}
	return hash;
}

/**
 * Return a stable colour for a given service name.
 *
 * Known Smithery services get a fixed colour; everything else is
 * deterministically mapped via a hash into the palette.
 */
export function getServiceColor(serviceName: string): string {
	const fixed = SMITHERY_SERVICE_COLORS[serviceName];
	if (fixed) return fixed;

	const idx = fnv1a(serviceName) % SERVICE_PALETTE.length;
	return SERVICE_PALETTE[idx];
}

/**
 * Colours keyed by OTEL severity level, suitable for Ink's `<Text color={}>`.
 */
export const SEVERITY_COLORS: Record<SeverityText, string> = {
	FATAL: "#FF0000",
	ERROR: "#E74C3C",
	WARN: "#F39C12",
	INFO: "#3498DB",
	DEBUG: "#7F8C8D",
	TRACE: "#566573",
	UNSPECIFIED: "#ABB2B9",
};

/**
 * Human-readable labels for span kinds.
 */
export const SPAN_KIND_LABELS: Record<SpanKind, string> = {
	[SpanKind.INTERNAL]: "INTERNAL",
	[SpanKind.SERVER]: "SERVER",
	[SpanKind.CLIENT]: "CLIENT",
	[SpanKind.PRODUCER]: "PRODUCER",
	[SpanKind.CONSUMER]: "CONSUMER",
};
