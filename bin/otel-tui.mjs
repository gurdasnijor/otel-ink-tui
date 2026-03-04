#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(__dirname, "..");
const tsx = join(pkgRoot, "node_modules", ".bin", "tsx");
const tsconfig = join(pkgRoot, "tsconfig.json");
const entry = join(pkgRoot, "src", "cli.ts");

try {
	execFileSync(tsx, ["--tsconfig", tsconfig, entry, ...process.argv.slice(2)], {
		stdio: "inherit",
	});
} catch (err) {
	process.exit(err.status ?? 1);
}
