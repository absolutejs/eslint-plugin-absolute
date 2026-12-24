#!/usr/bin/env node
import { Buffer } from "node:buffer";
import console from "node:console";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { performance } from "node:perf_hooks";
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
const rulesReadingOtherFiles = (rules = {}) =>
	Object.entries(rules)
		.filter(
			([name, entry]) =>
				enabled(entry) &&
				(name.endsWith("/no-cycle") ||
					(name.endsWith("/no-unused-modules") &&
						Array.isArray(entry) &&
						entry[1]?.unusedExports === true))
		)
		.map(([name]) => name);

const sampleConfigs = (eslint) =>
	Promise.all(
		SAMPLE_FILES.map((file) =>
			eslint.calculateConfigForFile(file).catch(() => undefined)
		)
	);

const dependsOnOtherFiles = async (eslint) => {
	const configs = await sampleConfigs(eslint);

	return configs.some((config) => {
		const options = config?.languageOptions?.parserOptions;

		return Boolean(
			options?.project ||
			options?.projectService ||
			options?.programs ||
			rulesReadingOtherFiles(config?.rules).length > 0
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

/* ABSOLUTE_ESLINT_REPORT_TIMINGS=1 adds one line to stderr that says where
 * the time went, so a host can name the rule that makes a project's lint slow:
 * {"absoluteLintTimings": {"files", "totalMs", "parseMs", "rules": {id: ms},
 * "keepsCaches": [ids]}}. keepsCaches are rules that hold on to other files'
 * contents, so a lint process can't be kept running between checks and each
 * check pays for a cold start (absolute/no-cycle re-reads what changed). A
 * file ESLint answered from its cache has no timings. stdout never changes. */
const wantsTimings = process.env.ABSOLUTE_ESLINT_REPORT_TIMINGS === "1";
const withStats = (ESLint, options) => {
	if (!wantsTimings) return new ESLint(options);
	try {
		return new ESLint({ ...options, stats: true });
	} catch {
		/* ESLint before 9 has no stats option: the total is still reported. */
		return new ESLint(options);
	}
};
const reportTimings = async (eslint, reports, startedAt) => {
	const rules = new Map();
	let parseMs = 0;
	for (const pass of reports.flatMap(
		(report) => report.stats?.times?.passes ?? []
	)) {
		parseMs += pass.parse?.total ?? 0;
		for (const [rule, { total }] of Object.entries(pass.rules ?? {}))
			rules.set(rule, (rules.get(rule) ?? 0) + total);
	}
	const configs = await sampleConfigs(eslint);
	const keepsCaches = new Set(
		configs
			.flatMap((config) => rulesReadingOtherFiles(config?.rules))
			.filter((rule) => rule !== "absolute/no-cycle")
	);
	console.error(
		JSON.stringify({
			absoluteLintTimings: {
				files: reports.length,
				keepsCaches: [...keepsCaches],
				parseMs: Math.round(parseMs),
				rules: Object.fromEntries(
					[...rules].map(([rule, spent]) => [rule, Math.round(spent)])
				),
				totalMs: Math.round(performance.now() - startedAt)
			}
		})
	);
};

/* ABSOLUTE_ESLINT_REPORT_MAX_BYTES keeps stdout within what the host reads.
 * A report cut off part-way is no report at all: a 1,038-file app's 6,645
 * findings came to 1.7 MB, half of it fixes, and its host showed none of
 * them (2026-12-24). Past the limit the fixes go first; if that isn't enough,
 * errors are kept before warnings and one line on stderr says how many were
 * left out: {"absoluteLintOmitted": {"errors", "warnings"}}. The exit code
 * still counts everything. */
const maxBytes =
	Number(process.env.ABSOLUTE_ESLINT_REPORT_MAX_BYTES) || Infinity;
const ERROR = 2;
const bytesOf = (value) => Buffer.byteLength(JSON.stringify(value));
const complete = (results) => ({
	omitted: { errors: 0, warnings: 0 },
	results
});
const fitReport = (results) => {
	if (bytesOf(results) <= maxBytes) return complete(results);
	const plain = results.map(({ file, messages }) => ({
		file,
		messages: messages.map(
			({ column, line, message, ruleId, severity }) => ({
				column,
				line,
				message,
				ruleId,
				severity
			})
		)
	}));
	if (bytesOf(plain) <= maxBytes) return complete(plain);
	let left =
		maxBytes - bytesOf(plain.map(({ file }) => ({ file, messages: [] })));
	const all = plain.flatMap(({ messages }) => messages);
	const ordered = [
		...all.filter(({ severity }) => severity === ERROR),
		...all.filter(({ severity }) => severity !== ERROR)
	];
	const kept = new Set();
	for (const message of ordered) {
		left -= bytesOf(message) + 1;
		if (left < 0) break;
		kept.add(message);
	}
	const omitted = all.filter((message) => !kept.has(message));
	const errors = omitted.filter(({ severity }) => severity === ERROR).length;

	return {
		omitted: { errors, warnings: omitted.length - errors },
		results: plain.map(({ file, messages }) => ({
			file,
			messages: messages.filter((message) => kept.has(message))
		}))
	};
};

try {
	const startedAt = performance.now();
	const { ESLint } = projectRequire("eslint");
	const cached = cacheOptions(ESLint);
	const files = requestedFiles();
	const scope =
		files === null
			? {}
			: { errorOnUnmatchedPattern: false, warnIgnored: false };
	const eslint =
		cached.cache && !(await dependsOnOtherFiles(new ESLint()))
			? withStats(ESLint, { ...cached, ...scope })
			: withStats(ESLint, scope);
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
	const { omitted, results: fitted } = fitReport(results);
	console.log(JSON.stringify(fitted));
	if (omitted.errors + omitted.warnings > 0)
		console.error(JSON.stringify({ absoluteLintOmitted: omitted }));
	if (wantsTimings) await reportTimings(eslint, reports, startedAt);
	if (reports.some((report) => report.errorCount > 0)) process.exitCode = 1;
} catch (cause) {
	console.error(cause);
	process.exitCode = 2;
}
