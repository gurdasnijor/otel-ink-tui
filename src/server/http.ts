/**
 * HTTP OTLP receiver using Express.
 *
 * Exposes the standard OTLP HTTP endpoints:
 *   POST /v1/traces
 *   POST /v1/metrics
 *   POST /v1/logs
 *
 * Accepts both `application/json` and `application/x-protobuf` content
 * types. Returns the corresponding ExportXxxServiceResponse.
 *
 * Includes CORS support for browser-based OpenTelemetry exporters.
 */
import express from "express";
import type { Request, Response, NextFunction } from "express";
import type { Server } from "node:http";
import {
	ExportLogsServiceRequest,
	ExportLogsServiceResponse,
	ExportMetricsServiceRequest,
	ExportMetricsServiceResponse,
	ExportTraceServiceRequest,
	ExportTraceServiceResponse,
} from "./proto.js";
import { parseLogData, parseMetricData, parseTraceData } from "./parser.js";
import type { SpanData } from "../types/index.js";
import type { MetricData } from "../types/index.js";
import type { LogData } from "../types/index.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface HttpServerConfig {
	port: number;
	host: string;
	onSpans: (spans: SpanData[]) => void;
	onMetrics: (metrics: MetricData[]) => void;
	onLogs: (logs: LogData[]) => void;
}

// ---------------------------------------------------------------------------
// Content-type constants
// ---------------------------------------------------------------------------

const CONTENT_TYPE_JSON = "application/json";
const CONTENT_TYPE_PROTOBUF = "application/x-protobuf";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Determine whether the request body is protobuf based on Content-Type.
 */
function isProtobuf(req: Request): boolean {
	const ct = req.headers["content-type"] ?? "";
	return ct.includes("protobuf");
}

/**
 * Decode the request body according to content type.
 * Returns a plain object ready for the parser.
 */
function decodeBody(
	req: Request,
	protoType: typeof ExportTraceServiceRequest,
): Record<string, unknown> {
	if (isProtobuf(req)) {
		const buf = req.body as Buffer;
		const decoded = protoType.decode(buf);
		return protoType.toObject(decoded, {
			longs: String,
			bytes: Buffer,
			defaults: true,
		}) as Record<string, unknown>;
	}
	// JSON — Express has already parsed it if JSON middleware is set up,
	// but the body might still be a Buffer if raw middleware was used.
	if (Buffer.isBuffer(req.body)) {
		return JSON.parse(req.body.toString("utf-8")) as Record<
			string,
			unknown
		>;
	}
	return req.body as Record<string, unknown>;
}

/**
 * Encode a response message according to the client's Accept header.
 */
function encodeResponse(
	req: Request,
	res: Response,
	protoType: typeof ExportTraceServiceResponse,
): void {
	const accept = req.headers.accept ?? "";
	const msg = protoType.create({});

	if (accept.includes("protobuf")) {
		const bytes = protoType.encode(msg).finish();
		res.set("Content-Type", CONTENT_TYPE_PROTOBUF);
		res.send(Buffer.from(bytes));
	} else {
		res.set("Content-Type", CONTENT_TYPE_JSON);
		res.json(protoType.toObject(msg, { defaults: true }));
	}
}

// ---------------------------------------------------------------------------
// CORS middleware
// ---------------------------------------------------------------------------

function corsMiddleware(
	req: Request,
	res: Response,
	next: NextFunction,
): void {
	res.set("Access-Control-Allow-Origin", "*");
	res.set(
		"Access-Control-Allow-Methods",
		"POST, OPTIONS",
	);
	res.set(
		"Access-Control-Allow-Headers",
		"Content-Type, Accept, X-Requested-With, Authorization",
	);
	res.set("Access-Control-Max-Age", "86400");

	if (req.method === "OPTIONS") {
		res.status(204).end();
		return;
	}

	next();
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function createHttpServer(config: HttpServerConfig): {
	start(): Promise<void>;
	stop(): Promise<void>;
} {
	const app = express();
	let server: Server | null = null;

	// ---------------------------------------------------------------------------
	// Middleware
	// ---------------------------------------------------------------------------

	app.use(corsMiddleware);

	// Parse JSON bodies
	app.use(
		express.json({
			type: [CONTENT_TYPE_JSON, "application/json; charset=utf-8"],
			limit: "64mb",
		}),
	);

	// Parse raw protobuf bodies
	app.use(
		express.raw({
			type: [CONTENT_TYPE_PROTOBUF],
			limit: "64mb",
		}),
	);

	// ---------------------------------------------------------------------------
	// Routes
	// ---------------------------------------------------------------------------

	app.post("/v1/traces", (req: Request, res: Response) => {
		try {
			const raw = decodeBody(req, ExportTraceServiceRequest);
			const spans = parseTraceData(raw);
			if (spans.length > 0) {
				config.onSpans(spans);
			}
			encodeResponse(req, res, ExportTraceServiceResponse);
		} catch (err) {
			res.status(400).json({
				error:
					err instanceof Error
						? err.message
						: "Failed to process trace export",
			});
		}
	});

	app.post("/v1/metrics", (req: Request, res: Response) => {
		try {
			const raw = decodeBody(req, ExportMetricsServiceRequest);
			const metrics = parseMetricData(raw);
			if (metrics.length > 0) {
				config.onMetrics(metrics);
			}
			encodeResponse(req, res, ExportMetricsServiceResponse);
		} catch (err) {
			res.status(400).json({
				error:
					err instanceof Error
						? err.message
						: "Failed to process metrics export",
			});
		}
	});

	app.post("/v1/logs", (req: Request, res: Response) => {
		try {
			const raw = decodeBody(req, ExportLogsServiceRequest);
			const logs = parseLogData(raw);
			if (logs.length > 0) {
				config.onLogs(logs);
			}
			encodeResponse(req, res, ExportLogsServiceResponse);
		} catch (err) {
			res.status(400).json({
				error:
					err instanceof Error
						? err.message
						: "Failed to process logs export",
			});
		}
	});

	// Health check
	app.get("/health", (_req: Request, res: Response) => {
		res.json({ status: "ok" });
	});

	// ---------------------------------------------------------------------------
	// Lifecycle
	// ---------------------------------------------------------------------------

	return {
		start(): Promise<void> {
			return new Promise<void>((resolve, reject) => {
				try {
					server = app.listen(config.port, config.host, () => {
						resolve();
					});

					server.on("error", (err: Error) => {
						reject(
							new Error(
								`Failed to start HTTP server on ${config.host}:${config.port}: ${err.message}`,
							),
						);
					});
				} catch (err) {
					reject(
						err instanceof Error
							? err
							: new Error("Failed to start HTTP server"),
					);
				}
			});
		},

		stop(): Promise<void> {
			return new Promise<void>((resolve, reject) => {
				if (!server) {
					resolve();
					return;
				}
				server.close((err) => {
					if (err) {
						reject(err);
					} else {
						server = null;
						resolve();
					}
				});
			});
		},
	};
}
