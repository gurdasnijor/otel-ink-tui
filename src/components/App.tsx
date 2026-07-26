import { useEffect, useRef, useState } from "react";
import { Box, Text, useApp, useInput } from "ink";
import { useOtelStore, otelStore } from "../store/index.js";
import { createOtlpServer, type OtlpServer } from "../server/index.js";
import { connectBetterStack } from "../betterstack/index.js";
import {
	createDiagnosticWriter,
	wrapCallbacksForDiagnostic,
	type DiagnosticWriter,
} from "../diagnostic/index.js";
import { FullScreen } from "./shared/FullScreen.js";
import { TabBar } from "./shared/TabBar.js";
import { CommandBar } from "./shared/CommandBar.js";
import { TracesPage } from "./traces/index.js";
import { TimelinePage } from "./timeline/index.js";
import { LogsPage } from "./logs/index.js";
import { MetricsPage } from "./metrics/index.js";
import { TopologyPage } from "./topology/index.js";

export interface AppProps {
	grpcPort: number;
	httpPort: number;
	host: string;
	maxSpans: number;
	maxMetrics: number;
	maxLogs: number;
	betterstackToken?: string;
	betterstackHost?: string;
	diagnostic?: boolean;
}

/**
 * Root component for the OpenTelemetry TUI.
 *
 * Wraps everything in a fullscreen alternate buffer, renders the tab bar
 * at top, the active page in the middle, and the command bar at the bottom.
 *
 * Global keyboard handling:
 *   Tab       - next page
 *   Shift+Tab - previous page
 *   Escape    - close timeline if open
 *   q / Ctrl+C - quit
 */
export function App(props: AppProps) {
	const { exit } = useApp();
	const [showBanner, setShowBanner] = useState(true);
	const [diagnosticDir, setDiagnosticDir] = useState<string | null>(null);
	const serverRef = useRef<OtlpServer | null>(null);
	const writerRef = useRef<DiagnosticWriter | null>(null);
	const bsStopRef = useRef<(() => void) | null>(null);

	const activePage = useOtelStore((s) => s.activePage);
	const timelineOpen = useOtelStore((s) => s.timelineOpen);
	const nextPage = useOtelStore((s) => s.nextPage);
	const prevPage = useOtelStore((s) => s.prevPage);
	const closeTimeline = useOtelStore((s) => s.closeTimeline);
	const setLimits = useOtelStore((s) => s.setLimits);

	// Configure store limits on mount
	useEffect(() => {
		setLimits(props.maxSpans, props.maxLogs, props.maxMetrics);
	}, [props.maxSpans, props.maxLogs, props.maxMetrics, setLimits]);

	// Show startup banner briefly
	useEffect(() => {
		const timer = setTimeout(() => {
			setShowBanner(false);
		}, 2000);
		return () => clearTimeout(timer);
	}, []);

	// Start/stop OTLP server on mount/unmount
	useEffect(() => {
		const store = otelStore.getState();
		let callbacks = {
			onSpans: store.addSpans,
			onMetrics: store.addMetrics,
			onLogs: store.addLogs,
		};

		if (props.diagnostic) {
			try {
				const writer = createDiagnosticWriter();
				writerRef.current = writer;
				setDiagnosticDir(writer.outputDir);
				callbacks = wrapCallbacksForDiagnostic(writer, callbacks);
			} catch (err) {
				// eslint-disable-next-line no-console
				console.error("Failed to create diagnostic writer:", err);
			}
		}

		const server = createOtlpServer({
			grpcPort: props.grpcPort,
			httpPort: props.httpPort,
			host: props.host,
			...callbacks,
		});

		serverRef.current = server;
		server.start().catch((err) => {
			// eslint-disable-next-line no-console
			console.error("Failed to start OTLP server:", err);
		});

		return () => {
			server.stop().catch(() => {});
			serverRef.current = null;
			writerRef.current?.close();
			writerRef.current = null;
		};
	}, [props.grpcPort, props.httpPort, props.host, props.diagnostic]);

	// Connect BetterStack if token provided
	useEffect(() => {
		if (!props.betterstackToken) return;

		const store = otelStore.getState();
		connectBetterStack(
			{
				sourceToken: props.betterstackToken,
				host: props.betterstackHost ?? "s1775045.us-east-9.betterstackdata.com",
			},
			store,
		).then((conn) => {
			bsStopRef.current = conn.stop;
		}).catch(() => {});

		return () => {
			bsStopRef.current?.();
			bsStopRef.current = null;
		};
	}, [props.betterstackToken, props.betterstackHost]);

	// Global keyboard handling
	useInput((input, key) => {
		if (key.tab && !key.shift) {
			nextPage();
		} else if (key.tab && key.shift) {
			prevPage();
		} else if (key.escape && timelineOpen) {
			closeTimeline();
		} else if (input === "q" && !key.ctrl && !key.meta) {
			exit();
		}
	});

	// Determine which page to render
	const renderPage = () => {
		if (timelineOpen) {
			return <TimelinePage />;
		}

		switch (activePage) {
			case "traces":
				return <TracesPage />;
			case "metrics":
				return <MetricsPage />;
			case "logs":
				return <LogsPage />;
			case "topology":
				return <TopologyPage />;
			default:
				return <TracesPage />;
		}
	};

	// Command bar entries depend on current page
	const commands = getCommandsForPage(activePage, timelineOpen);

	return (
		<FullScreen>
			{/* Startup banner overlay */}
			{showBanner && (
				<Box
					position="absolute"
					width="100%"
					height="100%"
					justifyContent="center"
					alignItems="center"
				>
					<Box
						borderStyle="round"
						borderColor="#5DADE2"
						paddingX={3}
						paddingY={1}
						flexDirection="column"
						alignItems="center"
					>
						<Text bold color="#5DADE2">
							otel-tui
						</Text>
						<Text dimColor>
							listening on gRPC:{props.grpcPort}, HTTP:
							{props.httpPort}
						</Text>
						{diagnosticDir && (
							<Text color="yellow">
								diagnostic: {diagnosticDir}
							</Text>
						)}
					</Box>
				</Box>
			)}

			{/* Tab navigation */}
			<TabBar />

			{/* Active page content */}
			<Box flexGrow={1} flexDirection="column" overflow="hidden">
				{renderPage()}
			</Box>

			{/* Bottom command bar */}
			<CommandBar commands={commands} />
		</FullScreen>
	);
}

/**
 * Return the command bar entries appropriate for the current page.
 */
function getCommandsForPage(
	page: string,
	timelineOpen: boolean,
): Array<{ key: string; label: string }> {
	const common = [
		{ key: "Tab", label: "next tab" },
		{ key: "q", label: "quit" },
	];

	if (timelineOpen) {
		return [
			{ key: "Esc", label: "close" },
			{ key: "j/k", label: "navigate" },
			{ key: "/", label: "filter" },
			...common,
		];
	}

	switch (page) {
		case "traces":
			return [
				{ key: "/", label: "filter" },
				{ key: "^S", label: "sort" },
				{ key: "Enter", label: "timeline" },
				{ key: "j/k", label: "navigate" },
				...common,
			];
		case "metrics":
			return [
				{ key: "/", label: "filter" },
				{ key: "j/k", label: "navigate" },
				{ key: "Enter", label: "detail" },
				...common,
			];
		case "logs":
			return [
				{ key: "/", label: "filter" },
				{ key: "j/k", label: "navigate" },
				{ key: "Enter", label: "detail" },
				...common,
			];
		case "topology":
			return [
				{ key: "j/k", label: "navigate" },
				...common,
			];
		default:
			return common;
	}
}
