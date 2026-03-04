/**
 * gRPC OTLP receiver.
 *
 * Registers handlers for the three OTLP collector services
 * (TraceService, MetricsService, LogsService) using @grpc/grpc-js.
 *
 * Protobuf decoding is performed with the programmatic protobufjs
 * definitions from ./proto.ts so no .proto files need to be shipped.
 */
import * as grpc from "@grpc/grpc-js";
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

export interface GrpcServerConfig {
	port: number;
	host: string;
	onSpans: (spans: SpanData[]) => void;
	onMetrics: (metrics: MetricData[]) => void;
	onLogs: (logs: LogData[]) => void;
}

// ---------------------------------------------------------------------------
// Service paths
// ---------------------------------------------------------------------------

const TRACE_SERVICE_PATH =
	"/opentelemetry.proto.collector.trace.v1.TraceService/Export";
const METRICS_SERVICE_PATH =
	"/opentelemetry.proto.collector.metrics.v1.MetricsService/Export";
const LOGS_SERVICE_PATH =
	"/opentelemetry.proto.collector.logs.v1.LogsService/Export";

// ---------------------------------------------------------------------------
// Handler factory
// ---------------------------------------------------------------------------

type UnaryHandler = grpc.handleUnaryCall<Buffer, Buffer>;

function createTraceHandler(
	onSpans: (spans: SpanData[]) => void,
): UnaryHandler {
	return (
		call: grpc.ServerUnaryCall<Buffer, Buffer>,
		callback: grpc.sendUnaryData<Buffer>,
	) => {
		try {
			const decoded = ExportTraceServiceRequest.decode(
				call.request as unknown as Uint8Array,
			);
			const raw = ExportTraceServiceRequest.toObject(decoded, {
				longs: String,
				bytes: Buffer,
				defaults: true,
			});
			const spans = parseTraceData(raw as Record<string, unknown>);
			if (spans.length > 0) {
				onSpans(spans);
			}
			const responseMsg = ExportTraceServiceResponse.create({});
			const responseBytes = ExportTraceServiceResponse.encode(
				responseMsg,
			).finish();
			callback(null, Buffer.from(responseBytes) as unknown as Buffer);
		} catch (err) {
			callback({
				code: grpc.status.INTERNAL,
				message:
					err instanceof Error
						? err.message
						: "Failed to process trace export",
			});
		}
	};
}

function createMetricsHandler(
	onMetrics: (metrics: MetricData[]) => void,
): UnaryHandler {
	return (
		call: grpc.ServerUnaryCall<Buffer, Buffer>,
		callback: grpc.sendUnaryData<Buffer>,
	) => {
		try {
			const decoded = ExportMetricsServiceRequest.decode(
				call.request as unknown as Uint8Array,
			);
			const raw = ExportMetricsServiceRequest.toObject(decoded, {
				longs: String,
				bytes: Buffer,
				defaults: true,
			});
			const metrics = parseMetricData(raw as Record<string, unknown>);
			if (metrics.length > 0) {
				onMetrics(metrics);
			}
			const responseMsg = ExportMetricsServiceResponse.create({});
			const responseBytes = ExportMetricsServiceResponse.encode(
				responseMsg,
			).finish();
			callback(null, Buffer.from(responseBytes) as unknown as Buffer);
		} catch (err) {
			callback({
				code: grpc.status.INTERNAL,
				message:
					err instanceof Error
						? err.message
						: "Failed to process metrics export",
			});
		}
	};
}

function createLogsHandler(
	onLogs: (logs: LogData[]) => void,
): UnaryHandler {
	return (
		call: grpc.ServerUnaryCall<Buffer, Buffer>,
		callback: grpc.sendUnaryData<Buffer>,
	) => {
		try {
			const decoded = ExportLogsServiceRequest.decode(
				call.request as unknown as Uint8Array,
			);
			const raw = ExportLogsServiceRequest.toObject(decoded, {
				longs: String,
				bytes: Buffer,
				defaults: true,
			});
			const logs = parseLogData(raw as Record<string, unknown>);
			if (logs.length > 0) {
				onLogs(logs);
			}
			const responseMsg = ExportLogsServiceResponse.create({});
			const responseBytes = ExportLogsServiceResponse.encode(
				responseMsg,
			).finish();
			callback(null, Buffer.from(responseBytes) as unknown as Buffer);
		} catch (err) {
			callback({
				code: grpc.status.INTERNAL,
				message:
					err instanceof Error
						? err.message
						: "Failed to process logs export",
			});
		}
	};
}

// ---------------------------------------------------------------------------
// Serialization helpers for grpc-js register()
// ---------------------------------------------------------------------------

/** Identity deserializer — the raw bytes arrive as Buffer. */
function deserialize(buffer: Buffer): Buffer {
	return buffer;
}

/** Identity serializer — we already have encoded bytes. */
function serialize(value: Buffer): Buffer {
	return value;
}

// ---------------------------------------------------------------------------
// Service definition (needed for addService approach)
// ---------------------------------------------------------------------------

function makeServiceDefinition(
	path: string,
): grpc.ServiceDefinition<grpc.UntypedServiceImplementation> {
	return {
		Export: {
			path,
			requestStream: false,
			responseStream: false,
			requestSerialize: serialize,
			requestDeserialize: deserialize,
			responseSerialize: serialize,
			responseDeserialize: deserialize,
		},
	};
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function createGrpcServer(config: GrpcServerConfig): {
	start(): Promise<void>;
	stop(): Promise<void>;
} {
	const server = new grpc.Server({
		// Allow large messages — OTLP batches can be substantial
		"grpc.max_receive_message_length": 64 * 1024 * 1024,
		"grpc.max_send_message_length": 64 * 1024 * 1024,
	});

	// Register each OTLP service
	server.addService(makeServiceDefinition(TRACE_SERVICE_PATH), {
		Export: createTraceHandler(config.onSpans),
	});
	server.addService(makeServiceDefinition(METRICS_SERVICE_PATH), {
		Export: createMetricsHandler(config.onMetrics),
	});
	server.addService(makeServiceDefinition(LOGS_SERVICE_PATH), {
		Export: createLogsHandler(config.onLogs),
	});

	return {
		start(): Promise<void> {
			return new Promise<void>((resolve, reject) => {
				server.bindAsync(
					`${config.host}:${config.port}`,
					grpc.ServerCredentials.createInsecure(),
					(err) => {
						if (err) {
							reject(
								new Error(
									`Failed to bind gRPC server on ${config.host}:${config.port}: ${err.message}`,
								),
							);
							return;
						}
						resolve();
					},
				);
			});
		},

		stop(): Promise<void> {
			return new Promise<void>((resolve) => {
				server.tryShutdown((err) => {
					if (err) {
						// Force shutdown if graceful fails
						server.forceShutdown();
					}
					resolve();
				});
			});
		},
	};
}
