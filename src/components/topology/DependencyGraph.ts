import type { TraceCache } from "../../store/trace-cache.js"

/**
 * An edge between two services in the dependency graph.
 */
export interface ServiceEdge {
	from: string
	to: string
	callCount: number
}

/**
 * A service node in the dependency graph.
 */
export interface ServiceNode {
	name: string
	spanCount: number
	hasErrors: boolean
}

/**
 * The complete dependency graph extracted from trace data.
 */
export interface DependencyGraphData {
	nodes: ServiceNode[]
	edges: ServiceEdge[]
}

/**
 * Build a service dependency graph from the trace cache.
 *
 * Algorithm:
 * 1. Iterate all traces in the cache
 * 2. For each span, look up its parent span
 * 3. If the child span's service differs from its parent's service, record an edge
 * 4. Count calls per (from, to) pair
 * 5. Track total spans per service and whether any have errors
 */
export function buildDependencyGraph(
	traceCache: TraceCache,
): DependencyGraphData {
	const nodeMap = new Map<string, ServiceNode>()
	const edgeMap = new Map<string, ServiceEdge>()

	// Process all spans across all traces
	for (const [, spans] of traceCache.byTraceId) {
		for (const span of spans) {
			// Ensure the service node exists
			let node = nodeMap.get(span.serviceName)
			if (!node) {
				node = { name: span.serviceName, spanCount: 0, hasErrors: false }
				nodeMap.set(span.serviceName, node)
			}
			node.spanCount++
			if (span.status.code === "ERROR") {
				node.hasErrors = true
			}

			// Check for cross-service edges via parent
			if (span.parentSpanId !== "") {
				const parent = traceCache.bySpanId.get(span.parentSpanId)
				if (parent && parent.serviceName !== span.serviceName) {
					const edgeKey = `${parent.serviceName}\0${span.serviceName}`
					let edge = edgeMap.get(edgeKey)
					if (!edge) {
						edge = {
							from: parent.serviceName,
							to: span.serviceName,
							callCount: 0,
						}
						edgeMap.set(edgeKey, edge)
					}
					edge.callCount++

					// Ensure the parent's service node also exists
					if (!nodeMap.has(parent.serviceName)) {
						nodeMap.set(parent.serviceName, {
							name: parent.serviceName,
							spanCount: 0,
							hasErrors: false,
						})
					}
				}
			}
		}
	}

	const nodes = Array.from(nodeMap.values())
	const edges = Array.from(edgeMap.values())

	// Sort nodes by span count descending for consistent ordering
	nodes.sort((a, b) => b.spanCount - a.spanCount)

	// Sort edges by call count descending
	edges.sort((a, b) => b.callCount - a.callCount)

	return { nodes, edges }
}

// ---------------------------------------------------------------------------
// Layered layout + ASCII rendering
// ---------------------------------------------------------------------------

interface LayoutNode {
	name: string
	spanCount: number
	hasErrors: boolean
	layer: number
	col: number // position within layer
}

/**
 * Assign layers via BFS starting from root nodes (no incoming edges).
 * Returns a map of service name to layer depth.
 */
function assignLayers(
	nodes: ServiceNode[],
	edges: ServiceEdge[],
): Map<string, number> {
	const incomingCount = new Map<string, number>()
	const adjacency = new Map<string, string[]>()

	for (const node of nodes) {
		incomingCount.set(node.name, 0)
		adjacency.set(node.name, [])
	}

	for (const edge of edges) {
		const prev = incomingCount.get(edge.to) ?? 0
		incomingCount.set(edge.to, prev + 1)
		const adj = adjacency.get(edge.from)
		if (adj) adj.push(edge.to)
	}

	// Roots: nodes with no incoming edges
	const roots: string[] = []
	for (const [name, count] of incomingCount) {
		if (count === 0) roots.push(name)
	}

	// If there are no clear roots (cycles), pick all nodes as layer 0 candidates
	if (roots.length === 0) {
		for (const node of nodes) {
			roots.push(node.name)
		}
	}

	const layers = new Map<string, number>()
	const queue: Array<{ name: string; layer: number }> = []

	for (const root of roots) {
		if (!layers.has(root)) {
			layers.set(root, 0)
			queue.push({ name: root, layer: 0 })
		}
	}

	// BFS: assign each child to max(current_layer, parent_layer + 1)
	let head = 0
	while (head < queue.length) {
		const { name, layer } = queue[head]!
		head++

		const children = adjacency.get(name) ?? []
		for (const child of children) {
			const existingLayer = layers.get(child)
			const newLayer = layer + 1
			if (existingLayer === undefined || newLayer > existingLayer) {
				layers.set(child, newLayer)
				queue.push({ name: child, layer: newLayer })
			}
		}
	}

	// Any remaining unvisited nodes get layer 0
	for (const node of nodes) {
		if (!layers.has(node.name)) {
			layers.set(node.name, 0)
		}
	}

	return layers
}

