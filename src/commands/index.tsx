import { z } from "zod";
import { useEffect } from "react";
import { useApp } from "ink";
import {
	DEFAULT_GRPC_PORT,
	DEFAULT_HTTP_PORT,
	DEFAULT_HOST,
	DEFAULT_MAX_SPANS,
	DEFAULT_MAX_METRICS,
	DEFAULT_MAX_LOGS,
} from "../utils/constants.js";
import { App } from "../components/App.js";

export const description = "Start the OpenTelemetry terminal viewer";

export const options = z.object({
	grpc: z
		.number()
		.default(DEFAULT_GRPC_PORT)
		.describe("OTLP gRPC port"),
	http: z
		.number()
		.default(DEFAULT_HTTP_PORT)
		.describe("OTLP HTTP port"),
	host: z
		.string()
		.default(DEFAULT_HOST)
		.describe("Listen host"),
	maxSpans: z
		.number()
		.default(DEFAULT_MAX_SPANS)
		.describe("Max spans to retain"),
	maxMetrics: z
		.number()
		.default(DEFAULT_MAX_METRICS)
		.describe("Max metrics to retain"),
	maxLogs: z
		.number()
		.default(DEFAULT_MAX_LOGS)
		.describe("Max logs to retain"),
	betterstackToken: z
		.string()
		.optional()
		.describe("BetterStack source token for querying historical data"),
	betterstackHost: z
		.string()
		.optional()
		.describe(
			"BetterStack ingesting host (e.g. s1775045.us-east-9.betterstackdata.com)",
		),
	diagnostic: z
		.boolean()
		.default(false)
		.describe("Write all incoming telemetry to JSONL files for offline analysis"),
});

export default function DefaultCommand({
	options: opts,
}: {
	options: z.infer<typeof options>;
}) {
	const { exit } = useApp();

	useEffect(() => {
		// Graceful shutdown on SIGINT / SIGTERM
		const handleExit = () => {
			// Server cleanup will happen in App's unmount
			exit();
		};

		process.on("SIGINT", handleExit);
		process.on("SIGTERM", handleExit);

		return () => {
			process.off("SIGINT", handleExit);
			process.off("SIGTERM", handleExit);
		};
	}, [exit]);

	return (
		<App
			grpcPort={opts.grpc}
			httpPort={opts.http}
			host={opts.host}
			maxSpans={opts.maxSpans}
			maxMetrics={opts.maxMetrics}
			maxLogs={opts.maxLogs}
			betterstackToken={opts.betterstackToken}
			betterstackHost={opts.betterstackHost}
			diagnostic={opts.diagnostic}
		/>
	);
}
