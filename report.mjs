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
 * A config with type-aware rules, or with rules that read other files (an
 * import cycle can appear in an unchanged file when another one changes), is
 * never cached: a file's findings can then depend on files that didn't
 * change. */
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
/* A config without `files` applies only to JavaScript, so it is asked about
 * JavaScript too. */
const SAMPLE_FILES = [
	"index.ts",
	"index.tsx",
	"index.js",
	"index.mjs",
	"src/index.ts",
	"src/index.tsx",
	"src/index.js"
];

/* Rules whose findings in a file depend on other files. */
const enabled = (entry) => {
	const level = Array.isArray(entry) ? entry[0] : entry;

	return level !== 0 && level !== "off" && level !== undefined;
};
const readsOtherFiles = (rules = {}) =>
	Object.entries(rules).some(
		([name, entry]) =>
			enabled(entry) &&
			(name.endsWith("/no-cycle") ||
				(name.endsWith("/no-unused-modules") &&
					Array.isArray(entry) &&
					entry[1]?.unusedExports === true))
	);

const dependsOnOtherFiles = async (eslint) => {
	const configs = await Promise.all(
		SAMPLE_FILES.map((file) =>
			eslint.calculateConfigForFile(file).catch(() => undefined)
		)
	);

	return configs.some((config) => {
		const options = config?.languageOptions?.parserOptions;

		return Boolean(
			options?.project ||
			options?.projectService ||
			options?.programs ||
			readsOtherFiles(config?.rules)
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

/* ABSOLUTE_ESLINT_REPORT_FILES, a JSON array of project-relative paths,
 * limits the report to those files: Studio lints what an edit wrote, not the
 * whole project, and a config with type-aware rules (never cached) then pays
 * for those files' types instead of every file's (24 s per check on a
 * 30-page app, 2026-12-03). Files the config ignores or doesn't cover, and
 * files that no longer exist, are skipped. */
const requestedFiles = () => {
	const raw = process.env.ABSOLUTE_ESLINT_REPORT_FILES;
	if (!raw) return null;
	const parsed = JSON.parse(raw);
	if (
		!Array.isArray(parsed) ||
		!parsed.every((file) => typeof file === "string")
	)
		throw new Error(
			"ABSOLUTE_ESLINT_REPORT_FILES must be a JSON array of paths."
		);

	return parsed.filter((file) => existsSync(file));
};

try {
	const { ESLint } = projectRequire("eslint");
	const cached = cacheOptions(ESLint);
	const files = requestedFiles();
	const scope =
		files === null ? {} : { errorOnUnmatchedPattern: false, warnIgnored: false };
	const eslint =
		cached.cache && !(await dependsOnOtherFiles(new ESLint()))
			? new ESLint({ ...cached, ...scope })
			: new ESLint(scope);
	const targets = files ?? ["."];
	const reports = targets.length === 0 ? [] : await eslint.lintFiles(targets);
	/* A finding's automatic fix ({range, text}, character offsets into the
	 * file as linted) rides along, so a caller can apply the fixes on lines
	 * it wrote without rewriting anyone else's. */
	const results = reports.map(({ filePath, messages }) => ({
		file: relative(process.cwd(), filePath),
		messages: messages.map(
			({ ruleId, message, line, column, severity, fix }) => ({
				column,
				...(fix ? { fix: { range: fix.range, text: fix.text } } : {}),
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