/**
 * Build a character grid of the given dimensions, filled with spaces.
 */
function createGrid(width: number, height: number): string[][] {
	const grid: string[][] = []
	for (let row = 0; row < height; row++) {
		const line: string[] = []
		for (let col = 0; col < width; col++) {
			line.push(" ")
		}
		grid.push(line)
	}
	return grid
}

/**
 * Write a string onto a grid row starting at the given column.
 * Characters that fall outside the grid are clipped.
 */
function writeToGrid(
	grid: string[][],
	row: number,
	col: number,
	text: string,
): void {
	if (row < 0 || row >= grid.length) return
	const line = grid[row]!
	for (let i = 0; i < text.length; i++) {
		const c = col + i
		if (c >= 0 && c < line.length) {
			line[c] = text[i]!
		}
	}
}

// Box dimensions
const BOX_WIDTH = 18
const BOX_HEIGHT = 4 // top border, name line, span count line, bottom border
const H_SPACING = 4 // horizontal gap between boxes
const V_SPACING = 3 // vertical gap between layers (for edge arrows)

/**
 * Render the dependency graph as an ASCII art string.
 *
 * Uses a layered layout:
 * - Layer 0: root services (no incoming edges)
 * - Layer N: services that are downstream N hops from roots
 *
 * Boxes are drawn with Unicode box-drawing characters.
 * Edges are drawn as arrows with call counts.
 */
