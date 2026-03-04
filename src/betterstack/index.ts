export {
	BetterStackClient,
	BetterStackError,
	type BetterStackConfig,
	type QueryOptions,
} from "./client.js"

export {
	parseBetterStackLogs,
	parseBetterStackTraces,
	parseBetterStackMetrics,
} from "./parser.js"

import { BetterStackClient, type BetterStackConfig } from "./client.js"
import type { SpanData, LogData, MetricData } from "../types/index.js"

/**
 * Store interface expected by connectBetterStack.
 */
interface TelemetryStore {
	addSpans: (spans: SpanData[]) => void
	addLogs: (logs: LogData[]) => void
	addMetrics: (metrics: MetricData[]) => void
}

/**
 * Options for the BetterStack connection.
 */
interface ConnectOptions {
	/** Polling interval in milliseconds (default 3000) */
	pollIntervalMs?: number
	/** Optional query filter for BetterStack data */
	query?: string
}

/**
 * Create and connect a BetterStack source that continuously feeds data
 * into the application store.
 *
 * Steps:
 * 1. Creates a BetterStackClient with the given config
 * 2. Performs an initial fetch of recent data (last 5 minutes)
 * 3. Starts polling for new data at the configured interval
 * 4. Feeds all new data into the store via addSpans/addLogs/addMetrics
 *
 * @returns An object with a `stop()` function to clean up polling
 */
export async function connectBetterStack(
	config: BetterStackConfig,
	store: TelemetryStore,
	options?: ConnectOptions,
): Promise<{ stop: () => void }> {
	const client = new BetterStackClient(config)
	const abortController = new AbortController()
	const pollIntervalMs = options?.pollIntervalMs ?? 3000

	// Initial fetch of recent data (last 5 minutes)
	const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)
	const initialOptions = {
		from: fiveMinutesAgo,
		to: new Date(),
		limit: 500,
		query: options?.query,
	}

	try {
		const [spans, logs, metrics] = await Promise.all([
			client.queryTraces(initialOptions).catch(() => [] as SpanData[]),
			client.queryLogs(initialOptions).catch(() => [] as LogData[]),
			client.queryMetrics(initialOptions).catch(() => [] as MetricData[]),
		])

		if (spans.length > 0) store.addSpans(spans)
		if (logs.length > 0) store.addLogs(logs)
		if (metrics.length > 0) store.addMetrics(metrics)
	} catch {
		// Initial fetch failures are non-fatal; polling will continue
	}

	// Start continuous polling in the background
	const pollLoop = async () => {
		const generator = client.liveTail(abortController.signal, pollIntervalMs)

		try {
			for await (const batch of generator) {
				if (abortController.signal.aborted) break

				if (batch.spans.length > 0) store.addSpans(batch.spans)
				if (batch.logs.length > 0) store.addLogs(batch.logs)
				if (batch.metrics.length > 0) store.addMetrics(batch.metrics)
			}
		} catch {
			// Generator terminated, likely due to abort
		}
	}

	// Fire and forget the poll loop
	pollLoop()

	return {
		stop: () => {
			abortController.abort()
		},
	}
}
