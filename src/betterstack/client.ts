import type { SpanData, LogData, MetricData } from "../types/index.js"
import {
	parseBetterStackLogs,
	parseBetterStackTraces,
	parseBetterStackMetrics,
} from "./parser.js"

/**
 * Configuration for connecting to a BetterStack Telemetry source.
 */
export interface BetterStackConfig {
	/** BetterStack source token (e.g. "qNXJ2EawSxGuMaUfaBTiCBhE") */
	sourceToken: string
	/** BetterStack data host (e.g. "s1775045.us-east-9.betterstackdata.com") */
	host: string
}

/**
 * Options for querying BetterStack data.
 */
export interface QueryOptions {
	/** Free-text search query */
	query?: string
	/** Start time for the query range */
	from?: Date
	/** End time for the query range */
	to?: Date
	/** Maximum number of results (default 100) */
	limit?: number
	/** Filter by service names */
	serviceNames?: string[]
}

/** How many times to retry on transient failures */
const MAX_RETRIES = 3
/** Base delay for exponential backoff (ms) */
const BASE_RETRY_DELAY_MS = 1000
/** Request timeout (ms) */
const REQUEST_TIMEOUT_MS = 30_000

/**
 * Client for querying historical OTEL data from BetterStack Telemetry.
 *
 * BetterStack ingests standard OTLP data, so their query API returns data
 * in a format that can be mapped back to OTEL types. The client handles:
 * - Authentication via source token
 * - Rate limiting (429 responses with exponential backoff)
 * - Pagination via cursor-based iteration
 * - Timeout handling
 * - Retries for transient failures
 */
export class BetterStackClient {
	private readonly baseUrl: string
	private readonly headers: Record<string, string>

	constructor(readonly config: BetterStackConfig) {
		// Ensure the host includes protocol
		const host = config.host.startsWith("http")
			? config.host
			: `https://${config.host}`

		// Remove trailing slash
		this.baseUrl = host.replace(/\/$/, "")

		this.headers = {
			Authorization: `Bearer ${config.sourceToken}`,
			"Content-Type": "application/json",
			Accept: "application/json",
		}
	}

	/**
	 * Query recent traces/spans from BetterStack.
	 */
	async queryTraces(options?: QueryOptions): Promise<SpanData[]> {
		const params = this.buildQueryParams(options)
		const allSpans: SpanData[] = []
		let nextCursor: string | undefined
		const limit = options?.limit ?? 100

		do {
			if (nextCursor) {
				params.set("cursor", nextCursor)
			}

			const response = await this.fetchWithRetry(
				`${this.baseUrl}/api/v2/traces?${params.toString()}`,
			)

			const body = (await response.json()) as BetterStackApiResponse
			const spans = parseBetterStackTraces(body)
			allSpans.push(...spans)

			nextCursor = body.pagination?.next_cursor

			// Stop if we have enough results
			if (allSpans.length >= limit) {
				break
			}
		} while (nextCursor)

		return allSpans.slice(0, limit)
	}

	/**
	 * Query recent logs from BetterStack.
	 */
	async queryLogs(options?: QueryOptions): Promise<LogData[]> {
		const params = this.buildQueryParams(options)
		const allLogs: LogData[] = []
		let nextCursor: string | undefined
		const limit = options?.limit ?? 100

		do {
			if (nextCursor) {
				params.set("cursor", nextCursor)
			}

			const response = await this.fetchWithRetry(
				`${this.baseUrl}/api/v2/logs?${params.toString()}`,
			)

			const body = (await response.json()) as BetterStackApiResponse
			const logs = parseBetterStackLogs(body)
			allLogs.push(...logs)

			nextCursor = body.pagination?.next_cursor

			if (allLogs.length >= limit) {
				break
			}
		} while (nextCursor)

		return allLogs.slice(0, limit)
	}

	/**
	 * Query metrics from BetterStack.
	 */
	async queryMetrics(options?: QueryOptions): Promise<MetricData[]> {
		const params = this.buildQueryParams(options)
		const allMetrics: MetricData[] = []
		let nextCursor: string | undefined
		const limit = options?.limit ?? 100

		do {
			if (nextCursor) {
				params.set("cursor", nextCursor)
			}

			const response = await this.fetchWithRetry(
				`${this.baseUrl}/api/v2/metrics?${params.toString()}`,
			)

			const body = (await response.json()) as BetterStackApiResponse
			const metrics = parseBetterStackMetrics(body)
			allMetrics.push(...metrics)

			nextCursor = body.pagination?.next_cursor

			if (allMetrics.length >= limit) {
				break
			}
		} while (nextCursor)

		return allMetrics.slice(0, limit)
	}

