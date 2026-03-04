/**
 * Convert nanosecond timestamp to milliseconds.
 */
export function nanosToMs(nanos: bigint): number {
	return Number(nanos / 1_000_000n);
}

/**
 * Convert nanosecond timestamp to a Date object.
 */
export function nanosToDate(nanos: bigint): Date {
	return new Date(nanosToMs(nanos));
}

/**
 * Format a nanosecond timestamp as a human-readable string.
 *
 * @param nanos - Unix timestamp in nanoseconds
 * @param full  - If true, include date and microsecond-level precision with timezone.
 *                If false (default), show only "HH:mm:ss.SSS".
 */
export function formatTimestamp(nanos: bigint, full = false): string {
	const date = nanosToDate(nanos);

	if (!full) {
		const h = String(date.getHours()).padStart(2, "0");
		const m = String(date.getMinutes()).padStart(2, "0");
		const s = String(date.getSeconds()).padStart(2, "0");
		const ms = String(date.getMilliseconds()).padStart(3, "0");
		return `${h}:${m}:${s}.${ms}`;
	}

	// Full precision: "YYYY-MM-DD HH:mm:ss.SSSSSSZ"
	const year = date.getUTCFullYear();
	const month = String(date.getUTCMonth() + 1).padStart(2, "0");
	const day = String(date.getUTCDate()).padStart(2, "0");
	const h = String(date.getUTCHours()).padStart(2, "0");
	const m = String(date.getUTCMinutes()).padStart(2, "0");
	const s = String(date.getUTCSeconds()).padStart(2, "0");

	// Extract microseconds from the nanosecond value
	const microsInSecond = Number(nanos % 1_000_000_000n) / 1_000;
	const micros = String(Math.floor(microsInSecond)).padStart(6, "0");

	return `${year}-${month}-${day} ${h}:${m}:${s}.${micros}Z`;
}

/**
 * Format a duration in milliseconds as a human-friendly string.
 *
 * Examples: "1.5s", "45.2ms", "1200us"
 */
export function formatDuration(ms: number): string {
	if (ms >= 1000) {
		return `${(ms / 1000).toFixed(1)}s`;
	}
	if (ms >= 1) {
		return `${ms.toFixed(1)}ms`;
	}
	// Sub-millisecond: show microseconds
	return `${(ms * 1000).toFixed(0)}\u00B5s`;
}
