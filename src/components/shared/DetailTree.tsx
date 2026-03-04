import { useState, useMemo, useCallback } from "react";
import { Box, Text, useInput } from "ink";

export interface TreeNode {
	label: string;
	value?: string;
	children?: TreeNode[];
	color?: string;
	selectable?: boolean;
	onSelect?: () => void;
	expanded?: boolean;
}

export interface DetailTreeProps {
	title: string;
	nodes: TreeNode[];
	isActive?: boolean;
	onOpenModal?: (content: string) => void;
}

interface FlatNode {
	node: TreeNode;
	depth: number;
	isLast: boolean;
	prefixParts: boolean[]; // true = draw vertical connector at this depth
	hasChildren: boolean;
	isExpanded: boolean;
	path: string;
}

/**
 * Hierarchical attribute tree viewer with expand/collapse, keyboard navigation,
 * and color-coded values.
 *
 * Features:
 * - Tree connectors: lines, corners
 * - j/k or arrows to navigate
 * - Enter to expand/collapse or select
 * - Alphabetically sorted attributes
 * - Color-coded by value type
 */
export function DetailTree({
	title,
	nodes,
	isActive = false,
	onOpenModal,
}: DetailTreeProps) {
	const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => {
		// Auto-expand first level
		const initial = new Set<string>();
		for (const node of nodes) {
			initial.add(node.label);
		}
		return initial;
	});

	const [selectedFlatIndex, setSelectedFlatIndex] = useState(0);

	// Sort nodes alphabetically
	const sortedNodes = useMemo(() => sortNodes(nodes), [nodes]);

	// Flatten tree for rendering with current expand state
	const flatNodes = useMemo(() => {
		const result: FlatNode[] = [];

		function walk(
			nodeList: TreeNode[],
			depth: number,
			prefixParts: boolean[],
			pathPrefix: string,
		) {
			const sorted = sortNodes(nodeList);
			for (let i = 0; i < sorted.length; i++) {
				const node = sorted[i]!;
				const isLast = i === sorted.length - 1;
				const path = pathPrefix ? `${pathPrefix}.${node.label}` : node.label;
				const hasChildren = (node.children?.length ?? 0) > 0;
				const isExpanded =
					hasChildren &&
					(expandedPaths.has(path) || node.expanded === true);

				result.push({
					node,
					depth,
					isLast,
					prefixParts: [...prefixParts],
					hasChildren,
					isExpanded,
					path,
				});

				if (isExpanded && node.children) {
					walk(
						node.children,
						depth + 1,
						[...prefixParts, !isLast],
						path,
					);
				}
			}
		}

		walk(sortedNodes, 0, [], "");
		return result;
	}, [sortedNodes, expandedPaths]);

	// Clamp selected index
	const clampedIndex = Math.max(
		0,
		Math.min(selectedFlatIndex, flatNodes.length - 1),
	);
	if (clampedIndex !== selectedFlatIndex && flatNodes.length > 0) {
		setSelectedFlatIndex(clampedIndex);
	}

	const toggleExpand = useCallback(
		(path: string) => {
			setExpandedPaths((prev) => {
				const next = new Set(prev);
				if (next.has(path)) {
					next.delete(path);
				} else {
					next.add(path);
				}
				return next;
			});
		},
		[],
	);

	useInput(
		(input, key) => {
			if (flatNodes.length === 0) return;

			if (input === "j" || key.downArrow) {
				setSelectedFlatIndex((prev) =>
					Math.min(prev + 1, flatNodes.length - 1),
				);
			} else if (input === "k" || key.upArrow) {
				setSelectedFlatIndex((prev) => Math.max(prev - 1, 0));
			} else if (input === "g" && !key.shift) {
				setSelectedFlatIndex(0);
			} else if (input === "G") {
				setSelectedFlatIndex(flatNodes.length - 1);
			} else if (key.return) {
				const flat = flatNodes[clampedIndex];
				if (!flat) return;

				if (flat.hasChildren) {
					toggleExpand(flat.path);
				} else if (flat.node.selectable && flat.node.onSelect) {
					flat.node.onSelect();
				} else if (flat.node.value && onOpenModal) {
					onOpenModal(flat.node.value);
				}
			}
		},
		{ isActive },
	);

	return (
		<Box flexDirection="column" flexGrow={1} overflow="hidden">
			{/* Title */}
			<Box height={1} flexShrink={0}>
				<Text bold color="#F4D03F">
					{title}
				</Text>
			</Box>

			{/* Separator */}
			<Box height={1} flexShrink={0}>
				<Text dimColor>
					{"\u2500".repeat(200)}
				</Text>
			</Box>

			{/* Tree nodes */}
			{flatNodes.length === 0 ? (
				<Box paddingX={1}>
					<Text dimColor>No attributes</Text>
				</Box>
			) : (
				flatNodes.map((flat, idx) => {
					const isSelected = idx === clampedIndex && isActive;

					return (
						<Box key={flat.path} height={1}>
							<TreeLine
								flat={flat}
								isSelected={isSelected}
							/>
						</Box>
					);
				})
			)}
		</Box>
	);
}

function TreeLine({
	flat,
	isSelected,
}: {
	flat: FlatNode;
	isSelected: boolean;
}) {
	// Build prefix connectors
	let prefix = "";
	for (let d = 0; d < flat.depth; d++) {
		if (flat.prefixParts[d]) {
			prefix += "\u2502  ";
		} else {
			prefix += "   ";
		}
	}

	// Node connector
	if (flat.depth > 0) {
		prefix += flat.isLast ? "\u2514\u2500\u2500" : "\u251C\u2500\u2500";
	}

	// Expand/collapse indicator
	const indicator = flat.hasChildren
		? flat.isExpanded
			? "\u25BC "
			: "\u25B6 "
		: "  ";

	// Value type coloring
	const valueColor = getValueColor(flat.node.value);

	if (isSelected) {
		// Full line inverse for selection
		const lineText = flat.node.value !== undefined
			? `${prefix}${indicator}${flat.node.label}: ${flat.node.value}`
			: `${prefix}${indicator}${flat.node.label}`;

		return (
			<Text inverse wrap="truncate">
				{lineText}
			</Text>
		);
	}

	return (
		<Text wrap="truncate">
			<Text dimColor>{prefix}</Text>
			<Text dimColor>{indicator}</Text>
			<Text bold color={flat.node.color}>
				{flat.node.label}
			</Text>
			{flat.node.value !== undefined && (
				<>
					<Text dimColor>: </Text>
					<Text color={valueColor}>{flat.node.value}</Text>
				</>
			)}
		</Text>
	);
}

/**
 * Determine a color for a value based on its apparent type.
 */
function getValueColor(value?: string): string | undefined {
	if (value === undefined) return undefined;

	// Boolean
	if (value === "true" || value === "false") return "#F4D03F";

	// Number
	if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(value)) return "#48C9B0";

	// null/undefined
	if (value === "null" || value === "undefined") return "#95A5A6";

	// String (default)
	return "#58D68D";
}

/**
 * Sort tree nodes alphabetically by label.
 */
function sortNodes(nodes: TreeNode[]): TreeNode[] {
	return [...nodes].sort((a, b) => a.label.localeCompare(b.label));
}