	/**
	 * Live tail - stream new data by polling at regular intervals.
	 *
	 * Yields batches of new spans, logs, and metrics since the last poll.
	 * Respects the AbortSignal for clean shutdown.
	 */
	async *liveTail(
		signal?: AbortSignal,
		pollIntervalMs = 2000,
	): AsyncGenerator<{
		spans: SpanData[]
		logs: LogData[]
		metrics: MetricData[]
	}> {
		let lastPollTime = new Date(Date.now() - 5 * 60 * 1000) // Start from 5 minutes ago

		while (!signal?.aborted) {
			const now = new Date()
			const options: QueryOptions = {
				from: lastPollTime,
				to: now,
				limit: 500,
			}

			try {
				const [spans, logs, metrics] = await Promise.all([
					this.queryTraces(options).catch(() => [] as SpanData[]),
					this.queryLogs(options).catch(() => [] as LogData[]),
					this.queryMetrics(options).catch(() => [] as MetricData[]),
				])

				if (spans.length > 0 || logs.length > 0 || metrics.length > 0) {
					yield { spans, logs, metrics }
				}

				lastPollTime = now
			} catch {
				// Swallow errors during polling; will retry on next iteration
			}

			// Wait for the poll interval, but respect abort
			await new Promise<void>(resolve => {
				if (signal?.aborted) {
					resolve()
					return
				}

				const timer = setTimeout(resolve, pollIntervalMs)

				signal?.addEventListener(
					"abort",
					() => {
						clearTimeout(timer)
						resolve()
					},
					{ once: true },
				)
			})
		}
	}

	/**
	 * Build URL query parameters from QueryOptions.
	 */
	private buildQueryParams(options?: QueryOptions): URLSearchParams {
		const params = new URLSearchParams()

		if (options?.query) {
			params.set("query", options.query)
		}

		if (options?.from) {
			params.set("from", options.from.toISOString())
		}

		if (options?.to) {
			params.set("to", options.to.toISOString())
		}

		if (options?.limit) {
			params.set("limit", String(Math.min(options.limit, 500)))
		} else {
			params.set("limit", "100")
		}

		if (options?.serviceNames && options.serviceNames.length > 0) {
			params.set("service_name", options.serviceNames.join(","))
		}

		return params
	}

	/**
	 * Fetch with retry logic for transient failures and rate limiting.
	 */
	private async fetchWithRetry(url: string, retryCount = 0): Promise<Response> {
		const controller = new AbortController()
		const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

		try {
			const response = await fetch(url, {
				method: "GET",
				headers: this.headers,
				signal: controller.signal,
			})

			// Handle rate limiting
			if (response.status === 429) {
				if (retryCount >= MAX_RETRIES) {
					throw new BetterStackError(
						"Rate limited: too many requests to BetterStack API",
						429,
					)
				}

				// Use Retry-After header if available, otherwise exponential backoff
				const retryAfter = response.headers.get("Retry-After")
				const delayMs = retryAfter
					? Number.parseInt(retryAfter, 10) * 1000
					: BASE_RETRY_DELAY_MS * 2 ** retryCount

				await sleep(delayMs)
				return this.fetchWithRetry(url, retryCount + 1)
			}

			// Retry on server errors
			if (response.status >= 500 && retryCount < MAX_RETRIES) {
				const delayMs = BASE_RETRY_DELAY_MS * 2 ** retryCount
				await sleep(delayMs)
				return this.fetchWithRetry(url, retryCount + 1)
			}

			if (!response.ok) {
				const errorBody = await response.text().catch(() => "")
				throw new BetterStackError(
					`BetterStack API error: ${response.status} ${response.statusText}${errorBody ? ` - ${errorBody}` : ""}`,
					response.status,
				)
			}

			return response
		} catch (err) {
			if (err instanceof BetterStackError) throw err

			// Retry on network errors
			if (retryCount < MAX_RETRIES) {
				const delayMs = BASE_RETRY_DELAY_MS * 2 ** retryCount
				await sleep(delayMs)
				return this.fetchWithRetry(url, retryCount + 1)
			}

			const message = err instanceof Error ? err.message : "Unknown fetch error"
			throw new BetterStackError(`Network error: ${message}`, 0)
		} finally {
			clearTimeout(timeout)
		}
	}
}

/**
 * Custom error class for BetterStack API errors.
 */
export class BetterStackError extends Error {
	constructor(
		message: string,
		public readonly statusCode: number,
	) {
		super(message)
		this.name = "BetterStackError"
	}
}

/**
 * Shape of a BetterStack API response with data and pagination.
 */
interface BetterStackApiResponse {
	data?: unknown[]
	pagination?: {
		next_cursor?: string
		has_more?: boolean
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, ms))
}