export function renderDependencyGraph(
	nodes: ServiceNode[],
	edges: ServiceEdge[],
	width: number,
	height: number,
): string {
	if (nodes.length === 0) {
		return centerText("No service dependencies detected yet.", width)
	}

	// Single service, no edges
	if (nodes.length === 1 && edges.length === 0) {
		const node = nodes[0]!
		return renderSingleNode(node, width)
	}

	// Assign layers
	const layerMap = assignLayers(nodes, edges)

	// Group nodes by layer
	const layerGroups = new Map<number, LayoutNode[]>()
	let maxLayer = 0

	for (const node of nodes) {
		const layer = layerMap.get(node.name) ?? 0
		if (layer > maxLayer) maxLayer = layer

		const layoutNode: LayoutNode = {
			name: node.name,
			spanCount: node.spanCount,
			hasErrors: node.hasErrors,
			layer,
			col: 0,
		}

		let group = layerGroups.get(layer)
		if (!group) {
			group = []
			layerGroups.set(layer, group)
		}
		group.push(layoutNode)
	}

	// Assign column positions within each layer
	let maxCols = 0
	for (const [, group] of layerGroups) {
		// Sort by span count descending for consistent layout
		group.sort((a, b) => b.spanCount - a.spanCount)
		for (let i = 0; i < group.length; i++) {
			group[i]!.col = i
		}
		if (group.length > maxCols) maxCols = group.length
	}

	// If the graph is too wide or tall for full box rendering,
	// fall back to the flat list format
	const requiredWidth = maxCols * (BOX_WIDTH + H_SPACING) - H_SPACING
	const requiredHeight = (maxLayer + 1) * (BOX_HEIGHT + V_SPACING) - V_SPACING

	if (
		requiredWidth > width - 4 ||
		requiredHeight > height - 4 ||
		nodes.length > 20
	) {
		return renderFlatDependencyList(nodes, edges, width, height)
	}

	// Build the grid
	const gridWidth = Math.max(width, requiredWidth + 4)
	const gridHeight = requiredHeight + 2
	const grid = createGrid(gridWidth, gridHeight)

	// Horizontal centering offset
	const xOffset = Math.max(0, Math.floor((gridWidth - requiredWidth) / 2))

	// Build a lookup for node positions (center of each box)
	const nodePositions = new Map<
		string,
		{ centerX: number; topY: number; bottomY: number }
	>()

	// Draw boxes
	for (const [layer, group] of layerGroups) {
		// Center this layer's boxes
		const layerWidth = group.length * (BOX_WIDTH + H_SPACING) - H_SPACING
		const layerXOffset = xOffset + Math.floor((requiredWidth - layerWidth) / 2)

		for (let col = 0; col < group.length; col++) {
			const node = group[col]!
			const x = layerXOffset + col * (BOX_WIDTH + H_SPACING)
			const y = layer * (BOX_HEIGHT + V_SPACING)

			// Record position
			nodePositions.set(node.name, {
				centerX: x + Math.floor(BOX_WIDTH / 2),
				topY: y,
				bottomY: y + BOX_HEIGHT - 1,
			})

			// Draw box
			drawBox(grid, x, y, node)
		}
	}

	// Draw edges
	const edgeLookup = new Map<string, number>() // "from\0to" -> callCount
	for (const edge of edges) {
		edgeLookup.set(`${edge.from}\0${edge.to}`, edge.callCount)
	}

	for (const edge of edges) {
		const fromPos = nodePositions.get(edge.from)
		const toPos = nodePositions.get(edge.to)
		if (!fromPos || !toPos) continue

		drawEdge(grid, fromPos, toPos, edge.callCount)
	}

	// Convert grid to string, trim trailing blank lines
	const lines: string[] = []
	for (const row of grid) {
		lines.push(row.join(""))
	}

	// Trim trailing empty lines
	while (lines.length > 0 && lines[lines.length - 1]!.trim() === "") {
		lines.pop()
	}

	// Limit to available height
	const output = lines.slice(0, height)

	return output.join("\n")
}

/**
 * Draw a service box on the grid.
 */
function drawBox(
	grid: string[][],
	x: number,
	y: number,
	node: LayoutNode,
): void {
	const name = truncate(node.name, BOX_WIDTH - 4)
	const stats = truncate(`${node.spanCount} spans`, BOX_WIDTH - 4)
	const errorMarker = node.hasErrors ? "!" : " "

	// Top border
	writeToGrid(grid, y, x, `\u250C${"\u2500".repeat(BOX_WIDTH - 2)}\u2510`)

	// Name line (centered)
	const namePad = BOX_WIDTH - 4 - name.length
	const nameLeft = Math.floor(namePad / 2)
	const nameRight = namePad - nameLeft
	writeToGrid(
		grid,
		y + 1,
		x,
		`\u2502${errorMarker}${" ".repeat(nameLeft)}${name}${" ".repeat(nameRight)} \u2502`,
	)

	// Stats line (centered)
	const statsPad = BOX_WIDTH - 4 - stats.length
	const statsLeft = Math.floor(statsPad / 2)
	const statsRight = statsPad - statsLeft
	writeToGrid(
		grid,
		y + 2,
		x,
		`\u2502 ${" ".repeat(statsLeft)}${stats}${" ".repeat(statsRight)} \u2502`,
	)

	// Bottom border
	writeToGrid(grid, y + 3, x, `\u2514${"\u2500".repeat(BOX_WIDTH - 2)}\u2518`)
}

/**
 * Draw a vertical edge (arrow from bottom of source to top of target).
 */
