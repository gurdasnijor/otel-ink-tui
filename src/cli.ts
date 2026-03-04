import Pastel from "pastel";

const app = new Pastel({
	importMeta: import.meta,
	name: "otel-tui",
	description: "OpenTelemetry terminal viewer",
	version: "0.1.0",
});

await app.run();
