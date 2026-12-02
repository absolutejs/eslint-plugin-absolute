/*
 * The project's import graph, as TypeScript sees it: one per tsconfig,
 * shared by every rule and every file in a lint run, and kept between runs
 * in a long-lived process (an editor), where a file is read again only when
 * it changed on disk.
 *
 * Imports resolve exactly as the project's compiler resolves them (its
 * tsconfig: paths, moduleResolution, .ts/.tsx, index files, "./x.js" written
 * for "./x.ts"), never through a separately configured resolver that can
 * disagree with it: eslint-plugin-import's default resolver couldn't see a
 * single .ts import, so its no-cycle found nothing in a TypeScript project
 * and spent its time parsing node_modules (Embroidery Place, 2026-12-02: 50 s
 * and 2.2 GB for no findings). Packages are never walked: a package can't
 * import the project back, so a cycle is always among the project's files.
 */
import { readFileSync, statSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import ts from "typescript";

export type ImportEdge = {
	/** `import()`: loaded later, so it can't deadlock module evaluation. */
	dynamic: boolean;
	line: number;
	specifier: string;
	target: string;
};

type FileEntry = { edges: ImportEdge[]; mtimeMs: number; size: number };

const SOURCE_EXTENSIONS = new Set([
	".cjs",
	".cts",
	".js",
	".jsx",
	".mjs",
	".mts",
	".ts",
	".tsx"
]);

const scriptKind = (file: string) => {
	const extension = extname(file);
	if (extension === ".tsx") return ts.ScriptKind.TSX;
	if (extension === ".jsx") return ts.ScriptKind.JSX;
	if ([".js", ".mjs", ".cjs"].includes(extension)) return ts.ScriptKind.JS;

	return ts.ScriptKind.TS;
};

/* `import { type A, type B } from` and `import type` load nothing at run
 * time; a side-effect import (`import "./x"`) or any value binding does. */
const importLoadsValues = (clause: ts.ImportClause | undefined) => {
	if (!clause) return true;
	if (clause.isTypeOnly) return false;
	if (clause.name) return true;
	const bindings = clause.namedBindings;
	if (!bindings || ts.isNamespaceImport(bindings)) return true;

	return (
		bindings.elements.length === 0 ||
		bindings.elements.some((element) => !element.isTypeOnly)
	);
};

const exportLoadsValues = (declaration: ts.ExportDeclaration) => {
	if (declaration.isTypeOnly) return false;
	const clause = declaration.exportClause;
	if (!clause || ts.isNamespaceExport(clause)) return true;

	return (
		clause.elements.length === 0 ||
		clause.elements.some((element) => !element.isTypeOnly)
	);
};

type RawImport = { dynamic: boolean; line: number; specifier: string };

/** The module specifiers a file loads values from, read without types. */
export const readImports = (file: string, text: string) => {
	const source = ts.createSourceFile(
		file,
		text,
		ts.ScriptTarget.Latest,
		false,
		scriptKind(file)
	);
	const found: RawImport[] = [];
	const lineOf = (node: ts.Node) =>
		source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
	for (const statement of source.statements) {
		if (
			ts.isImportDeclaration(statement) &&
			ts.isStringLiteral(statement.moduleSpecifier) &&
			importLoadsValues(statement.importClause)
		)
			found.push({
				dynamic: false,
				line: lineOf(statement),
				specifier: statement.moduleSpecifier.text
			});
		if (
			ts.isExportDeclaration(statement) &&
			statement.moduleSpecifier &&
			ts.isStringLiteral(statement.moduleSpecifier) &&
			exportLoadsValues(statement)
		)
			found.push({
				dynamic: false,
				line: lineOf(statement),
				specifier: statement.moduleSpecifier.text
			});
	}
	// `import()` anywhere in the file; most files have none, so skip the walk.
	if (!text.includes("import(")) return found;
	const visit = (node: ts.Node): void => {
		if (
			ts.isCallExpression(node) &&
			node.expression.kind === ts.SyntaxKind.ImportKeyword
		) {
			const [argument] = node.arguments;
			if (argument && ts.isStringLiteralLike(argument))
				found.push({
					dynamic: true,
					line: lineOf(node),
					specifier: argument.text
				});
		}
		ts.forEachChild(node, visit);
	};
	visit(source);

	return found;
};

type Resolver = {
	cache: ts.ModuleResolutionCache;
	files: Map<string, FileEntry>;
	options: ts.CompilerOptions;
};

const resolvers = new Map<string, Resolver>();
const NO_CONFIG = "\0no-tsconfig";

const resolverFor = (file: string) => {
	const config =
		ts.findConfigFile(dirname(file), ts.sys.fileExists, "tsconfig.json") ??
		NO_CONFIG;
	const known = resolvers.get(config);
	if (known) return known;
	const options =
		config === NO_CONFIG
			? {
					allowJs: true,
					module: ts.ModuleKind.ESNext,
					moduleResolution: ts.ModuleResolutionKind.Bundler
				}
			: ts.parseJsonConfigFileContent(
					ts.readConfigFile(config, ts.sys.readFile).config ?? {},
					ts.sys,
					dirname(config)
				).options;
	const created: Resolver = {
		cache: ts.createModuleResolutionCache(
			config === NO_CONFIG ? dirname(file) : dirname(config),
			(name) => name,
			options
		),
		files: new Map(),
		options: { ...options, allowJs: true }
	};
	resolvers.set(config, created);

	return created;
};

/** Where an import leads inside the project; null for a package, a type
 *  declaration or anything TypeScript can't resolve. */
const resolveImport = (resolver: Resolver, specifier: string, from: string) => {
	const resolved = ts.resolveModuleName(
		specifier,
		from,
		resolver.options,
		ts.sys,
		resolver.cache
	).resolvedModule;
	if (
		!resolved ||
		resolved.isExternalLibraryImport ||
		resolved.resolvedFileName.endsWith(".d.ts") ||
		!SOURCE_EXTENSIONS.has(extname(resolved.resolvedFileName))
	)
		return null;

	return resolve(resolved.resolvedFileName);
};

const toEdges = (resolver: Resolver, file: string, raw: RawImport[]) =>
	raw.flatMap((entry) => {
		const target = resolveImport(resolver, entry.specifier, file);

		return target && target !== file ? [{ ...entry, target }] : [];
	});

/** A file's edges, read again only when it changed on disk. */
const edgesOf = (resolver: Resolver, file: string) => {
	let stats: { mtimeMs: number; size: number };
	try {
		stats = statSync(file);
	} catch {
		resolver.files.delete(file);

		return [];
	}
	const known = resolver.files.get(file);
	if (known && known.mtimeMs === stats.mtimeMs && known.size === stats.size)
		return known.edges;
	let text: string;
	try {
		text = readFileSync(file, "utf8");
	} catch {
		return [];
	}
	const edges = toEdges(resolver, file, readImports(file, text));
	resolver.files.set(file, {
		edges,
		mtimeMs: stats.mtimeMs,
		size: stats.size
	});

	return edges;
};

export type CycleSearch = {
	/** Count `import()` edges (the default, as eslint-plugin-import does). */
	dynamic: boolean;
	/** The longest way back, in imports; Infinity for any. */
	maxDepth: number;
};

/** The project file an import in `file` leads to, resolved as TypeScript
 *  does; null for a package or anything outside the project's sources. */
export const resolveFromFile = (specifier: string, file: string) =>
	resolveImport(resolverFor(file), specifier, file);

/* The files from `start` to `last`, by the step that reached each one. */
const pathTo = (previous: Map<string, string | null>, last: string) => {
	const path = [last];
	for (let step = previous.get(last); step; step = previous.get(step))
		path.unshift(step);

	return path;
};

/**
 * The shortest way from `start` back to `file` through value imports, as
 * the files in order (start first, `file` last), or null when there is none.
 * Breadth-first, so the loop reported is the tightest one.
 */
export const shortestPathBack = (
	file: string,
	start: string,
	search: CycleSearch
) => {
	const resolver = resolverFor(file);
	const previous = new Map<string, string | null>([[start, null]]);
	const followed = (edge: ImportEdge) => search.dynamic || !edge.dynamic;
	/* One file's imports: the way back if one closes the loop, otherwise
	 * the files not reached before, remembered with how they were. */
	const expand = (current: string) => {
		const edges = edgesOf(resolver, current).filter(followed);
		if (edges.some((edge) => edge.target === file))
			return { back: [...pathTo(previous, current), file], next: [] };
		const unseen = edges
			.map((edge) => edge.target)
			.filter((target) => !previous.has(target));
		unseen.forEach((target) => previous.set(target, current));

		return { back: null, next: unseen };
	};
	/* One level further out: the way back, or the next files to read. */
	const level = (frontier: string[]) => {
		const next: string[] = [];
		for (const current of frontier) {
			const step = expand(current);
			if (step.back) return { back: step.back, next };
			next.push(...step.next);
		}

		return { back: null, next };
	};
	let frontier = [start];
	for (
		let depth = 1;
		frontier.length > 0 && depth <= search.maxDepth;
		depth++
	) {
		const reached = level(frontier);
		if (reached.back) return reached.back;
		frontier = reached.next;
	}

	return null;
};