function drawEdge(
	grid: string[][],
	fromPos: { centerX: number; topY: number; bottomY: number },
	toPos: { centerX: number; topY: number; bottomY: number },
	callCount: number,
): void {
	const fromX = fromPos.centerX
	const toX = toPos.centerX
	const startY = fromPos.bottomY + 1
	const endY = toPos.topY - 1

	if (startY > endY) return // Not enough room

	const label = `(${callCount})`

	if (fromX === toX) {
		// Straight vertical line
		const midY = Math.floor((startY + endY) / 2)

		for (let y = startY; y <= endY; y++) {
			if (y === midY) {
				// Write the label centered on the line
				const labelX = fromX - Math.floor(label.length / 2)
				writeToGrid(grid, y, labelX, label)
			} else {
				writeToGrid(grid, y, fromX, "\u2502")
			}
		}

		// Arrow at the bottom
		writeToGrid(grid, endY, fromX, "\u25BC")
	} else {
		// L-shaped or Z-shaped edge
		const midY = Math.floor((startY + endY) / 2)

		// Vertical down from source
		for (let y = startY; y <= midY; y++) {
			writeToGrid(grid, y, fromX, "\u2502")
		}

		// Horizontal segment
		const minX = Math.min(fromX, toX)
		const maxX = Math.max(fromX, toX)
		for (let x = minX; x <= maxX; x++) {
			writeToGrid(grid, midY, x, "\u2500")
		}

		// Write label on the horizontal segment
		const labelX = Math.floor((minX + maxX) / 2) - Math.floor(label.length / 2)
		writeToGrid(grid, midY, labelX, label)

		// Corner characters
		if (fromX < toX) {
			writeToGrid(grid, midY, fromX, "\u2514")
			writeToGrid(grid, midY, toX, "\u2510")
		} else {
			writeToGrid(grid, midY, fromX, "\u2518")
			writeToGrid(grid, midY, toX, "\u250C")
		}

		// Vertical down to target
		for (let y = midY + 1; y <= endY; y++) {
			writeToGrid(grid, y, toX, "\u2502")
		}

		// Arrow at the bottom
		writeToGrid(grid, endY, toX, "\u25BC")
	}
}

/**
 * Render a flat dependency list for when the full box layout is too complex.
 *
 * Format:
 *   Service Dependencies:
 *     gateway --(42)--> api --(18)--> database
 *                          \--(12)--> cache
 *     gateway --(5)--> auth
 */
function renderFlatDependencyList(
	nodes: ServiceNode[],
	edges: ServiceEdge[],
	width: number,
	_height: number,
): string {
	const lines: string[] = []

	lines.push("Service Dependencies:")
	lines.push("")

	if (edges.length === 0) {
		// No edges -- just list services
		lines.push("  Services (no inter-service calls detected):")
		lines.push("")
		for (const node of nodes) {
			const errorFlag = node.hasErrors ? " [ERROR]" : ""
			lines.push(`    ${node.name} (${node.spanCount} spans)${errorFlag}`)
		}
		lines.push("")
		return lines.join("\n")
	}

	// Build adjacency: from -> [{to, count}]
	const adjacency = new Map<string, Array<{ to: string; callCount: number }>>()
	const hasIncoming = new Set<string>()

	for (const edge of edges) {
		let adj = adjacency.get(edge.from)
		if (!adj) {
			adj = []
			adjacency.set(edge.from, adj)
		}
		adj.push({ to: edge.to, callCount: edge.callCount })
		hasIncoming.add(edge.to)
	}

	// Sort adjacency lists by call count descending
	for (const [, adj] of adjacency) {
		adj.sort((a, b) => b.callCount - a.callCount)
	}

	// Find root services (no incoming edges)
	const roots = nodes.filter(
		n => !hasIncoming.has(n.name) && adjacency.has(n.name),
	)
	const visited = new Set<string>()

	// Render each root's dependency tree
	for (const root of roots) {
		renderFlatTree(lines, root.name, adjacency, nodes, visited, "  ", width)
		lines.push("")
	}

	// Render any remaining services that weren't reached from roots (cycles)
	for (const node of nodes) {
		if (!visited.has(node.name)) {
			const adj = adjacency.get(node.name)
			if (adj && adj.length > 0) {
				renderFlatTree(lines, node.name, adjacency, nodes, visited, "  ", width)
				lines.push("")
			}
		}
	}

	// List isolated services (no edges)
	const isolatedNodes = nodes.filter(
		n => !adjacency.has(n.name) && !hasIncoming.has(n.name),
	)
	if (isolatedNodes.length > 0) {
		lines.push("  Isolated services:")
		for (const node of isolatedNodes) {
			const errorFlag = node.hasErrors ? " [ERROR]" : ""
			lines.push(`    ${node.name} (${node.spanCount} spans)${errorFlag}`)
		}
		lines.push("")
	}

	// Summary
	lines.push(`  ${nodes.length} services, ${edges.length} dependencies`)

	return lines.join("\n")
}

