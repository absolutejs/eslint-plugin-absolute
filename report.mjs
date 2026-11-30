#!/usr/bin/env node
import console from "node:console";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import process from "node:process";

// Resolve ESLint and its plugins from the project, including when the reporter
// is supplied by Studio or installed in a different workspace.
const projectRequire = createRequire(join(process.cwd(), "package.json"));

/* ABSOLUTE_ESLINT_REPORT_CACHE names a directory for ESLint's result cache, so
 * a check after a one-line change re-lints that file and reads the rest (5.4 s
 * to 1.2 s on a 355-file app). The cache is keyed by ESLint's version, the
 * manifest, the lockfile and the config: ESLint's own key covers the config
 * object but not the plugin code behind it, so an upgrade starts a new cache.
 * A config with type-aware rules is never cached: a file's findings can then
 * depend on files that didn't change. */
const CONFIG_FILES = [
	"eslint.config.js",
	"eslint.config.mjs",
	"eslint.config.cjs",
	"eslint.config.ts",
	"eslint.config.mts",
	"eslint.config.cts"
];
const KEY_FILES = [
	"package.json",
	"bun.lock",
	"bun.lockb",
	"package-lock.json",
	"pnpm-lock.yaml",
	"yarn.lock",
	...CONFIG_FILES
];
const SAMPLE_FILES = ["index.ts", "index.tsx", "src/index.ts", "src/index.tsx"];

const typeAware = async (eslint) => {
	const configs = await Promise.all(
		SAMPLE_FILES.map((file) =>
			eslint.calculateConfigForFile(file).catch(() => undefined)
		)
	);

	return configs.some((config) => {
		const options = config?.languageOptions?.parserOptions;

		return Boolean(
			options?.project || options?.projectService || options?.programs
		);
	});
};

const cacheOptions = (ESLint) => {
	const directory = process.env.ABSOLUTE_ESLINT_REPORT_CACHE;
	if (!directory) return {};
	const key = createHash("sha256").update(ESLint.version);
	for (const file of KEY_FILES)
		if (existsSync(file))
			key.update(`\0${file}\0`).update(readFileSync(file));

	return {
		cache: true,
		cacheLocation: join(
			directory,
			`eslint-${key.digest("hex").slice(0, 16)}.json`
		),
		cacheStrategy: "content"
	};
};

try {
	const { ESLint } = projectRequire("eslint");
	const cached = cacheOptions(ESLint);
	const eslint =
		cached.cache && !(await typeAware(new ESLint()))
			? new ESLint(cached)
			: new ESLint();
	const reports = await eslint.lintFiles(["."]);
	const results = reports.map(({ filePath, messages }) => ({
		file: relative(process.cwd(), filePath),
		messages: messages.map(
			({ ruleId, message, line, column, severity }) => ({
				column,
				line,
				message,
				ruleId,
				severity
			})
		)
	}));
	console.log(JSON.stringify(results));
	if (reports.some((report) => report.errorCount > 0)) process.exitCode = 1;
} catch (cause) {
	console.error(cause);
	process.exitCode = 2;
}
