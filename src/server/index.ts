/**
 * OTLP server lifecycle manager.
 *
 * Creates and coordinates both the gRPC (port 4317) and HTTP (port 4318)
 * OTLP receivers. Telemetry data received on either transport is parsed
 * into normalised types and forwarded to the provided callbacks.
 */
import type { SpanData } from "../types/index.js";
import type { MetricData } from "../types/index.js";
import type { LogData } from "../types/index.js";
import { createGrpcServer } from "./grpc.js";
import { createHttpServer } from "./http.js";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface ServerConfig {
	/** Port for gRPC OTLP receiver (default 4317) */
	grpcPort: number;
	/** Port for HTTP OTLP receiver (default 4318) */
	httpPort: number;
	/** Host / bind address (default "0.0.0.0") */
	host: string;
	/** Called when span data is received */
	onSpans: (spans: SpanData[]) => void;
	/** Called when metric data is received */
	onMetrics: (metrics: MetricData[]) => void;
	/** Called when log data is received */
	onLogs: (logs: LogData[]) => void;
}

export interface OtlpServer {
	/** Start both gRPC and HTTP servers */
	start(): Promise<void>;
	/** Gracefully stop both servers */
	stop(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createOtlpServer(config: ServerConfig): OtlpServer {
	const grpcServer = createGrpcServer({
		port: config.grpcPort,
		host: config.host,
		onSpans: config.onSpans,
		onMetrics: config.onMetrics,
		onLogs: config.onLogs,
	});

	const httpServer = createHttpServer({
		port: config.httpPort,
		host: config.host,
		onSpans: config.onSpans,
		onMetrics: config.onMetrics,
		onLogs: config.onLogs,
	});

	let running = false;

	return {
		async start(): Promise<void> {
			if (running) {
				throw new Error("OTLP server is already running");
			}

			// Start both servers concurrently
			await Promise.all([grpcServer.start(), httpServer.start()]);

			running = true;
		},

		async stop(): Promise<void> {
			if (!running) {
				return;
			}

			// Stop both servers concurrently; don't let one failure
			// prevent the other from shutting down.
			const results = await Promise.allSettled([
				grpcServer.stop(),
				httpServer.stop(),
			]);

			running = false;

			// If either failed, report the first error
			for (const result of results) {
				if (result.status === "rejected") {
					throw result.reason instanceof Error
						? result.reason
						: new Error(String(result.reason));
				}
			}
		},
	};
}