/**
 * Recursively render a service's dependency chains in flat text format.
 */
function renderFlatTree(
	lines: string[],
	serviceName: string,
	adjacency: Map<string, Array<{ to: string; callCount: number }>>,
	allNodes: ServiceNode[],
	visited: Set<string>,
	indent: string,
	maxWidth: number,
): void {
	if (visited.has(serviceName)) {
		lines.push(`${indent}${serviceName} (cycle)`)
		return
	}
	visited.add(serviceName)

	const node = allNodes.find(n => n.name === serviceName)
	const errorFlag = node?.hasErrors ? " [!]" : ""
	const adj = adjacency.get(serviceName)

	if (!adj || adj.length === 0) {
		lines.push(
			`${indent}${serviceName} (${node?.spanCount ?? 0} spans)${errorFlag}`,
		)
		return
	}

	// Render as chain: service --(N)--> child
	for (let i = 0; i < adj.length; i++) {
		const edge = adj[i]!
		const isFirst = i === 0
		const connector = isFirst
			? ""
			: `${indent}${" ".repeat(serviceName.length)} `
		const prefix = isFirst ? `${indent}${serviceName}` : connector
		const arrow = `\u2500\u2500(${edge.callCount})\u2500\u2500\u25B6 `

		const targetNode = allNodes.find(n => n.name === edge.to)
		const targetError = targetNode?.hasErrors ? " [!]" : ""
		const targetInfo = `${edge.to} (${targetNode?.spanCount ?? 0} spans)${targetError}`

		const line = `${prefix} ${arrow}${targetInfo}`
		lines.push(truncate(line, maxWidth))

		// Recursively render the target's children
		const childAdj = adjacency.get(edge.to)
		if (childAdj && childAdj.length > 0 && !visited.has(edge.to)) {
			const childIndent = `${indent}${" ".repeat(serviceName.length + arrow.length + 1)}`
			renderFlatTree(
				lines,
				edge.to,
				adjacency,
				allNodes,
				visited,
				childIndent,
				maxWidth,
			)
		}
	}
}

/**
 * Render a single node when there is only one service.
 */
function renderSingleNode(node: ServiceNode, width: number): string {
	const lines: string[] = []
	const errorFlag = node.hasErrors ? " [ERROR]" : ""

	lines.push(centerText(`\u250C${"\u2500".repeat(BOX_WIDTH - 2)}\u2510`, width))

	const name = truncate(node.name, BOX_WIDTH - 4)
	const namePad = BOX_WIDTH - 4 - name.length
	const nameLeft = Math.floor(namePad / 2)
	const nameRight = namePad - nameLeft
	lines.push(
		centerText(
			`\u2502 ${" ".repeat(nameLeft)}${name}${" ".repeat(nameRight)} \u2502`,
			width,
		),
	)

	const stats = truncate(`${node.spanCount} spans${errorFlag}`, BOX_WIDTH - 4)
	const statsPad = BOX_WIDTH - 4 - stats.length
	const statsLeft = Math.floor(statsPad / 2)
	const statsRight = statsPad - statsLeft
	lines.push(
		centerText(
			`\u2502 ${" ".repeat(statsLeft)}${stats}${" ".repeat(statsRight)} \u2502`,
			width,
		),
	)

	lines.push(centerText(`\u2514${"\u2500".repeat(BOX_WIDTH - 2)}\u2518`, width))

	return lines.join("\n")
}

/**
 * Center text within the given width.
 */
function centerText(text: string, width: number): string {
	if (text.length >= width) return text.slice(0, width)
	const pad = Math.floor((width - text.length) / 2)
	return " ".repeat(pad) + text
}

/**
 * Truncate a string to a maximum length, adding "..." if truncated.
 */
function truncate(text: string, maxLen: number): string {
	if (text.length <= maxLen) return text
	if (maxLen <= 3) return text.slice(0, maxLen)
	return `${text.slice(0, maxLen - 3)}...`
}
