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
						({ ruleId, message, line, column, severity, fix }) => ({
							column,
							...(fix
								? { fix: { range: fix.range, text: fix.text } }
								: {}),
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

type FileReportRow = {
	file: string;
	messages: Array<{
		fix?: { range: [number, number]; text: string };
		ruleId: string;
	}>;
};

const reportFiles = (root: string, files: string[]) => {
	const result = Bun.spawnSync(
		[process.execPath, join(process.cwd(), "report.mjs")],
		{
			cwd: root,
			env: {
				...process.env,
				ABSOLUTE_ESLINT_REPORT_FILES: JSON.stringify(files)
			}
		}
	);

	const rows: FileReportRow[] = JSON.parse(result.stdout.toString());

	return rows;
};

test("a file list limits the report to those files, skipping ignored and missing ones", async () => {
	const root = await mkdtemp(join(process.cwd(), ".lint-report-"));
	try {
		await writeFile(
			join(root, "eslint.config.mjs"),
			"export default [{ignores:['ignored.js']},{rules:{'no-debugger':'error'}}]"
		);
		await Promise.all(
			["edited.js", "untouched.js", "ignored.js"].map((name) =>
				writeFile(join(root, name), "debugger;")
			)
		);
		await writeFile(join(root, "styles.css"), "a{}");
		const rows = reportFiles(root, [
			"edited.js",
			"ignored.js",
			"gone.js",
			"styles.css"
		]);
		expect(rows.map((row) => row.file)).toEqual(["edited.js"]);
		expect(rows[0]?.messages.map((message) => message.ruleId)).toEqual([
			"no-debugger"
		]);
		expect(reportFiles(root, [])).toEqual([]);
	} finally {
		await rm(root, { force: true, recursive: true });
	}
}, 30_000);

test("a fixable finding carries its fix", async () => {
	const root = await mkdtemp(join(process.cwd(), ".lint-report-"));
	try {
		await writeFile(
			join(root, "eslint.config.mjs"),
			"export default [{rules:{'prefer-const':'error'}}]"
		);
		await writeFile(
			join(root, "edited.js"),
			"let kept = 1;\nconsole.log(kept);\n"
		);
		const [row] = reportFiles(root, ["edited.js"]);
		expect(row?.messages[0]).toMatchObject({
			fix: { range: [0, 13], text: "const kept = 1;" },
			ruleId: "prefer-const"
		});
	} finally {
		await rm(root, { force: true, recursive: true });
	}
}, 30_000);

test("timings name each rule's time and the rules that keep a lint cold, on stderr only", async () => {
	const root = await mkdtemp(join(process.cwd(), ".lint-report-"));
	try {
		await writeFile(
			join(root, "eslint.config.mjs"),
			"const slow={create:()=>({Program(){const end=performance.now()+30;while(performance.now()<end);}})};const quiet={create:()=>({})};export default [{plugins:{import:{rules:{'no-cycle':quiet}},absolute:{rules:{'no-cycle':quiet}},mine:{rules:{slow}}},rules:{'import/no-cycle':'error','absolute/no-cycle':'error','mine/slow':'error'}}]"
		);
		await writeFile(join(root, "a.js"), "const a = 1;");
		const run = (timings: Record<string, string>) =>
			Bun.spawnSync(
				[process.execPath, join(process.cwd(), "report.mjs")],
				{
					cwd: root,
					env: { ...process.env, ...timings }
				}
			);
		const plain = run({});
		const timed = run({ ABSOLUTE_ESLINT_REPORT_TIMINGS: "1" });
		expect(timed.stdout.toString()).toBe(plain.stdout.toString());
		expect(plain.stderr.toString()).toBe("");
		const { absoluteLintTimings } = JSON.parse(timed.stderr.toString());
		expect(absoluteLintTimings.files).toBe(2);
		expect(absoluteLintTimings.rules["mine/slow"]).toBeGreaterThanOrEqual(
			60
		);
		expect(absoluteLintTimings.keepsCaches).toEqual(["import/no-cycle"]);
		expect(absoluteLintTimings.totalMs).toBeGreaterThanOrEqual(60);
	} finally {
		await rm(root, { force: true, recursive: true });
	}
}, 30_000);

test("a report past the host's limit drops fixes, then warnings, and says how many are missing", async () => {
	const root = await mkdtemp(join(process.cwd(), ".lint-report-"));
	try {
		await writeFile(
			join(root, "eslint.config.mjs"),
			"export default [{rules:{'no-debugger':'error','prefer-const':'warn'}}]"
		);
		await writeFile(
			join(root, "a.js"),
			`let used = 1; used;\n{ let one = 1; one; }\n{ let two = 2; two; }\ndebugger;`
		);
		const run = (limit?: number) => {
			const result = Bun.spawnSync(
				[process.execPath, join(process.cwd(), "report.mjs")],
				{
					cwd: root,
					env: {
						...process.env,
						...(limit
							? {
									ABSOLUTE_ESLINT_REPORT_MAX_BYTES:
										String(limit)
								}
							: {})
					}
				}
			);
			const rows: {
				file: string;
				messages: { fix?: unknown; severity: number }[];
			}[] = JSON.parse(result.stdout.toString());

			return {
				bytes: result.stdout.length - 1,
				exitCode: result.exitCode,
				files: rows.length,
				messages: rows.flatMap(({ messages }) => messages),
				stderr: result.stderr.toString()
			};
		};
		const full = run();
		expect(full.messages).toHaveLength(4);
		expect(run(full.bytes)).toEqual(full);

		const withoutFixes = run(full.bytes - 1);
		expect(withoutFixes.messages).toHaveLength(4);
		expect(withoutFixes.messages.some(({ fix }) => fix)).toBe(false);
		expect(withoutFixes.stderr).toBe("");

		const limit = withoutFixes.bytes - 1;
		const short = run(limit);
		expect(short.bytes).toBeLessThanOrEqual(limit);
		expect(short.exitCode).toBe(1);
		expect(short.files).toBe(full.files);
		expect(
			short.messages.filter(({ severity }) => severity === 2)
		).toHaveLength(1);
		expect(JSON.parse(short.stderr)).toEqual({
			absoluteLintOmitted: {
				errors: 0,
				warnings: 4 - short.messages.length
			}
		});
	} finally {
		await rm(root, { force: true, recursive: true });
	}
}, 30_000);
