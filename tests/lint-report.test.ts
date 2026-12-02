import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ESLint } from "eslint";

test("project reporting matches ordinary ESLint coverage, locations and severity", async () => {
	const root = await mkdtemp(join(process.cwd(), ".lint-report-"));
	try {
		await writeFile(
			join(root, "eslint.config.mjs"),
			"export default [{ignores:['ignored.js']},{rules:{'no-debugger':'error'}}]"
		);
		await Promise.all(
			[
				"alpha.js",
				"Z.js",
				".hidden.js",
				"9.js",
				"é.js",
				"ignored.js"
			].map((name) => writeFile(join(root, name), "debugger;"))
		);
		const expected = await new ESLint({ cwd: root }).lintFiles(["."]);
		const result = Bun.spawnSync(
			[process.execPath, join(process.cwd(), "report.mjs")],
			{ cwd: root }
		);
		expect(result.exitCode).toBe(1);
		const rows = JSON.parse(result.stdout.toString());
		expect(
			rows.sort((left: { file: string }, right: { file: string }) =>
				left.file.localeCompare(right.file)
			)
		).toEqual(
			expected
				.map(({ filePath, messages }) => ({
					file: filePath.slice(root.length + 1),
					messages: messages.map(
						({ ruleId, message, line, column, severity }) => ({
							column,
							line,
							message,
							ruleId,
							severity
						})
					)
				}))
				.sort((left, right) => left.file.localeCompare(right.file))
		);
	} finally {
		await rm(root, { force: true, recursive: true });
	}
}, 30_000);

type ReportRow = { file: string; messages: { ruleId: string }[] };

const report = (root: string, cache?: string) => {
	const result = Bun.spawnSync(
		[process.execPath, join(process.cwd(), "report.mjs")],
		{
			cwd: root,
			env: {
				...process.env,
				...(cache ? { ABSOLUTE_ESLINT_REPORT_CACHE: cache } : {})
			}
		}
	);

	const rows: ReportRow[] = JSON.parse(result.stdout.toString());

	return { exitCode: result.exitCode, rows };
};
const sorted = (rows: { file: string }[]) =>
	[...rows].sort((left, right) => left.file.localeCompare(right.file));

test("a cached report matches an uncached one, and an edited file is linted again", async () => {
	const root = await mkdtemp(join(process.cwd(), ".lint-report-"));
	try {
		await writeFile(
			join(root, "eslint.config.mjs"),
			"export default [{rules:{'no-debugger':'error'}}]"
		);
		await writeFile(join(root, "package.json"), "{}");
		await writeFile(join(root, "a.js"), "debugger;");
		await writeFile(join(root, "b.js"), "const b = 1;");
		const cache = join(root, ".cache");
		const uncached = report(root);
		const first = report(root, cache);
		const second = report(root, cache);
		expect(sorted(first.rows)).toEqual(sorted(uncached.rows));
		expect(sorted(second.rows)).toEqual(sorted(uncached.rows));
		expect(
			await Array.fromAsync(new Bun.Glob("*.json").scan(cache))
		).toHaveLength(1);

		await writeFile(join(root, "b.js"), "debugger;");
		const edited = report(root, cache);
		expect(
			edited.rows.find((row) => row.file === "b.js")?.messages[0]?.ruleId
		).toBe("no-debugger");

		// A new lockfile (an upgraded plugin) starts a new cache.
		await writeFile(join(root, "bun.lock"), "{}");
		report(root, cache);
		expect(
			await Array.fromAsync(new Bun.Glob("*.json").scan(cache))
		).toHaveLength(2);
	} finally {
		await rm(root, { force: true, recursive: true });
	}
}, 30_000);

test("type-aware rules are never cached: a file's findings can depend on files that didn't change", async () => {
	const root = await mkdtemp(join(process.cwd(), ".lint-report-"));
	try {
		await writeFile(
			join(root, "eslint.config.mjs"),
			"export default [{files:['**/*.ts'],languageOptions:{parserOptions:{projectService:true}}},{rules:{'no-debugger':'error'}}]"
		);
		await writeFile(join(root, "package.json"), "{}");
		await writeFile(join(root, "a.js"), "debugger;");
		const cache = join(root, ".cache");
		expect(report(root, cache).exitCode).toBe(1);
		expect(existsSync(cache)).toBe(false);
	} finally {
		await rm(root, { force: true, recursive: true });
	}
}, 30_000);

test("rules that read other files are never cached: a cycle can appear in a file that didn't change", async () => {
	const root = await mkdtemp(join(process.cwd(), ".lint-report-"));
	try {
		await writeFile(
			join(root, "eslint.config.mjs"),
			`import absolute from ${JSON.stringify(join(process.cwd(), "dist/index.js"))};\nexport default [{plugins:{absolute},rules:{'absolute/no-cycle':'error'}}];`
		);
		await writeFile(join(root, "package.json"), '{"type":"module"}');
		await writeFile(
			join(root, "a.js"),
			"import { b } from './b.js';\nexport const a = () => b;\n"
		);
		await writeFile(join(root, "b.js"), "export const b = 1;\n");
		const cache = join(root, ".cache");
		expect(report(root, cache).exitCode).toBe(0);
		// a.js is unchanged; b.js now imports it back.
		await writeFile(
			join(root, "b.js"),
			"import { a } from './a.js';\nexport const b = () => a;\n"
		);
		const after = report(root, cache);
		expect(
			after.rows.find((row) => row.file === "a.js")?.messages[0]?.ruleId
		).toBe("absolute/no-cycle");
		expect(existsSync(cache)).toBe(false);
	} finally {
		await rm(root, { force: true, recursive: true });
	}
}, 30_000);
