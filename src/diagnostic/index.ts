export { diagnosticReplacer, toJsonLine } from "./serializer.js";
export {
	type DiagnosticWriter,
	type DiagnosticWriterConfig,
	createDiagnosticWriter,
} from "./writer.js";

import type { SpanData } from "../types/spans.js";
import type { LogData } from "../types/logs.js";
import type { MetricData } from "../types/metrics.js";
import type { DiagnosticWriter } from "./writer.js";

interface OtelCallbacks {
	onSpans: (spans: SpanData[]) => void;
	onMetrics: (metrics: MetricData[]) => void;
	onLogs: (logs: LogData[]) => void;
}

/**
 * Wraps OTLP callbacks so each batch is written to the diagnostic JSONL files
 * before being forwarded to the original handler (the store).
 */
export function wrapCallbacksForDiagnostic(
	writer: DiagnosticWriter,
	callbacks: OtelCallbacks,
): OtelCallbacks {
	return {
		onSpans(spans) {
			writer.writeSpans(spans);
			callbacks.onSpans(spans);
		},
		onMetrics(metrics) {
			writer.writeMetrics(metrics);
			callbacks.onMetrics(metrics);
		},
		onLogs(logs) {
			writer.writeLogs(logs);
			callbacks.onLogs(logs);
		},
	};
}
