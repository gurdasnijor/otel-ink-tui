import { useState, useCallback } from "react"
import { Box, Text, useInput } from "ink"
import type { Attribute } from "../../types/index.js"
import { resolveBody } from "../../utils/json.js"

export interface LogBodyProps {
	body: string
	attributes: Attribute[]
	isActive: boolean
}

/**
 * Syntax-highlight a JSON string for terminal display.
 *
 * Returns an array of {text, color, bold} segments that can be
 * rendered as Ink <Text> nodes.
 */
interface StyledSegment {
	text: string
	color?: string
	bold?: boolean
	dimColor?: boolean
}

function highlightJson(json: string): StyledSegment[] {
	const segments: StyledSegment[] = []
	let i = 0

	while (i < json.length) {
		const ch = json[i]!

		// Whitespace (including newlines)
		if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
			let end = i + 1
			while (
				end < json.length &&
				(json[end] === " " ||
					json[end] === "\t" ||
					json[end] === "\n" ||
					json[end] === "\r")
			) {
				end++
			}
			segments.push({ text: json.slice(i, end) })
			i = end
			continue
		}

		// Strings
		if (ch === '"') {
			let end = i + 1
			while (end < json.length && json[end] !== '"') {
				if (json[end] === "\\") end++ // skip escaped char
				end++
			}
			end++ // include closing quote
			const str = json.slice(i, end)

			// Look ahead past whitespace to see if followed by ':'
			let lookAhead = end
			while (
				lookAhead < json.length &&
				(json[lookAhead] === " " || json[lookAhead] === "\t")
			) {
				lookAhead++
			}

			if (json[lookAhead] === ":") {
				// This is an object key
				segments.push({ text: str, color: "#5DADE2", bold: true })
			} else {
				// Regular string value
				segments.push({ text: str, color: "#58D68D" })
			}
			i = end
			continue
		}

		// Numbers
		if (
			(ch >= "0" && ch <= "9") ||
			ch === "-" ||
			(ch === "." &&
				i + 1 < json.length &&
				json[i + 1]! >= "0" &&
				json[i + 1]! <= "9")
		) {
			let end = i + 1
			while (
				end < json.length &&
				((json[end]! >= "0" && json[end]! <= "9") ||
					json[end] === "." ||
					json[end] === "e" ||
					json[end] === "E" ||
					json[end] === "+" ||
					json[end] === "-")
			) {
				end++
			}
			segments.push({ text: json.slice(i, end), color: "#F4D03F" })
			i = end
			continue
		}

		// Booleans
		if (json.slice(i, i + 4) === "true") {
			segments.push({ text: "true", color: "#AF7AC5" })
			i += 4
			continue
		}
		if (json.slice(i, i + 5) === "false") {
			segments.push({ text: "false", color: "#AF7AC5" })
			i += 5
			continue
		}

		// Null
		if (json.slice(i, i + 4) === "null") {
			segments.push({ text: "null", dimColor: true })
			i += 4
			continue
		}

		// Structural characters: { } [ ] , :
		segments.push({ text: ch })
		i++
	}

	return segments
}

/**
 * Check if a string looks like JSON (object or array).
 */
function looksLikeJson(s: string): boolean {
	const trimmed = s.trim()
	return (
		(trimmed.startsWith("{") && trimmed.endsWith("}")) ||
		(trimmed.startsWith("[") && trimmed.endsWith("]"))
	)
}

/**
 * Pretty-printed log body panel with JSON syntax highlighting
 * and template variable resolution.
 *
 * Supports scrolling when content exceeds the panel height.
 */
export function LogBody({ body, attributes, isActive }: LogBodyProps) {
	const [scrollOffset, setScrollOffset] = useState(0)

	// Resolve template variables like {key} from attributes
	const resolved = resolveBody(body, attributes)

	// Try to parse and pretty-print as JSON
	let displayText: string
	let isJson = false

	if (looksLikeJson(resolved)) {
		try {
			const parsed = JSON.parse(resolved) as unknown
			displayText = JSON.stringify(parsed, null, 2)
			isJson = true
		} catch {
			displayText = resolved
		}
	} else {
		displayText = resolved
	}

	const lines = displayText.split("\n")
	const totalLines = lines.length

	// Reset scroll when body changes
	const prevBodyRef = useState({ body: "" })[0]
	if (prevBodyRef.body !== body) {
		prevBodyRef.body = body
		if (scrollOffset !== 0) {
			setScrollOffset(0)
		}
	}

	const scrollUp = useCallback(() => {
		setScrollOffset(prev => Math.max(0, prev - 1))
	}, [])

	const scrollDown = useCallback(
		(maxVisible: number) => {
			setScrollOffset(prev =>
				Math.min(Math.max(0, totalLines - maxVisible), prev + 1),
			)
		},
		[totalLines],
	)

	useInput(
		(input, key) => {
			if (!isActive) return

			// Visible height estimate (we use a reasonable default)
			const visibleHeight = 10

			if (input === "j" || key.downArrow || (key.ctrl && input === "j")) {
				scrollDown(visibleHeight)
			} else if (input === "k" || key.upArrow || (key.ctrl && input === "k")) {
				scrollUp()
			}
		},
		{ isActive },
	)

	const borderColor = isActive ? "#5DADE2" : undefined

	// Render JSON with syntax highlighting or plain text
	if (isJson) {
		const segments = highlightJson(displayText)

		// Split segments into lines for scrolling
		const segmentLines: StyledSegment[][] = [[]]
		for (const seg of segments) {
			const parts = seg.text.split("\n")
			for (let p = 0; p < parts.length; p++) {
				if (p > 0) {
					segmentLines.push([])
				}
				const text = parts[p]!
				if (text.length > 0) {
					segmentLines[segmentLines.length - 1]!.push({
						...seg,
						text,
					})
				}
			}
		}

		const visibleLines = segmentLines.slice(scrollOffset)

		return (
			<Box
				flexDirection="column"
				borderStyle="single"
				borderColor={borderColor}
				paddingX={1}
				overflow="hidden"
			>
				<Box height={1} flexShrink={0}>
					<Text
						bold
						color={isActive ? "#5DADE2" : undefined}
						dimColor={!isActive}
					>
						Body (b)
					</Text>
					{totalLines > 1 && (
						<Text dimColor>
							{" "}
							[{scrollOffset + 1}/{totalLines}]
						</Text>
					)}
				</Box>
				{visibleLines.map((segs, lineIdx) => (
					<Box key={`line-${scrollOffset + lineIdx}`}>
						{segs.length === 0 ? (
							<Text> </Text>
						) : (
							segs.map((seg, segIdx) => (
								<Text
									key={`seg-${segIdx}`}
									color={seg.color}
									bold={seg.bold}
									dimColor={seg.dimColor}
								>
									{seg.text}
								</Text>
							))
						)}
					</Box>
				))}
			</Box>
		)
	}

	// Plain text rendering with scrolling
	const visibleLines = lines.slice(scrollOffset)

	return (
		<Box
			flexDirection="column"
			borderStyle="single"
			borderColor={borderColor}
			paddingX={1}
			overflow="hidden"
		>
			<Box height={1} flexShrink={0}>
				<Text
					bold
					color={isActive ? "#5DADE2" : undefined}
					dimColor={!isActive}
				>
					Body (b)
				</Text>
				{totalLines > 1 && (
					<Text dimColor>
						{" "}
						[{scrollOffset + 1}/{totalLines}]
					</Text>
				)}
			</Box>
			{visibleLines.map((line, idx) => (
				<Text key={`plain-${scrollOffset + idx}`}>{line || " "}</Text>
			))}
		</Box>
	)
}
