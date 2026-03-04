import { Box, Text } from "ink";
import { useMemo } from "react";
import type { SpanData } from "../../types/index.js";
import {
	formatDuration,
	formatTimestamp,
	SPAN_KIND_LABELS,
} from "../../utils/index.js";
import { DetailTree, type TreeNode } from "../shared/DetailTree.js";

export interface TimelineDetailProps {
	span: SpanData | undefined;
	isActive: boolean;
}

/**
 * Detail panel for the currently selected span in the timeline.
 *
 * Shows a hierarchical tree of:
 *   - Span info: spanId, parentSpanId, traceState
 *   - Status: code (with warning for errors), message
 *   - Timing: name, kind, duration, start time, end time
 *   - Attributes (sorted)
 *   - Events with timestamps and attributes
 *   - Links with traceId, spanId
 *   - Resource attributes
 *   - Scope information
 */
export function TimelineDetail({ span, isActive }: TimelineDetailProps) {
	const treeNodes = useMemo(() => {
		if (!span) return [];
		return buildDetailNodes(span);
	}, [span]);

	if (!span) {
		return (
			<Box paddingX={1}>
				<Text dimColor>Select a span to view details</Text>
			</Box>
		);
	}

	return (
		<DetailTree
			title={`${span.serviceName}: ${span.name}`}
			nodes={treeNodes}
			isActive={isActive}
		/>
	);
}

// ─── Build detail tree ─────────────────────────────────────────────────────

function buildDetailNodes(span: SpanData): TreeNode[] {
	const nodes: TreeNode[] = [];

	// Span identity
	nodes.push({
		label: "Span",
		expanded: true,
		children: [
			{ label: "span_id", value: span.spanId },
			{
				label: "parent_span_id",
				value: span.parentSpanId || "(root)",
			},
			...(span.traceState
				? [{ label: "trace_state", value: span.traceState }]
				: []),
		],
	});

	// Status
	const statusColor =
		span.status.code === "ERROR"
			? "#E74C3C"
			: span.status.code === "OK"
				? "#58D68D"
				: undefined;
	nodes.push({
		label: "Status",
		expanded: true,
		children: [
			{
				label: "code",
				value:
					span.status.code === "ERROR"
						? `\u26A0\uFE0F  ${span.status.code}`
						: span.status.code,
				color: statusColor,
			},
			...(span.status.message
				? [{ label: "message", value: span.status.message }]
				: []),
		],
	});

	// Timing
	const kindLabel = SPAN_KIND_LABELS[span.kind] ?? `UNKNOWN(${span.kind})`;
	nodes.push({
		label: "Timing",
		expanded: true,
		children: [
			{ label: "name", value: span.name },
			{ label: "kind", value: kindLabel },
			{ label: "duration", value: formatDuration(span.durationMs) },
			{
				label: "start",
				value: formatTimestamp(span.startTimeUnixNano, true),
			},
			{
				label: "end",
				value: formatTimestamp(span.endTimeUnixNano, true),
			},
		],
	});

	// Attributes
	if (span.attributes.length > 0) {
		const attrChildren: TreeNode[] = span.attributes
			.slice()
			.sort((a, b) => a.key.localeCompare(b.key))
			.map((attr) => ({
				label: attr.key,
				value: formatAttrValue(attr.value),
			}));

		nodes.push({
			label: `Attributes (${span.attributes.length})`,
			expanded: true,
			children: attrChildren,
		});
	}

	if (span.droppedAttributesCount > 0) {
		nodes.push({
			label: "Dropped Attributes",
			value: String(span.droppedAttributesCount),
			color: "#F39C12",
		});
	}

	// Events
	if (span.events.length > 0) {
		const eventChildren: TreeNode[] = span.events.map((event, i) => {
			const eventAttrs: TreeNode[] = event.attributes
				.slice()
				.sort((a, b) => a.key.localeCompare(b.key))
				.map((attr) => ({
					label: attr.key,
					value: formatAttrValue(attr.value),
				}));

			return {
				label: event.name || `Event ${i}`,
				value: formatTimestamp(event.timeUnixNano),
				children: eventAttrs.length > 0 ? eventAttrs : undefined,
			};
		});

		nodes.push({
			label: `Events (${span.events.length})`,
			children: eventChildren,
		});
	}

	if (span.droppedEventsCount > 0) {
		nodes.push({
			label: "Dropped Events",
			value: String(span.droppedEventsCount),
			color: "#F39C12",
		});
	}

	// Links
	if (span.links.length > 0) {
		const linkChildren: TreeNode[] = span.links.map((link, i) => ({
			label: `Link ${i}`,
			children: [
				{ label: "trace_id", value: link.traceId },
				{ label: "span_id", value: link.spanId },
				...(link.traceState
					? [{ label: "trace_state", value: link.traceState }]
					: []),
				...link.attributes
					.slice()
					.sort((a, b) => a.key.localeCompare(b.key))
					.map((attr) => ({
						label: attr.key,
						value: formatAttrValue(attr.value),
					})),
			],
		}));

		nodes.push({
			label: `Links (${span.links.length})`,
			children: linkChildren,
		});
	}

	if (span.droppedLinksCount > 0) {
		nodes.push({
			label: "Dropped Links",
			value: String(span.droppedLinksCount),
			color: "#F39C12",
		});
	}

	// Resource
	if (span.resource.attributes.length > 0) {
		const resChildren: TreeNode[] = span.resource.attributes
			.slice()
			.sort((a, b) => a.key.localeCompare(b.key))
			.map((attr) => ({
				label: attr.key,
				value: formatAttrValue(attr.value),
			}));

		nodes.push({
			label: `Resource (${span.resource.attributes.length})`,
			children: resChildren,
		});
	}

	// Scope
	if (span.scope.name) {
		const scopeChildren: TreeNode[] = [
			{ label: "name", value: span.scope.name },
		];
		if (span.scope.version) {
			scopeChildren.push({ label: "version", value: span.scope.version });
		}
		if (span.scope.attributes.length > 0) {
			for (const attr of span.scope.attributes
				.slice()
				.sort((a, b) => a.key.localeCompare(b.key))) {
				scopeChildren.push({
					label: attr.key,
					value: formatAttrValue(attr.value),
				});
			}
		}

		nodes.push({
			label: "Scope",
			children: scopeChildren,
		});
	}

	return nodes;
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function formatAttrValue(value: unknown): string {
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
			// Nested Attribute[]
			return `{${value.length} entries}`;
		}
		return `[${value.map(String).join(", ")}]`;
	}
	return JSON.stringify(value);
}
