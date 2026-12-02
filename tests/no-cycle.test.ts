import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ESLint } from "eslint";

const roots: string[] = [];
afterAll(() => {
	for (const root of roots) rmSync(root, { force: true, recursive: true });
});

/* A real project on disk: the rule reads the files an import leads to. */
const project = (files: Record<string, string>, tsconfig: object = {}) => {
	const root = mkdtempSync(join(tmpdir(), "no-cycle-"));
	roots.push(root);
	writeFileSync(
		join(root, "tsconfig.json"),
		JSON.stringify({
			compilerOptions: {
				jsx: "react-jsx",
				module: "ESNext",
				moduleResolution: "bundler",
				...tsconfig
			}
		})
	);
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}

	return root;
};

/* As a project runs it: its own flat config, loading the built plugin. */
const PLUGIN = join(import.meta.dir, "../dist/index.js");
const PARSER = Bun.resolveSync("@typescript-eslint/parser", import.meta.dir);

const lint = async (root: string, path: string, options: object = {}) => {
	writeFileSync(
		join(root, "eslint.config.mjs"),
		`import absolute from ${JSON.stringify(PLUGIN)};
import parser from ${JSON.stringify(PARSER)};
export default [{ files: ["**/*.{ts,tsx,js,jsx}"], languageOptions: { parser }, plugins: { absolute }, rules: { "absolute/no-cycle": ["error", ${JSON.stringify(options)}] } }];
`
	);
	const [result] = await new ESLint({ cwd: root }).lintFiles([path]);

	return (result?.messages ?? []).map((message) => ({
		line: message.line,
		message: message.message
	}));
};

describe("absolute/no-cycle", () => {
	test("a cycle between TypeScript files, with the whole loop", async () => {
		const root = project({
			"src/a.ts": `import { b } from "./b";\n\nexport const a = () => b();\n`,
			"src/b.ts": `import { c } from "./c";\n\nexport const b = () => c();\n`,
			"src/c.ts": `import { a } from "./a";\n\nexport const c = () => a();\n`
		});
		expect(await lint(root, "src/a.ts")).toEqual([
			{
				line: 1,
				message:
					"Dependency cycle: src/a.ts → src/b.ts → src/c.ts → src/a.ts. Move what both sides need into a module neither imports."
			}
		]);
	});

	test("resolves as the compiler does: tsconfig paths, index files, .tsx, and ./x.js written for x.ts", async () => {
		const root = project(
			{
				"src/components/Card.tsx": `import { title } from "@/pages/home.js";\n\nexport const Card = () => <h1>{title}</h1>;\n`,
				"src/components/index.ts": `export { Card } from "./Card";\n`,
				"src/pages/home.ts": `import { Card } from "../components";\n\nexport const title = "Home";\nexport const page = Card;\n`
			},
			{ paths: { "@/*": ["./src/*"] } }
		);
		const [finding] = await lint(root, "src/pages/home.ts");
		expect(finding?.message).toStartWith(
			"Dependency cycle: src/pages/home.ts → src/components/index.ts → src/components/Card.tsx → src/pages/home.ts."
		);
	});

	test("type-only imports and exports aren't cycles: they're gone before anything runs", async () => {
		const root = project({
			"src/a.ts": `import { b } from "./b";\nexport type A = { name: string };\nexport const a = () => b;\n`,
			"src/b.ts": `import type { A } from "./a";\nimport { type A as Again } from "./a";\nexport type { A as Same } from "./a";\nexport const b: A | Again = { name: "b" };\n`
		});
		expect(await lint(root, "src/a.ts")).toEqual([]);
	});

	test("a side-effect import counts; packages are never walked", async () => {
		const root = project({
			"node_modules/pkg/index.js": `import "../../src/a.ts";\nexport const x = 1;\n`,
			"node_modules/pkg/package.json": `{"name":"pkg","main":"index.js"}`,
			"src/a.ts": `import "./b";\nimport { x } from "pkg";\nexport const a = x;\n`,
			"src/b.ts": `import { a } from "./a";\nexport const b = a;\n`
		});
		expect(
			(await lint(root, "src/a.ts")).map((finding) => finding.line)
		).toEqual([1]);
	});

	test("import() closes a cycle unless the project allows it; maxDepth limits the loop", async () => {
		const root = project({
			"src/a.ts": `import { b } from "./b";\nexport const a = () => b;\n`,
			"src/b.ts": `import { c } from "./c";\nexport const b = () => c;\n`,
			"src/c.ts": `export const c = () => import("./a");\n`
		});
		expect(await lint(root, "src/a.ts")).toHaveLength(1);
		expect(
			await lint(root, "src/a.ts", {
				allowUnsafeDynamicCyclicDependency: true
			})
		).toEqual([]);
		// As eslint-plugin-import counts it: 1 is a direct pair, 2 one file between.
		expect(await lint(root, "src/a.ts", { maxDepth: 1 })).toEqual([]);
		expect(await lint(root, "src/a.ts", { maxDepth: 2 })).toHaveLength(1);
	});

	test("no cycle, no finding; a file that imports itself is another rule's business", async () => {
		const root = project({
			"src/a.ts": `import { b } from "./b";\nimport "./a";\nexport const a = () => b;\n`,
			"src/b.ts": `export const b = 1;\n`
		});
		expect(await lint(root, "src/a.ts")).toEqual([]);
	});

	test("sees a file change on disk in the same process", async () => {
		const root = project({
			"src/a.ts": `import { b } from "./b";\nexport const a = () => b;\n`,
			"src/b.ts": `export const b = 1;\n`
		});
		expect(await lint(root, "src/a.ts")).toEqual([]);
		writeFileSync(
			join(root, "src/b.ts"),
			`import { a } from "./a";\nexport const b = () => a;\n// changed\n`
		);
		expect(await lint(root, "src/a.ts")).toHaveLength(1);
	});

	test("an import/no-cycle config moves over as written", async () => {
		const root = project({
			"src/a.ts": `import { b } from "./b";\nexport const a = () => b;\n`,
			"src/b.ts": `import { a } from "./a";\nexport const b = () => a;\n`
		});
		expect(
			await lint(root, "src/a.ts", {
				disableScc: true,
				ignoreExternal: true,
				maxDepth: "∞"
			})
		).toHaveLength(1);
	});
});
