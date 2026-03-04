import { Box, Text } from "ink";
import { useMemo } from "react";
import type { SpanData } from "../../types/index.js";
import { getServiceColor, SPAN_KIND_LABELS } from "../../utils/colors.js";
import { formatDuration } from "../../utils/datetime.js";
import { DetailTree, type TreeNode } from "../shared/DetailTree.js";

export interface TraceDetailProps {
	/** The "representative" span for the selected row (root span for the service). */
	span: SpanData | undefined;
	/** All spans belonging to this trace for this service. */
	serviceSpans: SpanData[];
	/** Whether the detail panel is currently focused. */
	isActive: boolean;
}

/**
 * Detail panel for a selected trace row.
 *
 * Shows grouped information about the trace for the selected service:
 *   - Resource attributes (sorted)
 *   - Scope information
 *   - List of spans with name + duration
 *   - Error status indicators
 */
export function TraceDetail({
	span,
	serviceSpans,
	isActive,
}: TraceDetailProps) {
	const nodes = useMemo(() => {
		if (!span) return [];
		return buildTraceDetailNodes(span, serviceSpans);
	}, [span, serviceSpans]);

	if (!span) {
		return (
			<Box paddingX={1} paddingY={1}>
				<Text dimColor>Select a trace to view details</Text>
			</Box>
		);
	}

	return (
		<DetailTree
			title={`${span.serviceName} \u2014 ${span.name}`}
			nodes={nodes}
			isActive={isActive}
		/>
	);
}

// ─── Build detail tree ─────────────────────────────────────────────────────

function buildTraceDetailNodes(
	span: SpanData,
	serviceSpans: SpanData[],
): TreeNode[] {
	const nodes: TreeNode[] = [];

	// Resource attributes
	if (span.resource.attributes.length > 0) {
		const resourceChildren: TreeNode[] = span.resource.attributes
			.slice()
			.sort((a, b) => a.key.localeCompare(b.key))
			.map((attr) => ({
				label: attr.key,
				value: formatValue(attr.value),
			}));

		nodes.push({
			label: "Resource",
			expanded: true,
			children: resourceChildren,
		});
	}

	// Scopes (deduplicated)
	const scopeMap = new Map<string, SpanData>();
	for (const s of serviceSpans) {
		if (s.scope.name) {
			const key = `${s.scope.name}@${s.scope.version}`;
			if (!scopeMap.has(key)) {
				scopeMap.set(key, s);
			}
		}
	}

	if (scopeMap.size > 0) {
		const scopeChildren: TreeNode[] = [];
		for (const [_key, s] of scopeMap) {
			const scopeLabel = s.scope.version
				? `${s.scope.name} v${s.scope.version}`
				: s.scope.name;

			const scopeNode: TreeNode = {
				label: scopeLabel,
			};

			// Add scope attributes if any
			if (s.scope.attributes.length > 0) {
				scopeNode.children = s.scope.attributes
					.slice()
					.sort((a, b) => a.key.localeCompare(b.key))
					.map((attr) => ({
						label: attr.key,
						value: formatValue(attr.value),
					}));
			}

			scopeChildren.push(scopeNode);
		}

		nodes.push({
			label: "Scopes",
			expanded: true,
			children: scopeChildren,
		});
	}

	// Spans list
	if (serviceSpans.length > 0) {
		const sortedSpans = [...serviceSpans].sort((a, b) => {
			if (a.startTimeUnixNano < b.startTimeUnixNano) return -1;
			if (a.startTimeUnixNano > b.startTimeUnixNano) return 1;
			return 0;
		});

		const spanChildren: TreeNode[] = sortedSpans.map((s) => {
			const duration = formatDuration(s.durationMs);
			const isError = s.status.code === "ERROR";
			const errorPrefix = isError ? "\u26A0 " : "";
			const kindLabel = SPAN_KIND_LABELS[s.kind] ?? "";

			return {
				label: `${errorPrefix}${s.name}`,
				value: `(${duration})${kindLabel ? ` [${kindLabel}]` : ""}`,
				color: isError ? "#E74C3C" : getServiceColor(s.serviceName),
			};
		});

		nodes.push({
			label: `Spans (${serviceSpans.length})`,
			expanded: true,
			children: spanChildren,
		});
	}

	return nodes;
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function formatValue(value: unknown): string {
	if (typeof value === "string") return value;
	if (typeof value === "number" || typeof value === "boolean") {
		return String(value);
	}
	if (typeof value === "bigint") return value.toString();
	if (Array.isArray(value)) {
		if (
			value.length > 0 &&
			typeof value[0] === "object" &&
			value[0] !== null &&
			"key" in value[0]
		) {
			return `{${value.length} entries}`;
		}
		return `[${value.map(String).join(", ")}]`;
	}
	return JSON.stringify(value);
}
