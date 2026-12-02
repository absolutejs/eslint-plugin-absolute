import { relative, resolve } from "node:path";
import type { TSESTree } from "@typescript-eslint/utils";
import { createRule } from "../createRule";
import { resolveFromFile, shortestPathBack } from "../utils/importGraph";

type Options = [
	{
		/** Allow a cycle that an `import()` closes: it loads after the module
		 *  graph has evaluated, so it can't deadlock or see a half-built module. */
		allowUnsafeDynamicCyclicDependency?: boolean;
		/** Accepted so an import/no-cycle config moves over as written: no
		 *  graph is needed to find these cycles, so there is none to turn off. */
		disableScc?: boolean;
		/** Accepted so an import/no-cycle config moves over as written: this
		 *  rule never walks packages, so they are always ignored. */
		ignoreExternal?: boolean;
		/** Only report loops of at most this many imports. */
		maxDepth?: number | "∞";
	}?
];

type ImportNode =
	| TSESTree.ExportAllDeclaration
	| TSESTree.ExportNamedDeclaration
	| TSESTree.ImportDeclaration
	| TSESTree.ImportExpression;

/* Value imports only: `import type`, `import { type A }` and their export
 * forms are erased before anything runs, so they can't form a cycle. */
const loadsValues = (node: ImportNode) => {
	if (node.type === "ImportExpression") return true;
	if (node.type === "ImportDeclaration")
		return (
			node.importKind !== "type" &&
			(node.specifiers.length === 0 ||
				node.specifiers.some(
					(specifier) =>
						specifier.type !== "ImportSpecifier" ||
						specifier.importKind !== "type"
				))
		);
	if (node.exportKind === "type") return false;
	if (node.type === "ExportAllDeclaration") return true;

	return (
		node.specifiers.length === 0 ||
		node.specifiers.some((specifier) => specifier.exportKind !== "type")
	);
};

const sourceOf = (node: ImportNode) => {
	const { source } = node;
	if (!source) return null;
	if (source.type === "Literal" && typeof source.value === "string")
		return source.value;
	if (
		source.type === "TemplateLiteral" &&
		source.expressions.length === 0 &&
		source.quasis[0]
	)
		return source.quasis[0].value.cooked;

	return null;
};

export const noCycle = createRule<Options, "cycle">({
	create(context, [options]) {
		const file = resolve(context.physicalFilename);
		if (context.physicalFilename === "<text>") return {};
		const maxDepth =
			typeof options?.maxDepth === "number" ? options.maxDepth : Infinity;
		const dynamic = !options?.allowUnsafeDynamicCyclicDependency;
		const root = context.cwd;
		const shown = (path: string) => relative(root, path) || path;

		const check = (node: ImportNode) => {
			if (!loadsValues(node)) return;
			if (node.type === "ImportExpression" && !dynamic) return;
			const specifier = sourceOf(node);
			if (specifier === null) return;
			const target = resolveFromFile(specifier, file);
			if (!target || target === file) return;
			const back = shortestPathBack(file, target, { dynamic, maxDepth });
			if (!back) return;
			context.report({
				data: { loop: [file, ...back].map(shown).join(" → ") },
				messageId: "cycle",
				node
			});
		};

		return {
			ExportAllDeclaration: check,
			ExportNamedDeclaration: check,
			ImportDeclaration: check,
			ImportExpression: check
		};
	},
	defaultOptions: [{}],
	meta: {
		docs: {
			description:
				"Forbid imports that lead back to the importing module, resolved as the project's TypeScript resolves them"
		},
		messages: {
			cycle: "Dependency cycle: {{loop}}. Move what both sides need into a module neither imports."
		},
		schema: [
			{
				additionalProperties: false,
				properties: {
					allowUnsafeDynamicCyclicDependency: { type: "boolean" },
					disableScc: { type: "boolean" },
					ignoreExternal: { type: "boolean" },
					maxDepth: {
						anyOf: [
							{ minimum: 1, type: "integer" },
							{ enum: ["∞"], type: "string" }
						]
					}
				},
				type: "object"
			}
		],
		type: "problem"
	},
	name: "no-cycle"
});
