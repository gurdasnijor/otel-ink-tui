/**
 * JSON serialization helpers for diagnostic JSONL output.
 * Handles bigint and Date values that JSON.stringify can't handle natively.
 */

/**
 * JSON replacer that converts bigint → string and Date → ISO string.
 */
export function diagnosticReplacer(_key: string, value: unknown): unknown {
	if (typeof value === "bigint") {
		return value.toString();
	}
	if (value instanceof Date) {
		return value.toISOString();
	}
	return value;
}

/**
 * Serialize a record to a single compact JSON line (no trailing newline).
 */
export function toJsonLine(record: unknown): string {
	return JSON.stringify(record, diagnosticReplacer);
}
