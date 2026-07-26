import { createWriteStream, mkdirSync, writeFileSync, type WriteStream } from "node:fs";
import { join } from "node:path";
import type { SpanData } from "../types/spans.js";
import type { LogData } from "../types/logs.js";
import type { MetricData } from "../types/metrics.js";
import { toJsonLine } from "./serializer.js";

export interface DiagnosticWriter {
	/** Absolute path to the session output directory. */
	readonly outputDir: string;
	writeSpans(spans: SpanData[]): void;
	writeLogs(logs: LogData[]): void;
	writeMetrics(metrics: MetricData[]): void;
	close(): void;
}

export interface DiagnosticWriterConfig {
	/** Base directory for all diagnostic sessions. Defaults to `.otel-diag` in cwd. */
	baseDir?: string;
}

interface SessionStats {
	spans: number;
	logs: number;
	metrics: number;
}

const PROMPT_HINT = [
	"This directory contains raw OpenTelemetry data captured from a live session.",
	"Suggested analysis:",
	"- Check spans.jsonl for orphaned spans (parentSpanId set but parent traceId/spanId not present)",
	"- Verify context propagation: child spans should share the traceId of their parent",
	"- Look for missing semantic conventions (e.g. http.method, db.system)",
	"- Correlate logs.jsonl entries with spans via traceId/spanId",
	"- Check for error spans and whether corresponding error logs exist",
	"- Analyze latency anomalies by comparing durationMs across similar span names",
	"- In metrics.jsonl, verify serviceName is consistently set",
].join("\n");

export function createDiagnosticWriter(
	config: DiagnosticWriterConfig = {},
): DiagnosticWriter {
	const baseDir = config.baseDir ?? join(process.cwd(), ".otel-diag");
	const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
	const outputDir = join(baseDir, `session-${timestamp}`);

	mkdirSync(outputDir, { recursive: true });

	const streams: Record<string, WriteStream> = {
		spans: createWriteStream(join(outputDir, "spans.jsonl"), { flags: "a" }),
		logs: createWriteStream(join(outputDir, "logs.jsonl"), { flags: "a" }),
		metrics: createWriteStream(join(outputDir, "metrics.jsonl"), { flags: "a" }),
	};

	const stats: SessionStats = { spans: 0, logs: 0, metrics: 0 };
	const startedAt = new Date().toISOString();

	// Write initial session.json
	const sessionMeta = {
		startedAt,
		endedAt: null as string | null,
		promptHint: PROMPT_HINT,
		stats: { ...stats },
	};
	writeFileSync(join(outputDir, "session.json"), JSON.stringify(sessionMeta, null, 2) + "\n");

	return {
		outputDir,

		writeSpans(spans: SpanData[]) {
			for (const span of spans) {
				streams.spans.write(toJsonLine(span) + "\n");
				stats.spans++;
			}
		},

		writeLogs(logs: LogData[]) {
			for (const log of logs) {
				streams.logs.write(toJsonLine(log) + "\n");
				stats.logs++;
			}
		},

		writeMetrics(metrics: MetricData[]) {
			for (const metric of metrics) {
				streams.metrics.write(toJsonLine(metric) + "\n");
				stats.metrics++;
			}
		},

		close() {
			for (const stream of Object.values(streams)) {
				stream.end();
			}

			// Update session.json with final stats
			const finalMeta = {
				startedAt,
				endedAt: new Date().toISOString(),
				promptHint: PROMPT_HINT,
				stats: { ...stats },
			};
			writeFileSync(join(outputDir, "session.json"), JSON.stringify(finalMeta, null, 2) + "\n");
		},
	};
}
