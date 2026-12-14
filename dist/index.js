// @bun
// src/createRule.ts
import { ESLintUtils } from "@typescript-eslint/utils";
var createRule = ESLintUtils.RuleCreator((name) => `https://absolutejs.com/documentation/eslint-${name}`);

// src/rules/eden-explicit-date-parsing.ts
var EDEN_IMPORTS = new Set([
  "@elysia/eden",
  "@elysia/eden/treaty2",
  "@elysiajs/eden",
  "@elysiajs/eden/treaty"
]);
var identifierOf = (callee) => {
  if (callee.type === "Identifier")
    return callee;
  if (callee.type === "MemberExpression" && callee.object.type === "Identifier")
    return callee.object;
  return;
};
var keyName = (key, computed) => {
  if (!computed && key.type === "Identifier")
    return key.name;
  return key.type === "Literal" ? key.value : undefined;
};
var edenExplicitDateParsing = createRule({
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        const identifier = identifierOf(callee);
        if (!identifier)
          return;
        const variable = context.sourceCode.getScope(identifier).references.find((reference) => reference.identifier === identifier)?.resolved;
        const imported = variable?.defs.find((definition) => definition.type === "ImportBinding");
        if (!imported || imported.type !== "ImportBinding" || imported.parent.type !== "ImportDeclaration" || !EDEN_IMPORTS.has(String(imported.parent.source.value)))
          return;
        if (callee.type === "Identifier") {
          if (imported.node.type !== "ImportSpecifier")
            return;
          const name = imported.node.imported;
          if ((name.type === "Identifier" ? name.name : name.value) !== "treaty")
            return;
        } else {
          if (imported.node.type !== "ImportNamespaceSpecifier" || callee.type !== "MemberExpression")
            return;
          if (keyName(callee.property, callee.computed) !== "treaty")
            return;
        }
        const [, options] = node.arguments;
        if (options && options.type !== "ObjectExpression")
          return;
        const policy = options?.properties.findLast((property) => property.type === "SpreadElement" || property.type === "Property" && keyName(property.key, property.computed) === "parseDate");
        if (policy?.type === "Property" && policy.value.type === "Literal" && typeof policy.value.value === "boolean")
          return;
        context.report({ messageId: "explicitDateParsing", node });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require an explicit Eden Treaty date parsing policy; implicit revival changes declared string responses into Date objects."
    },
    messages: {
      explicitDateParsing: "Set parseDate explicitly on this Treaty client. Use false to preserve JSON date strings; use true only when consumers handle revived Date values."
    },
    schema: [],
    type: "problem"
  },
  name: "eden-explicit-date-parsing"
});

// src/rules/angular-one-feature-per-file.ts
import { AST_NODE_TYPES } from "@typescript-eslint/utils";
var FEATURE_DECORATOR_NAMES = new Set([
  "Component",
  "Directive",
  "Injectable",
  "NgModule",
  "Pipe"
]);
var getDecoratorName = (decorator) => {
  const { expression } = decorator;
  if (expression.type === AST_NODE_TYPES.CallExpression && expression.callee.type === AST_NODE_TYPES.Identifier) {
    return expression.callee.name;
  }
  if (expression.type === AST_NODE_TYPES.Identifier) {
    return expression.name;
  }
  return null;
};
var isFeatureClass = (node) => {
  if (!node.decorators || node.decorators.length === 0)
    return false;
  return node.decorators.some((decorator) => {
    const name = getDecoratorName(decorator);
    return name !== null && FEATURE_DECORATOR_NAMES.has(name);
  });
};
var angularOneFeaturePerFile = createRule({
  create(context) {
    const seenFeatures = [];
    return {
      ClassDeclaration(node) {
        if (!isFeatureClass(node))
          return;
        seenFeatures.push(node);
        if (seenFeatures.length === 1)
          return;
        context.report({
          messageId: "multiFeature",
          node: node.id ?? node
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: 'Disallow defining more than one Angular feature class (@Component, @Directive, @Pipe, @Injectable, @NgModule) per file. Mirrors the Angular Style Guide\'s Single Responsibility / Rule of One. Test and Storybook files legitimately define stub/host classes alongside the subject under test \u2014 disable this rule for those files via an ESLint override (e.g., `{ files: ["**/*.spec.ts", "**/*.stories.ts"], rules: { "absolute/angular-one-feature-per-file": "off" } }`).'
    },
    messages: {
      multiFeature: "Only one Angular feature class is allowed per file. Move this class into its own file (Angular Style Guide: Single Responsibility / Rule of One)."
    },
    schema: [],
    type: "problem"
  },
  name: "angular-one-feature-per-file"
});

// src/rules/active-button-has-aria-state.ts
var STATE_CLASS_NAMES = new Set([
  "active",
  "is-active",
  "is-selected",
  "selected"
]);
var ARIA_STATE_NAMES = new Set([
  "aria-current",
  "aria-pressed",
  "aria-selected"
]);
var directiveArgument = (attribute) => attribute.directive && attribute.key.argument?.type === "VIdentifier" ? attribute.key.argument.name : null;
var boundAttribute = (attribute, name) => attribute.directive && attribute.key.name.name === "bind" && directiveArgument(attribute) === name;
var literalAttribute = (attribute, name) => !attribute.directive && attribute.key.name === name;
var propertyName = (property) => {
  if (property.computed || property.type !== "Property")
    return null;
  if (property.key.type === "Identifier")
    return property.key.name;
  if (property.key.type === "Literal") {
    return typeof property.key.value === "string" ? property.key.value : null;
  }
  return null;
};
var stateClassBinding = (node) => {
  const classBinding = node.startTag.attributes.find((attribute) => boundAttribute(attribute, "class"));
  if (classBinding === undefined)
    return null;
  const expression = classBinding.value?.expression;
  if (expression?.type !== "ObjectExpression")
    return null;
  for (const candidate of expression.properties) {
    if (candidate.type !== "Property")
      continue;
    const name = propertyName(candidate);
    if (name !== null && STATE_CLASS_NAMES.has(name) && candidate.value !== undefined && candidate.value !== null) {
      return {
        classBinding,
        className: name,
        condition: candidate.value
      };
    }
  }
  return null;
};
var isTab = (node) => node.startTag.attributes.some((attribute) => literalAttribute(attribute, "role") && attribute.value?.type === "VLiteral" && attribute.value.value === "tab");
var matchingAriaState = (context, node, condition) => {
  const expected = context.sourceCode.text.slice(...condition.range);
  return node.startTag.attributes.some((attribute) => {
    const name = directiveArgument(attribute);
    if (name === null || !ARIA_STATE_NAMES.has(name))
      return false;
    const expression = attribute.directive ? attribute.value?.expression : null;
    return expression !== null && expression !== undefined && context.sourceCode.text.slice(...expression.range) === expected;
  });
};
var hasAriaState = (node) => node.startTag.attributes.some((attribute) => {
  const name = attribute.directive ? directiveArgument(attribute) : attribute.key.name;
  return name !== null && ARIA_STATE_NAMES.has(name);
});
var activeButtonHasAriaState = createRule({
  create(context) {
    const { parserServices } = context.sourceCode;
    if (!parserServices || !("defineTemplateBodyVisitor" in parserServices) || typeof parserServices.defineTemplateBodyVisitor !== "function") {
      return {};
    }
    return parserServices.defineTemplateBodyVisitor({
      VElement(node) {
        if (node.rawName.toLowerCase() !== "button")
          return;
        const state = stateClassBinding(node);
        if (state === null || matchingAriaState(context, node, state.condition)) {
          return;
        }
        const ariaAttribute = isTab(node) ? "aria-selected" : "aria-pressed";
        const canFix = !hasAriaState(node);
        const conditionText = context.sourceCode.text.slice(...state.condition.range);
        const lineStart = context.sourceCode.text.lastIndexOf(`
`, state.classBinding.range[0] - 1) + 1;
        const leadingText = context.sourceCode.text.slice(lineStart, state.classBinding.range[0]);
        const separator = leadingText.trim() === "" ? `
${leadingText}` : " ";
        context.report({
          data: { ariaAttribute, className: state.className },
          fix: canFix ? (fixer) => fixer.insertTextAfterRange(state.classBinding.range, `${separator}:${ariaAttribute}="${conditionText}"`) : undefined,
          loc: node.loc,
          messageId: "missingAriaState"
        });
      }
    });
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require conditionally active Vue buttons to expose the same state to assistive technology."
    },
    fixable: "code",
    messages: {
      missingAriaState: 'Button state class "{{className}}" needs :{{ariaAttribute}} bound to the same condition so assistive technology and runtime diagnostics can recognize the selected state.'
    },
    schema: [],
    type: "problem"
  },
  name: "active-button-has-aria-state"
});

// src/rules/heading-order.ts
var DEFAULT_MAX_FIRST_LEVEL = 6;
var HEADING_NAME_PATTERN = /^h([1-6])$/;
var headingLevel = (node) => {
  const match = HEADING_NAME_PATTERN.exec(node.rawName.toLowerCase());
  if (!match)
    return null;
  const [, level] = match;
  return level ? Number(level) : null;
};
var headingOrder = createRule({
  create(context) {
    const [options] = context.options;
    const maxFirstLevel = options?.maxFirstLevel ?? DEFAULT_MAX_FIRST_LEVEL;
    const { parserServices } = context.sourceCode;
    if (!parserServices || !("defineTemplateBodyVisitor" in parserServices) || typeof parserServices.defineTemplateBodyVisitor !== "function") {
      return {};
    }
    let previousLevel = null;
    return parserServices.defineTemplateBodyVisitor({
      VElement(node) {
        const currentLevel = headingLevel(node);
        if (currentLevel === null)
          return;
        if (previousLevel === null && currentLevel > maxFirstLevel) {
          context.report({
            data: {
              actual: currentLevel,
              maximum: maxFirstLevel
            },
            loc: node.loc,
            messageId: "firstHeadingTooDeep"
          });
        }
        if (previousLevel !== null && currentLevel > previousLevel + 1) {
          context.report({
            data: {
              actual: currentLevel,
              previous: previousLevel
            },
            loc: node.loc,
            messageId: "skippedHeadingLevel"
          });
        }
        previousLevel = currentLevel;
      }
    });
  },
  defaultOptions: [{ maxFirstLevel: DEFAULT_MAX_FIRST_LEVEL }],
  meta: {
    docs: {
      description: "Prevent skipped heading levels in Vue templates, with an optional limit for the first heading."
    },
    messages: {
      firstHeadingTooDeep: "The first heading is h{{actual}}. Start this template at h{{maximum}} or higher so it can join a valid document outline.",
      skippedHeadingLevel: "Heading order skips from h{{previous}} to h{{actual}}. Use the next sequential heading level."
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          maxFirstLevel: {
            maximum: 6,
            minimum: 1,
            type: "integer"
          }
        },
        type: "object"
      }
    ],
    type: "problem"
  },
  name: "heading-order"
});

// src/rules/no-nested-jsx-return.ts
import { AST_NODE_TYPES as AST_NODE_TYPES2 } from "@typescript-eslint/utils";
var noNestedJSXReturn = createRule({
  create(context) {
    const isJSX = (node) => node !== null && node !== undefined && (node.type === AST_NODE_TYPES2.JSXElement || node.type === AST_NODE_TYPES2.JSXFragment);
    const getLeftmostJSXIdentifier = (name) => {
      let current = name;
      while (current.type === AST_NODE_TYPES2.JSXMemberExpression) {
        current = current.object;
      }
      if (current.type === AST_NODE_TYPES2.JSXIdentifier) {
        return current;
      }
      return null;
    };
    const isJSXComponentElement = (node) => {
      if (!node || node.type !== AST_NODE_TYPES2.JSXElement) {
        return false;
      }
      const opening = node.openingElement;
      const nameNode = opening.name;
      if (nameNode.type === AST_NODE_TYPES2.JSXIdentifier) {
        return /^[A-Z]/.test(nameNode.name);
      }
      const leftmost = getLeftmostJSXIdentifier(nameNode);
      if (!leftmost) {
        return false;
      }
      return /^[A-Z]/.test(leftmost.name);
    };
    const hasNoMeaningfulChildren = (children) => {
      const filtered = children.filter((child) => {
        if (child.type === AST_NODE_TYPES2.JSXText) {
          return child.value.trim() !== "";
        }
        return true;
      });
      return filtered.length === 0;
    };
    const isSingularJSXReturn = (node) => {
      if (!isJSX(node))
        return false;
      const children = node.children.filter((child) => {
        if (child.type === AST_NODE_TYPES2.JSXText) {
          return child.value.trim() !== "";
        }
        return true;
      });
      if (children.length === 0) {
        return true;
      }
      if (children.length !== 1) {
        return false;
      }
      const [child] = children;
      if (!child) {
        return false;
      }
      if (child.type === AST_NODE_TYPES2.JSXElement || child.type === AST_NODE_TYPES2.JSXFragment) {
        return hasNoMeaningfulChildren(child.children);
      }
      return true;
    };
    const functionStack = [];
    const pushFunction = (node) => {
      functionStack.push(node);
    };
    const popFunction = () => {
      functionStack.pop();
    };
    return {
      "ArrowFunctionExpression > JSXElement"(node) {
        if (functionStack.length <= 1) {
          return;
        }
        if (!isJSXComponentElement(node) && !isSingularJSXReturn(node)) {
          context.report({
            messageId: "nestedArrowJSX",
            node
          });
        }
      },
      "ArrowFunctionExpression > JSXFragment"(node) {
        if (functionStack.length <= 1) {
          return;
        }
        if (!isSingularJSXReturn(node)) {
          context.report({
            messageId: "nestedArrowFragment",
            node
          });
        }
      },
      "ArrowFunctionExpression:exit"() {
        popFunction();
      },
      "FunctionDeclaration, FunctionExpression, ArrowFunctionExpression"(node) {
        pushFunction(node);
      },
      "FunctionDeclaration:exit"() {
        popFunction();
      },
      "FunctionExpression:exit"() {
        popFunction();
      },
      ReturnStatement(node) {
        if (functionStack.length <= 1) {
          return;
        }
        const { argument } = node;
        if (!isJSX(argument)) {
          return;
        }
        if (!isJSXComponentElement(argument) && !isSingularJSXReturn(argument)) {
          context.report({
            messageId: "nestedFunctionJSX",
            node
          });
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow nested functions that return non-component, non-singular JSX to enforce one component per file"
    },
    messages: {
      nestedArrowFragment: "Nested arrow function returning a non-singular JSX fragment detected. Extract it into its own component.",
      nestedArrowJSX: "Nested arrow function returning non-component, non-singular JSX detected. Extract it into its own component.",
      nestedFunctionJSX: "Nested function returning non-component, non-singular JSX detected. Extract it into its own component."
    },
    schema: [],
    type: "problem"
  },
  name: "no-nested-jsx-return"
});

// src/rules/no-chained-type-assertions.ts
var noChainedTypeAssertions = createRule({
  create: (context) => ({
    "TSAsExpression, TSTypeAssertion"(node) {
      if (node.expression.type !== "TSAsExpression" && node.expression.type !== "TSTypeAssertion")
        return;
      context.report({ messageId: "chainedAssertion", node });
    }
  }),
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow chained TypeScript assertions such as `value as unknown as Target`, which bypass structural compatibility checks."
    },
    messages: {
      chainedAssertion: "Chained type assertions bypass TypeScript's compatibility checks. Validate or narrow the value, or fix the source type instead."
    },
    schema: [],
    type: "problem"
  },
  name: "no-chained-type-assertions"
});

// src/rules/no-raw-browser-fetch.ts
import { ASTUtils } from "@typescript-eslint/utils";
var fetchReceiver = (callee) => {
  if (callee.type === "Identifier")
    return callee.name === "fetch" ? callee : undefined;
  if (callee.type !== "MemberExpression" || callee.object.type !== "Identifier" || !["globalThis", "window", "self"].includes(callee.object.name))
    return;
  const { property } = callee;
  const matches = callee.computed ? property.type === "Literal" && property.value === "fetch" : property.type === "Identifier" && property.name === "fetch";
  return matches ? callee.object : undefined;
};
var noRawBrowserFetch = createRule({
  create: (context) => ({
    CallExpression(node) {
      const { callee } = node;
      const receiver = fetchReceiver(callee);
      if (!receiver)
        return;
      const variable = ASTUtils.findVariable(context.sourceCode.getScope(receiver), receiver.name);
      if (variable?.defs.length)
        return;
      context.report({ messageId: "rawFetch", node: callee });
    }
  }),
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require a typed API client for browser requests in the configured files."
    },
    messages: {
      rawFetch: "Use the typed Eden client for browser API requests so the endpoint, request and response are checked together."
    },
    schema: [],
    type: "problem"
  },
  name: "no-raw-browser-fetch"
});

// src/rules/no-cycle.ts
import { relative, resolve as resolve2 } from "path";

// src/utils/importGraph.ts
import { readFileSync, statSync } from "fs";
import { dirname, extname, resolve } from "path";
import ts from "typescript";
var SOURCE_EXTENSIONS = new Set([
  ".cjs",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".mts",
  ".ts",
  ".tsx"
]);
var scriptKind = (file) => {
  const extension = extname(file);
  if (extension === ".tsx")
    return ts.ScriptKind.TSX;
  if (extension === ".jsx")
    return ts.ScriptKind.JSX;
  if ([".js", ".mjs", ".cjs"].includes(extension))
    return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
};
var importLoadsValues = (clause) => {
  if (!clause)
    return true;
  if (clause.isTypeOnly)
    return false;
  if (clause.name)
    return true;
  const bindings = clause.namedBindings;
  if (!bindings || ts.isNamespaceImport(bindings))
    return true;
  return bindings.elements.length === 0 || bindings.elements.some((element) => !element.isTypeOnly);
};
var exportLoadsValues = (declaration) => {
  if (declaration.isTypeOnly)
    return false;
  const clause = declaration.exportClause;
  if (!clause || ts.isNamespaceExport(clause))
    return true;
  return clause.elements.length === 0 || clause.elements.some((element) => !element.isTypeOnly);
};
var readImports = (file, text) => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, scriptKind(file));
  const found = [];
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && importLoadsValues(statement.importClause))
      found.push({
        dynamic: false,
        line: lineOf(statement),
        specifier: statement.moduleSpecifier.text
      });
    if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier) && exportLoadsValues(statement))
      found.push({
        dynamic: false,
        line: lineOf(statement),
        specifier: statement.moduleSpecifier.text
      });
  }
  if (!text.includes("import("))
    return found;
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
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
var resolvers = new Map;
var NO_CONFIG = "\x00no-tsconfig";
var resolverFor = (file) => {
  const config = ts.findConfigFile(dirname(file), ts.sys.fileExists, "tsconfig.json") ?? NO_CONFIG;
  const known = resolvers.get(config);
  if (known)
    return known;
  const options = config === NO_CONFIG ? {
    allowJs: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler
  } : ts.parseJsonConfigFileContent(ts.readConfigFile(config, ts.sys.readFile).config ?? {}, ts.sys, dirname(config)).options;
  const created = {
    cache: ts.createModuleResolutionCache(config === NO_CONFIG ? dirname(file) : dirname(config), (name) => name, options),
    files: new Map,
    options: { ...options, allowJs: true }
  };
  resolvers.set(config, created);
  return created;
};
var resolveImport = (resolver, specifier, from) => {
  const resolved = ts.resolveModuleName(specifier, from, resolver.options, ts.sys, resolver.cache).resolvedModule;
  if (!resolved || resolved.isExternalLibraryImport || resolved.resolvedFileName.endsWith(".d.ts") || !SOURCE_EXTENSIONS.has(extname(resolved.resolvedFileName)))
    return null;
  return resolve(resolved.resolvedFileName);
};
var toEdges = (resolver, file, raw) => raw.flatMap((entry) => {
  const target = resolveImport(resolver, entry.specifier, file);
  return target && target !== file ? [{ ...entry, target }] : [];
});
var edgesOf = (resolver, file) => {
  let stats;
  try {
    stats = statSync(file);
  } catch {
    resolver.files.delete(file);
    return [];
  }
  const known = resolver.files.get(file);
  if (known && known.mtimeMs === stats.mtimeMs && known.size === stats.size)
    return known.edges;
  let text;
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
var resolveFromFile = (specifier, file) => resolveImport(resolverFor(file), specifier, file);
var pathTo = (previous, last) => {
  const path = [last];
  for (let step = previous.get(last);step; step = previous.get(step))
    path.unshift(step);
  return path;
};
var shortestPathBack = (file, start, search) => {
  const resolver = resolverFor(file);
  const previous = new Map([[start, null]]);
  const followed = (edge) => search.dynamic || !edge.dynamic;
  const expand = (current) => {
    const edges = edgesOf(resolver, current).filter(followed);
    if (edges.some((edge) => edge.target === file))
      return { back: [...pathTo(previous, current), file], next: [] };
    const unseen = edges.map((edge) => edge.target).filter((target) => !previous.has(target));
    unseen.forEach((target) => previous.set(target, current));
    return { back: null, next: unseen };
  };
  const level = (frontier) => {
    const next = [];
    for (const current of frontier) {
      const step = expand(current);
      if (step.back)
        return { back: step.back, next };
      next.push(...step.next);
    }
    return { back: null, next };
  };
  let frontier = [start];
  for (let depth = 1;frontier.length > 0 && depth <= search.maxDepth; depth++) {
    const reached = level(frontier);
    if (reached.back)
      return reached.back;
    frontier = reached.next;
  }
  return null;
};

// src/rules/no-cycle.ts
var loadsValues = (node) => {
  if (node.type === "ImportExpression")
    return true;
  if (node.type === "ImportDeclaration")
    return node.importKind !== "type" && (node.specifiers.length === 0 || node.specifiers.some((specifier) => specifier.type !== "ImportSpecifier" || specifier.importKind !== "type"));
  if (node.exportKind === "type")
    return false;
  if (node.type === "ExportAllDeclaration")
    return true;
  return node.specifiers.length === 0 || node.specifiers.some((specifier) => specifier.exportKind !== "type");
};
var sourceOf = (node) => {
  const { source } = node;
  if (!source)
    return null;
  if (source.type === "Literal" && typeof source.value === "string")
    return source.value;
  if (source.type === "TemplateLiteral" && source.expressions.length === 0 && source.quasis[0])
    return source.quasis[0].value.cooked;
  return null;
};
var noCycle = createRule({
  create(context, [options]) {
    const file = resolve2(context.physicalFilename);
    if (context.physicalFilename === "<text>")
      return {};
    const maxDepth = typeof options?.maxDepth === "number" ? options.maxDepth : Infinity;
    const dynamic = !options?.allowUnsafeDynamicCyclicDependency;
    const root = context.cwd;
    const shown = (path) => relative(root, path) || path;
    const check = (node) => {
      if (!loadsValues(node))
        return;
      if (node.type === "ImportExpression" && !dynamic)
        return;
      const specifier = sourceOf(node);
      if (specifier === null)
        return;
      const target = resolveFromFile(specifier, file);
      if (!target || target === file)
        return;
      const back = shortestPathBack(file, target, { dynamic, maxDepth });
      if (!back)
        return;
      context.report({
        data: { loop: [file, ...back].map(shown).join(" \u2192 ") },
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
      description: "Forbid imports that lead back to the importing module, resolved as the project's TypeScript resolves them"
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
              { enum: ["\u221E"], type: "string" }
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

// src/rules/explicit-object-types.ts
var explicitObjectTypes = createRule({
  create(context) {
    const isObjectLiteral = (node) => node !== null && node !== undefined && node.type === "ObjectExpression";
    return {
      VariableDeclarator(node) {
        if (!node.init)
          return;
        if (node.id.type === "Identifier" && node.id.typeAnnotation)
          return;
        if (isObjectLiteral(node.init) && node.id.type === "Identifier") {
          context.report({
            messageId: "objectLiteralNeedsType",
            node: node.id
          });
          return;
        }
        if (node.init.type !== "ArrayExpression") {
          return;
        }
        const hasObjectLiteral = node.init.elements.some((element) => {
          if (!element || element.type === "SpreadElement")
            return false;
          return isObjectLiteral(element);
        });
        if (hasObjectLiteral && node.id.type === "Identifier") {
          context.report({
            messageId: "arrayOfObjectLiteralsNeedsType",
            node: node.id
          });
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require explicit type annotations for object literals and arrays of object literals"
    },
    messages: {
      arrayOfObjectLiteralsNeedsType: "Array of object literals must have an explicit type annotation.",
      objectLiteralNeedsType: "Object literal must have an explicit type annotation."
    },
    schema: [],
    type: "problem"
  },
  name: "explicit-object-types"
});

// src/rules/sort-keys-fixable.ts
import * as ts2 from "typescript";
var SORT_BEFORE = -1;
var LAST_ENTRY = -1;
var PURE_CONSTRUCTORS = new Set(["Date"]);
var PURE_GLOBAL_IDENTIFIERS = new Set([
  "Array",
  "BigInt",
  "Boolean",
  "Date",
  "Function",
  "JSON",
  "Map",
  "Math",
  "Number",
  "Object",
  "Promise",
  "RegExp",
  "Set",
  "String",
  "Symbol",
  "URL",
  "globalThis",
  "undefined"
]);
var PURE_GLOBAL_FUNCTIONS = new Set([
  "Boolean",
  "Number",
  "String",
  "decodeURI",
  "decodeURIComponent",
  "encodeURI",
  "encodeURIComponent",
  "isFinite",
  "isNaN",
  "parseFloat",
  "parseInt"
]);
var PURE_MEMBER_METHODS = new Set([
  "toString",
  "valueOf",
  "at",
  "charAt",
  "charCodeAt",
  "codePointAt",
  "endsWith",
  "includes",
  "indexOf",
  "lastIndexOf",
  "match",
  "matchAll",
  "normalize",
  "padEnd",
  "padStart",
  "repeat",
  "replace",
  "replaceAll",
  "search",
  "slice",
  "split",
  "startsWith",
  "substr",
  "substring",
  "toLocaleLowerCase",
  "toLocaleUpperCase",
  "toLowerCase",
  "toUpperCase",
  "trim",
  "trimEnd",
  "trimStart",
  "exec",
  "test",
  "toExponential",
  "toFixed",
  "toPrecision",
  "isInteger",
  "isSafeInteger",
  "getDate",
  "getDay",
  "getFullYear",
  "getHours",
  "getMilliseconds",
  "getMinutes",
  "getMonth",
  "getSeconds",
  "getTime",
  "getTimezoneOffset",
  "getUTCDate",
  "getUTCDay",
  "getUTCFullYear",
  "getUTCHours",
  "getUTCMilliseconds",
  "getUTCMinutes",
  "getUTCMonth",
  "getUTCSeconds",
  "toDateString",
  "toISOString",
  "toJSON",
  "toLocaleDateString",
  "toLocaleString",
  "toLocaleTimeString",
  "toTimeString",
  "toUTCString",
  "abs",
  "acos",
  "acosh",
  "asin",
  "asinh",
  "atan",
  "atan2",
  "atanh",
  "cbrt",
  "ceil",
  "clz32",
  "cos",
  "cosh",
  "exp",
  "expm1",
  "floor",
  "fround",
  "hypot",
  "log",
  "log10",
  "log1p",
  "log2",
  "max",
  "min",
  "pow",
  "round",
  "sign",
  "sin",
  "sinh",
  "sqrt",
  "tan",
  "tanh",
  "trunc",
  "entries",
  "fromEntries",
  "getOwnPropertyNames",
  "getOwnPropertySymbols",
  "getPrototypeOf",
  "hasOwn",
  "isArray",
  "keys",
  "values",
  "concat",
  "join",
  "every",
  "filter",
  "find",
  "findIndex",
  "findLast",
  "findLastIndex",
  "flatMap",
  "map",
  "reduce",
  "reduceRight",
  "some",
  "sort",
  "parse",
  "stringify"
]);
var hasDuplicateNames = (names) => {
  const seen = new Set;
  const nonNullNames = names.flatMap((name) => name === null ? [] : [name]);
  for (const name of nonNullNames) {
    if (seen.has(name)) {
      return true;
    }
    seen.add(name);
  }
  return false;
};
var getStaticPropertyKeyName = (property) => {
  if (property.key.type === "Identifier")
    return property.key.name;
  if (property.key.type === "Literal") {
    const { value } = property.key;
    return typeof value === "string" ? value : String(value);
  }
  return null;
};
var isAccessorPairOnly = (kinds) => kinds.length === 2 && kinds.includes("get") && kinds.includes("set");
var hasDuplicatePropertyNames = (properties) => {
  const kindsByName = new Map;
  properties.forEach((property) => {
    if (property.type !== "Property")
      return;
    const keyName = getStaticPropertyKeyName(property);
    if (keyName === null)
      return;
    const kinds = kindsByName.get(keyName) ?? [];
    kinds.push(property.kind);
    kindsByName.set(keyName, kinds);
  });
  return [...kindsByName.values()].some((kinds) => kinds.length > 1 && !isAccessorPairOnly(kinds));
};
var sortKeysFixable = createRule({
  create(context) {
    const { sourceCode } = context;
    const [option] = context.options;
    const topLevelBindings = new Map;
    const pureFunctionCache = new Map;
    const pureFunctionInProgress = new Set;
    const order = option && option.order ? option.order : "asc";
    const caseSensitive = option && typeof option.caseSensitive === "boolean" ? option.caseSensitive : false;
    const natural = option && typeof option.natural === "boolean" ? option.natural : false;
    const minKeys = option && typeof option.minKeys === "number" ? option.minKeys : 2;
    const variablesBeforeFunctions = option && typeof option.variablesBeforeFunctions === "boolean" ? option.variablesBeforeFunctions : false;
    const pureImports = new Set(option && Array.isArray(option.pureImports) ? option.pureImports : []);
    const parserServices = sourceCode.parserServices ?? null;
    const tsProgram = parserServices && "program" in parserServices ? parserServices.program : null;
    const tsChecker = tsProgram ? tsProgram.getTypeChecker() : null;
    const esTreeNodeToTSNodeMap = parserServices && "esTreeNodeToTSNodeMap" in parserServices ? parserServices.esTreeNodeToTSNodeMap : null;
    const importedCallPurityCache = new Map;
    const importedCallPurityInProgress = new Set;
    const compareKeys = (keyLeft, keyRight) => {
      let left = keyLeft;
      let right = keyRight;
      if (!caseSensitive) {
        left = left.toLowerCase();
        right = right.toLowerCase();
      }
      if (natural) {
        return left.localeCompare(right, undefined, {
          numeric: true
        });
      }
      return left.localeCompare(right);
    };
    const addImportBindings = (statement) => {
      if (statement.specifiers.length === 0) {
        return;
      }
      for (const specifier of statement.specifiers) {
        topLevelBindings.set(specifier.local.name, {
          kind: "import"
        });
      }
    };
    const addVariableBinding = (declaration) => {
      if (declaration.id.type !== "Identifier" || !declaration.init) {
        return;
      }
      if (declaration.init.type === "ArrowFunctionExpression" || declaration.init.type === "FunctionExpression") {
        topLevelBindings.set(declaration.id.name, {
          kind: "function",
          node: declaration.init
        });
        return;
      }
      topLevelBindings.set(declaration.id.name, {
        kind: "value",
        node: declaration.init
      });
    };
    const addTopLevelBindings = (statement) => {
      let inner = statement;
      if (inner.type === "ExportNamedDeclaration" && inner.declaration) {
        inner = inner.declaration;
      } else if (inner.type === "ExportDefaultDeclaration" && (inner.declaration.type === "FunctionDeclaration" || inner.declaration.type === "ClassDeclaration")) {
        inner = inner.declaration;
      }
      if (inner.type === "ImportDeclaration") {
        addImportBindings(inner);
        return;
      }
      if (inner.type === "FunctionDeclaration" && inner.id) {
        topLevelBindings.set(inner.id.name, {
          kind: "function",
          node: inner
        });
        return;
      }
      if (inner.type !== "VariableDeclaration" || inner.kind !== "const") {
        return;
      }
      for (const declaration of inner.declarations) {
        addVariableBinding(declaration);
      }
    };
    for (const statement of sourceCode.ast.body) {
      addTopLevelBindings(statement);
    }
    const addBoundIdentifiers = (node, stableLocals) => {
      if (!node) {
        return;
      }
      switch (node.type) {
        case "Identifier":
          stableLocals.add(node.name);
          return;
        case "AssignmentPattern":
          addBoundIdentifiers(node.left, stableLocals);
          return;
        case "RestElement":
          addBoundIdentifiers(node.argument, stableLocals);
          return;
        case "ArrayPattern":
          for (const element of node.elements.filter(Boolean)) {
            addBoundIdentifiers(element, stableLocals);
          }
          break;
        case "ObjectPattern":
          for (const property of node.properties) {
            const bindingNode = property.type === "RestElement" ? property.argument : property.value;
            addBoundIdentifiers(bindingNode, stableLocals);
          }
          break;
        default:
          break;
      }
    };
    const addFunctionParamBindings = (functionNode, stableLocals) => {
      for (const parameter of functionNode.params) {
        addBoundIdentifiers(parameter, stableLocals);
      }
    };
    const addAncestorConstBindings = (ancestor, node, stableLocals) => {
      const addDeclarationBindings = (statement) => {
        let inner = statement;
        if (inner.type === "ExportNamedDeclaration" && inner.declaration) {
          inner = inner.declaration;
        }
        if (inner.type !== "VariableDeclaration") {
          return;
        }
        for (const declaration of inner.declarations) {
          addBoundIdentifiers(declaration.id, stableLocals);
        }
      };
      for (const statement of ancestor.body) {
        if (statement.range[0] >= node.range[0]) {
          return;
        }
        addDeclarationBindings(statement);
      }
    };
    const addAncestorBindingsForNode = (ancestor, node, stableLocals) => {
      if (ancestor.type !== "Program" && ancestor.type !== "BlockStatement") {
        return;
      }
      addAncestorConstBindings(ancestor, node, stableLocals);
    };
    const addFunctionBindingsForAncestor = (ancestor, stableLocals) => {
      if (ancestor.type !== "FunctionDeclaration" && ancestor.type !== "FunctionExpression" && ancestor.type !== "ArrowFunctionExpression") {
        return;
      }
      addFunctionParamBindings(ancestor, stableLocals);
    };
    const addForStatementBindings = (ancestor, stableLocals) => {
      if (ancestor.type !== "ForOfStatement" && ancestor.type !== "ForInStatement" && ancestor.type !== "ForStatement") {
        return;
      }
      const left = ancestor.type === "ForStatement" ? ancestor.init : ancestor.left;
      if (!left)
        return;
      if (left.type !== "VariableDeclaration") {
        addBoundIdentifiers(left, stableLocals);
        return;
      }
      left.declarations.forEach((declaration) => addBoundIdentifiers(declaration.id, stableLocals));
    };
    const addCatchClauseBindings = (ancestor, stableLocals) => {
      if (ancestor.type !== "CatchClause" || !ancestor.param)
        return;
      addBoundIdentifiers(ancestor.param, stableLocals);
    };
    const getStableLocalsForNode = (node) => {
      const stableLocals = new Set;
      const ancestors = sourceCode.getAncestors(node);
      for (const ancestor of ancestors) {
        addFunctionBindingsForAncestor(ancestor, stableLocals);
        addForStatementBindings(ancestor, stableLocals);
        addCatchClauseBindings(ancestor, stableLocals);
      }
      for (const ancestor of ancestors) {
        addAncestorBindingsForNode(ancestor, node, stableLocals);
      }
      stableLocals.add("this");
      return stableLocals;
    };
    const getStaticMemberName = (memberExpression) => {
      if (!memberExpression.computed && memberExpression.property.type === "Identifier") {
        return memberExpression.property.name;
      }
      if (memberExpression.computed && memberExpression.property.type === "Literal" && typeof memberExpression.property.value === "string") {
        return memberExpression.property.value;
      }
      return null;
    };
    const isStableIdentifier = (name, stableLocals) => {
      if (PURE_GLOBAL_IDENTIFIERS.has(name)) {
        return true;
      }
      if (stableLocals.has(name)) {
        return true;
      }
      const binding = topLevelBindings.get(name);
      if (!binding) {
        return false;
      }
      if (binding.kind === "import") {
        return true;
      }
      if (binding.kind === "value") {
        return isPureRuntimeExpression(binding.node, stableLocals);
      }
      return false;
    };
    const isPureLocalVariableStatement = (statement, stableLocals) => {
      for (const declaration of statement.declarations) {
        if (declaration.init && !isPureRuntimeExpression(declaration.init, stableLocals)) {
          return false;
        }
        addBoundIdentifiers(declaration.id, stableLocals);
      }
      return true;
    };
    const isPureLocalAssignment = (expression, stableLocals) => {
      if (expression.type !== "AssignmentExpression")
        return false;
      if (expression.operator !== "=") {}
      if (expression.left.type !== "Identifier")
        return false;
      if (!stableLocals.has(expression.left.name))
        return false;
      return isPureRuntimeExpression(expression.right, stableLocals);
    };
    const isPureFunctionStatement = (statement, stableLocals) => {
      if (statement.type === "ReturnStatement") {
        return !statement.argument || isPureRuntimeExpression(statement.argument, stableLocals);
      }
      if (statement.type === "VariableDeclaration") {
        return isPureLocalVariableStatement(statement, stableLocals);
      }
      if (statement.type === "ExpressionStatement") {
        return isPureLocalAssignment(statement.expression, stableLocals);
      }
      if (statement.type === "IfStatement") {
        if (!isPureRuntimeExpression(statement.test, stableLocals)) {
          return false;
        }
        if (!isPureFunctionBranch(statement.consequent, new Set(stableLocals))) {
          return false;
        }
        return !statement.alternate || isPureFunctionBranch(statement.alternate, new Set(stableLocals));
      }
      if (statement.type === "BlockStatement") {
        return isPureFunctionBody(statement, new Set(stableLocals));
      }
      return false;
    };
    const isPureFunctionBranch = (statement, stableLocals) => {
      if (statement.type === "BlockStatement") {
        return isPureFunctionBody(statement, stableLocals);
      }
      return isPureFunctionStatement(statement, stableLocals);
    };
    const isPureFunctionBody = (body, stableLocals) => {
      for (const statement of body.body) {
        if (!isPureFunctionStatement(statement, stableLocals)) {
          return false;
        }
      }
      return true;
    };
    const isPureTopLevelFunction = (functionNode) => {
      const cached = pureFunctionCache.get(functionNode);
      if (cached !== undefined) {
        return cached;
      }
      if (pureFunctionInProgress.has(functionNode)) {
        return false;
      }
      pureFunctionInProgress.add(functionNode);
      const stableLocals = new Set;
      addFunctionParamBindings(functionNode, stableLocals);
      const isPure = functionNode.body.type === "BlockStatement" ? isPureFunctionBody(functionNode.body, stableLocals) : isPureRuntimeExpression(functionNode.body, stableLocals);
      pureFunctionInProgress.delete(functionNode);
      pureFunctionCache.set(functionNode, isPure);
      return isPure;
    };
    const ASSIGNMENT_OPERATOR_KINDS = new Set([
      ts2.SyntaxKind.EqualsToken,
      ts2.SyntaxKind.PlusEqualsToken,
      ts2.SyntaxKind.MinusEqualsToken,
      ts2.SyntaxKind.AsteriskEqualsToken,
      ts2.SyntaxKind.AsteriskAsteriskEqualsToken,
      ts2.SyntaxKind.SlashEqualsToken,
      ts2.SyntaxKind.PercentEqualsToken,
      ts2.SyntaxKind.AmpersandEqualsToken,
      ts2.SyntaxKind.BarEqualsToken,
      ts2.SyntaxKind.CaretEqualsToken,
      ts2.SyntaxKind.LessThanLessThanEqualsToken,
      ts2.SyntaxKind.GreaterThanGreaterThanEqualsToken,
      ts2.SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken,
      ts2.SyntaxKind.AmpersandAmpersandEqualsToken,
      ts2.SyntaxKind.BarBarEqualsToken,
      ts2.SyntaxKind.QuestionQuestionEqualsToken
    ]);
    const addTsBoundIdentifiers = (node, stableLocals) => {
      if (node.kind === ts2.SyntaxKind.OmittedExpression) {
        return;
      }
      if (ts2.isIdentifier(node)) {
        stableLocals.add(node.text);
        return;
      }
      if (ts2.isBindingElement(node)) {
        addTsBoundIdentifiers(node.name, stableLocals);
        return;
      }
      if (ts2.isObjectBindingPattern(node) || ts2.isArrayBindingPattern(node)) {
        node.elements.forEach((element) => addTsBoundIdentifiers(element, stableLocals));
      }
    };
    const getCalleeIdentifier = (callee) => {
      if (ts2.isIdentifier(callee)) {
        return callee;
      }
      if (ts2.isPropertyAccessExpression(callee) && ts2.isIdentifier(callee.name)) {
        return callee.name;
      }
      return null;
    };
    const getTsCalleePath = (callee) => {
      if (ts2.isParenthesizedExpression(callee)) {
        return getTsCalleePath(callee.expression);
      }
      if (ts2.isIdentifier(callee)) {
        return callee.text;
      }
      if (ts2.isPropertyAccessExpression(callee) && ts2.isIdentifier(callee.name)) {
        const objectPath = getTsCalleePath(callee.expression);
        return objectPath === null ? null : `${objectPath}.${callee.name.text}`;
      }
      return null;
    };
    const getFunctionLikeFromDeclaration = (declaration) => {
      if (ts2.isFunctionDeclaration(declaration)) {
        return declaration;
      }
      if (ts2.isVariableDeclaration(declaration) && declaration.initializer) {
        const init = declaration.initializer;
        if (ts2.isArrowFunction(init) || ts2.isFunctionExpression(init)) {
          return init;
        }
      }
      return null;
    };
    const isPureTsIdentifier = (identifier, stableLocals) => {
      const name = identifier.text;
      if (PURE_GLOBAL_IDENTIFIERS.has(name)) {
        return true;
      }
      if (stableLocals.has(name)) {
        return true;
      }
      if (!tsChecker) {
        return false;
      }
      const symbol = tsChecker.getSymbolAtLocation(identifier);
      if (!symbol) {
        return false;
      }
      const target = symbol.flags & ts2.SymbolFlags.Alias ? tsChecker.getAliasedSymbol(symbol) : symbol;
      const declaration = target.declarations?.[0];
      if (!declaration) {
        return false;
      }
      if (declaration.getSourceFile().isDeclarationFile) {
        return pureImports.has(name);
      }
      if (ts2.isVariableDeclaration(declaration) && declaration.initializer && declaration.parent && ts2.isVariableDeclarationList(declaration.parent) && declaration.parent.flags & ts2.NodeFlags.Const) {
        return isPureTsExpression(declaration.initializer, new Set);
      }
      if (ts2.isVariableDeclaration(declaration) || ts2.isFunctionDeclaration(declaration) || ts2.isClassDeclaration(declaration) || ts2.isParameter(declaration) || ts2.isBindingElement(declaration)) {
        return true;
      }
      return false;
    };
    const isPureTsLocalAssignment = (expression, stableLocals) => {
      if (!ts2.isBinaryExpression(expression))
        return false;
      if (!ASSIGNMENT_OPERATOR_KINDS.has(expression.operatorToken.kind))
        return false;
      if (!ts2.isIdentifier(expression.left))
        return false;
      if (!stableLocals.has(expression.left.text))
        return false;
      return isPureTsExpression(expression.right, stableLocals);
    };
    const isPureTsVariableStatement = (statement, stableLocals) => {
      for (const declaration of statement.declarationList.declarations) {
        if (declaration.initializer && !isPureTsExpression(declaration.initializer, stableLocals)) {
          return false;
        }
        addTsBoundIdentifiers(declaration.name, stableLocals);
      }
      return true;
    };
    const isPureTsStatement = (statement, stableLocals) => {
      if (ts2.isReturnStatement(statement)) {
        return !statement.expression || isPureTsExpression(statement.expression, stableLocals);
      }
      if (ts2.isVariableStatement(statement)) {
        return isPureTsVariableStatement(statement, stableLocals);
      }
      if (ts2.isExpressionStatement(statement)) {
        return isPureTsLocalAssignment(statement.expression, stableLocals);
      }
      if (ts2.isIfStatement(statement)) {
        if (!isPureTsExpression(statement.expression, stableLocals)) {
          return false;
        }
        const branchScope = new Set(stableLocals);
        if (!isPureTsStatementOrBlock(statement.thenStatement, branchScope)) {
          return false;
        }
        if (statement.elseStatement && !isPureTsStatementOrBlock(statement.elseStatement, new Set(stableLocals))) {
          return false;
        }
        return true;
      }
      if (ts2.isBlock(statement)) {
        return isPureTsBlock(statement, new Set(stableLocals));
      }
      return false;
    };
    const isPureTsStatementOrBlock = (statement, stableLocals) => {
      if (ts2.isBlock(statement)) {
        return isPureTsBlock(statement, stableLocals);
      }
      return isPureTsStatement(statement, stableLocals);
    };
    const isPureTsBlock = (block, stableLocals) => {
      for (const statement of block.statements) {
        if (!isPureTsStatement(statement, stableLocals)) {
          return false;
        }
      }
      return true;
    };
    const isPureTsFunction = (func) => {
      const cached = importedCallPurityCache.get(func);
      if (cached !== undefined) {
        return cached;
      }
      if (importedCallPurityInProgress.has(func)) {
        return false;
      }
      importedCallPurityInProgress.add(func);
      const stableLocals = new Set;
      for (const parameter of func.parameters) {
        addTsBoundIdentifiers(parameter.name, stableLocals);
      }
      let pure = false;
      if (func.body) {
        pure = ts2.isBlock(func.body) ? isPureTsBlock(func.body, stableLocals) : isPureTsExpression(func.body, stableLocals);
      }
      importedCallPurityInProgress.delete(func);
      importedCallPurityCache.set(func, pure);
      return pure;
    };
    const isPureTsCallExpression = (node, stableLocals) => {
      const argsArePure = node.arguments.every((argument) => {
        if (ts2.isSpreadElement(argument)) {
          return isPureTsExpression(argument.expression, stableLocals);
        }
        return isPureTsExpression(argument, stableLocals);
      });
      if (!argsArePure) {
        return false;
      }
      const calleePath = getTsCalleePath(node.expression);
      if (calleePath !== null && pureImports.has(calleePath)) {
        return true;
      }
      if (ts2.isPropertyAccessExpression(node.expression)) {
        const memberName = node.expression.name.text;
        if (PURE_MEMBER_METHODS.has(memberName)) {
          return isPureTsExpression(node.expression.expression, stableLocals);
        }
      }
      const calleeId = getCalleeIdentifier(node.expression);
      if (!calleeId) {
        return false;
      }
      if (PURE_GLOBAL_FUNCTIONS.has(calleeId.text)) {
        return true;
      }
      if (!tsChecker) {
        return false;
      }
      const symbol = tsChecker.getSymbolAtLocation(calleeId);
      if (!symbol) {
        return false;
      }
      const target = symbol.flags & ts2.SymbolFlags.Alias ? tsChecker.getAliasedSymbol(symbol) : symbol;
      const declaration = target.declarations?.[0];
      if (!declaration) {
        return false;
      }
      if (declaration.getSourceFile().isDeclarationFile) {
        return false;
      }
      const funcNode = getFunctionLikeFromDeclaration(declaration);
      if (!funcNode) {
        return false;
      }
      return isPureTsFunction(funcNode);
    };
    const isPureTsExpression = (node, stableLocals) => {
      if (!node) {
        return false;
      }
      if (ts2.isParenthesizedExpression(node) || ts2.isAsExpression(node) || ts2.isTypeAssertionExpression(node) || ts2.isNonNullExpression(node) || ts2.isSatisfiesExpression(node)) {
        return isPureTsExpression(node.expression, stableLocals);
      }
      if (ts2.isStringLiteral(node) || ts2.isNoSubstitutionTemplateLiteral(node) || ts2.isNumericLiteral(node) || ts2.isBigIntLiteral(node) || node.kind === ts2.SyntaxKind.TrueKeyword || node.kind === ts2.SyntaxKind.FalseKeyword || node.kind === ts2.SyntaxKind.NullKeyword) {
        return true;
      }
      if (ts2.isFunctionExpression(node) || ts2.isArrowFunction(node) || ts2.isClassExpression(node)) {
        return true;
      }
      if (node.kind === ts2.SyntaxKind.ThisKeyword) {
        return stableLocals.has("this");
      }
      if (ts2.isIdentifier(node)) {
        return isPureTsIdentifier(node, stableLocals);
      }
      if (ts2.isTemplateExpression(node)) {
        return node.templateSpans.every((span) => isPureTsExpression(span.expression, stableLocals));
      }
      if (ts2.isPrefixUnaryExpression(node) || ts2.isPostfixUnaryExpression(node)) {
        return isPureTsExpression(node.operand, stableLocals);
      }
      if (ts2.isTypeOfExpression(node) || ts2.isVoidExpression(node)) {
        return isPureTsExpression(node.expression, stableLocals);
      }
      if (ts2.isBinaryExpression(node)) {
        if (ASSIGNMENT_OPERATOR_KINDS.has(node.operatorToken.kind) || node.operatorToken.kind === ts2.SyntaxKind.CommaToken) {
          return false;
        }
        return isPureTsExpression(node.left, stableLocals) && isPureTsExpression(node.right, stableLocals);
      }
      if (ts2.isConditionalExpression(node)) {
        return isPureTsExpression(node.condition, stableLocals) && isPureTsExpression(node.whenTrue, stableLocals) && isPureTsExpression(node.whenFalse, stableLocals);
      }
      if (ts2.isArrayLiteralExpression(node)) {
        return node.elements.every((element) => {
          if (ts2.isSpreadElement(element)) {
            return isPureTsExpression(element.expression, stableLocals);
          }
          if (element.kind === ts2.SyntaxKind.OmittedExpression) {
            return false;
          }
          return isPureTsExpression(element, stableLocals);
        });
      }
      if (ts2.isObjectLiteralExpression(node)) {
        return node.properties.every((property) => {
          if (ts2.isShorthandPropertyAssignment(property)) {
            return isPureTsIdentifier(property.name, stableLocals);
          }
          if (ts2.isPropertyAssignment(property)) {
            if (ts2.isComputedPropertyName(property.name)) {
              return false;
            }
            return isPureTsExpression(property.initializer, stableLocals);
          }
          if (ts2.isMethodDeclaration(property)) {
            return !ts2.isComputedPropertyName(property.name);
          }
          return false;
        });
      }
      if (ts2.isPropertyAccessExpression(node)) {
        return isPureTsExpression(node.expression, stableLocals);
      }
      if (ts2.isElementAccessExpression(node)) {
        return isPureTsExpression(node.expression, stableLocals) && isPureTsExpression(node.argumentExpression, stableLocals);
      }
      if (ts2.isNewExpression(node)) {
        if (!ts2.isIdentifier(node.expression) || !PURE_CONSTRUCTORS.has(node.expression.text)) {
          return false;
        }
        return node.arguments?.every((argument) => {
          if (ts2.isSpreadElement(argument)) {
            return false;
          }
          return isPureTsExpression(argument, stableLocals);
        }) ?? true;
      }
      if (ts2.isCallExpression(node)) {
        return isPureTsCallExpression(node, stableLocals);
      }
      return false;
    };
    const getCalleePath = (node) => {
      if (node.type === "Identifier") {
        return node.name;
      }
      if (node.type === "ChainExpression") {
        return getCalleePath(node.expression);
      }
      if (node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier") {
        const objectPath = getCalleePath(node.object);
        return objectPath === null ? null : `${objectPath}.${node.property.name}`;
      }
      return null;
    };
    const isPureImportedCallExpression = (callExpression) => {
      if (!tsChecker || !esTreeNodeToTSNodeMap) {
        return false;
      }
      let calleeEsNode = null;
      if (callExpression.callee.type === "Identifier") {
        calleeEsNode = callExpression.callee;
      } else if (callExpression.callee.type === "MemberExpression" && !callExpression.callee.computed && callExpression.callee.property.type === "Identifier") {
        calleeEsNode = callExpression.callee.property;
      }
      if (!calleeEsNode) {
        return false;
      }
      const tsCallee = esTreeNodeToTSNodeMap.get(calleeEsNode);
      if (!tsCallee || !ts2.isIdentifier(tsCallee)) {
        return false;
      }
      const symbol = tsChecker.getSymbolAtLocation(tsCallee);
      if (!symbol) {
        return false;
      }
      const target = symbol.flags & ts2.SymbolFlags.Alias ? tsChecker.getAliasedSymbol(symbol) : symbol;
      const declaration = target.declarations?.[0];
      if (!declaration) {
        return false;
      }
      if (declaration.getSourceFile().isDeclarationFile) {
        return false;
      }
      const funcNode = getFunctionLikeFromDeclaration(declaration);
      if (!funcNode) {
        return false;
      }
      return isPureTsFunction(funcNode);
    };
    const isPureIdentifierCall = (callExpression) => {
      if (callExpression.callee.type !== "Identifier") {
        return false;
      }
      if (PURE_GLOBAL_FUNCTIONS.has(callExpression.callee.name)) {
        return true;
      }
      if (pureImports.has(callExpression.callee.name)) {
        return true;
      }
      const binding = topLevelBindings.get(callExpression.callee.name);
      if (binding?.kind === "function") {
        return isPureTopLevelFunction(binding.node);
      }
      return isPureImportedCallExpression(callExpression);
    };
    const isUnionType = (type) => Boolean(type.flags & ts2.TypeFlags.Union);
    const isObjectLikeType = (type) => {
      if (type.flags & (ts2.TypeFlags.Null | ts2.TypeFlags.Undefined | ts2.TypeFlags.Void)) {
        return false;
      }
      if (isUnionType(type)) {
        return type.types.every((member) => {
          if (member.flags & (ts2.TypeFlags.Null | ts2.TypeFlags.Undefined | ts2.TypeFlags.Void)) {
            return true;
          }
          return isObjectLikeType(member);
        });
      }
      return Boolean(type.flags & (ts2.TypeFlags.Object | ts2.TypeFlags.Intersection));
    };
    const callReturnsNominalInstance = (node) => {
      if (!tsChecker || !esTreeNodeToTSNodeMap)
        return false;
      const tsNode = esTreeNodeToTSNodeMap.get(node);
      if (!tsNode)
        return false;
      const type = tsChecker.getTypeAtLocation(tsNode);
      return isObjectLikeType(type);
    };
    const isEncapsulatedFreshExpression = (node, stableLocals) => {
      if (!node)
        return false;
      if (node.type === "TSAsExpression" || node.type === "TSTypeAssertion" || node.type === "TSNonNullExpression" || node.type === "TSSatisfiesExpression" || node.type === "TSInstantiationExpression") {
        return isEncapsulatedFreshExpression(node.expression, stableLocals);
      }
      if (node.type === "ObjectExpression" || node.type === "ArrayExpression") {
        return isPureRuntimeExpression(node, stableLocals);
      }
      if (node.type === "NewExpression") {
        return node.arguments.every((argument) => {
          if (argument.type === "SpreadElement") {
            return isPureRuntimeExpression(argument.argument, stableLocals);
          }
          return isPureRuntimeExpression(argument, stableLocals);
        });
      }
      if (node.type === "CallExpression") {
        const argsArePure = node.arguments.every((argument) => {
          if (argument.type === "SpreadElement") {
            return isPureRuntimeExpression(argument.argument, stableLocals);
          }
          return isPureRuntimeExpression(argument, stableLocals);
        });
        if (!argsArePure)
          return false;
        if (node.callee.type === "MemberExpression") {
          return isEncapsulatedFreshExpression(node.callee.object, stableLocals);
        }
        if (node.callee.type === "Identifier") {
          return callReturnsNominalInstance(node);
        }
      }
      return false;
    };
    const isPureRuntimeExpression = (node, stableLocals) => {
      if (!node || node.type === "PrivateIdentifier") {
        return false;
      }
      if (node.type === "TSAsExpression" || node.type === "TSTypeAssertion" || node.type === "TSNonNullExpression" || node.type === "TSSatisfiesExpression" || node.type === "TSInstantiationExpression") {
        return isPureRuntimeExpression(node.expression, stableLocals);
      }
      switch (node.type) {
        case "Identifier":
          return isStableIdentifier(node.name, stableLocals);
        case "Literal":
        case "FunctionExpression":
        case "ArrowFunctionExpression":
        case "ClassExpression":
          return true;
        case "ThisExpression":
          return stableLocals.has("this");
        case "ChainExpression":
          return isPureRuntimeExpression(node.expression, stableLocals);
        case "TemplateLiteral":
          return node.expressions.every((expression) => isPureRuntimeExpression(expression, stableLocals));
        case "UnaryExpression":
          return isPureRuntimeExpression(node.argument, stableLocals);
        case "BinaryExpression":
        case "LogicalExpression":
          return isPureRuntimeExpression(node.left, stableLocals) && isPureRuntimeExpression(node.right, stableLocals);
        case "ConditionalExpression":
          return isPureRuntimeExpression(node.test, stableLocals) && isPureRuntimeExpression(node.consequent, stableLocals) && isPureRuntimeExpression(node.alternate, stableLocals);
        case "ArrayExpression":
          return node.elements.every((element) => {
            if (!element) {
              return false;
            }
            if (element.type === "SpreadElement") {
              return isPureRuntimeExpression(element.argument, stableLocals);
            }
            return isPureRuntimeExpression(element, stableLocals);
          });
        case "ObjectExpression":
          return node.properties.every((property) => {
            if (property.type !== "Property" || property.computed || property.kind !== "init") {
              return false;
            }
            if (property.key.type !== "Identifier" && property.key.type !== "Literal") {
              return false;
            }
            if (property.method) {
              return true;
            }
            return isPureRuntimeExpression(property.value, stableLocals);
          });
        case "MemberExpression":
          return isPureRuntimeExpression(node.object, stableLocals) && (!node.computed || isPureRuntimeExpression(node.property, stableLocals));
        case "NewExpression": {
          const argsArePure = node.arguments.every((argument) => {
            if (argument.type === "SpreadElement") {
              return isPureRuntimeExpression(argument.argument, stableLocals);
            }
            return isPureRuntimeExpression(argument, stableLocals);
          });
          if (!argsArePure)
            return false;
          if (node.callee.type === "Identifier" && PURE_CONSTRUCTORS.has(node.callee.name)) {
            return true;
          }
          return true;
        }
        case "CallExpression": {
          const argsArePure = node.arguments.every((argument) => {
            if (argument.type === "SpreadElement") {
              return false;
            }
            return isPureRuntimeExpression(argument, stableLocals);
          });
          if (!argsArePure) {
            return false;
          }
          const calleePath = getCalleePath(node.callee);
          if (calleePath !== null && pureImports.has(calleePath)) {
            return true;
          }
          if (node.callee.type === "Identifier") {
            return isPureIdentifierCall(node) || callReturnsNominalInstance(node);
          }
          if (node.callee.type !== "MemberExpression") {
            return false;
          }
          const memberName = getStaticMemberName(node.callee);
          if (memberName && PURE_MEMBER_METHODS.has(memberName)) {
            return isPureRuntimeExpression(node.callee.object, stableLocals);
          }
          if (isEncapsulatedFreshExpression(node.callee.object, stableLocals)) {
            return true;
          }
          if (isPureRuntimeExpression(node.callee.object, stableLocals) && callReturnsNominalInstance(node)) {
            return true;
          }
          return isPureImportedCallExpression(node);
        }
        default:
          return false;
      }
    };
    const isSafeJSXAttributeValue = (value, scopeNode) => {
      if (value === null) {
        return true;
      }
      if (value.type === "Literal") {
        return true;
      }
      if (value.type !== "JSXExpressionContainer") {
        return false;
      }
      if (value.expression.type === "JSXEmptyExpression") {
        return false;
      }
      return isPureRuntimeExpression(value.expression, getStableLocalsForNode(scopeNode));
    };
    const isFunctionProperty = (prop) => {
      const { value } = prop;
      return Boolean(value) && (value.type === "FunctionExpression" || value.type === "ArrowFunctionExpression" || prop.method === true);
    };
    const getPropertyKeyName = (prop) => {
      const { key } = prop;
      if (key.type === "Identifier") {
        return key.name;
      }
      if (key.type === "Literal") {
        const { value } = key;
        if (typeof value === "string") {
          return value;
        }
        return String(value);
      }
      return "";
    };
    const getLeadingComments = (prop, prevProp) => {
      const comments = sourceCode.getCommentsBefore(prop);
      if (!prevProp || comments.length === 0) {
        return comments;
      }
      return comments.filter((comment) => comment.loc.start.line !== prevProp.loc.end.line);
    };
    const getTrailingComments = (prop, nextProp) => {
      const after = sourceCode.getCommentsAfter(prop).filter((comment) => comment.loc.start.line === prop.loc.end.line);
      if (!nextProp) {
        return after;
      }
      const beforeNext = sourceCode.getCommentsBefore(nextProp);
      const trailingOfPrev = beforeNext.filter((comment) => comment.loc.start.line === prop.loc.end.line);
      const newComments = trailingOfPrev.filter((comment) => !after.some((existing) => existing.range[0] === comment.range[0]));
      after.push(...newComments);
      return after;
    };
    const getChunkStart = (idx, fixableProps, rangeStart, fullStart) => {
      if (idx === 0) {
        return rangeStart;
      }
      const prevProp = fixableProps[idx - 1];
      const currentProp = fixableProps[idx];
      const prevTrailing = getTrailingComments(prevProp, currentProp);
      const prevEnd = prevTrailing.length > 0 ? prevTrailing[prevTrailing.length - 1].range[1] : prevProp.range[1];
      const allTokens = sourceCode.getTokensBetween(prevProp, currentProp, {
        includeComments: false
      });
      const tokenAfterPrev = allTokens.find((tok) => tok.range[0] >= prevEnd) ?? null;
      if (tokenAfterPrev && tokenAfterPrev.value === "," && tokenAfterPrev.range[1] <= fullStart) {
        return tokenAfterPrev.range[1];
      }
      return prevEnd;
    };
    const compareProps = (left, right) => {
      if (variablesBeforeFunctions) {
        const leftIsFunc = isFunctionProperty(left);
        const rightIsFunc = isFunctionProperty(right);
        if (leftIsFunc !== rightIsFunc) {
          return leftIsFunc ? 1 : SORT_BEFORE;
        }
      }
      let res = compareKeys(getPropertyKeyName(left), getPropertyKeyName(right));
      if (order === "desc") {
        res = -res;
      }
      return res;
    };
    const buildSortedText = (fixableProps, rangeStart) => {
      const chunks = [];
      for (let idx = 0;idx < fixableProps.length; idx++) {
        const prop = fixableProps[idx];
        const prevProp = idx > 0 ? fixableProps[idx - 1] : null;
        const nextProp = idx < fixableProps.length - 1 ? fixableProps[idx + 1] : null;
        const leading = getLeadingComments(prop, prevProp);
        const trailing = getTrailingComments(prop, nextProp);
        const fullStart = leading.length > 0 ? leading[0].range[0] : prop.range[0];
        const fullEnd = trailing.length > 0 ? trailing[trailing.length - 1].range[1] : prop.range[1];
        const chunkStart = getChunkStart(idx, fixableProps, rangeStart, fullStart);
        const text = sourceCode.text.slice(chunkStart, fullEnd);
        chunks.push({ prop, text });
      }
      const sorted = chunks.slice().sort((left, right) => compareProps(left.prop, right.prop));
      const firstPropLine = fixableProps[0].loc.start.line;
      const lastPropLine = fixableProps[fixableProps.length - 1].loc.start.line;
      const isMultiline = firstPropLine !== lastPropLine;
      let separator;
      if (isMultiline) {
        const col = fixableProps[0].loc.start.column;
        const prefix = sourceCode.text.slice(fixableProps[0].range[0] - col, fixableProps[0].range[0]);
        const indent = prefix.replace(/[^ \t]/gu, " ");
        separator = `,
${indent}`;
      } else {
        separator = ", ";
      }
      return sorted.map((chunk, idx) => {
        if (idx === 0) {
          const originalFirstChunk = chunks[0];
          const originalLeadingWs = originalFirstChunk.text.match(/^(\s*)/)?.[1] ?? "";
          const stripped = chunk.text.replace(/^\s*/, "");
          return originalLeadingWs + stripped;
        }
        const stripped = chunk.text.replace(/^\s*/, "");
        return separator + stripped;
      }).join("");
    };
    const checkObjectExpression = (node) => {
      if (node.properties.length < minKeys) {
        return;
      }
      const segments = node.properties.reduce((groups, property) => {
        const currentSegment = groups.at(LAST_ENTRY);
        if (property.type === "Property") {
          currentSegment?.push(property);
          return groups;
        }
        if (currentSegment && currentSegment.length > 0) {
          groups.push([]);
        }
        return groups;
      }, [[]]).filter((segment) => segment.length > 0);
      let autoFixable = true;
      const keys = node.properties.map((prop) => {
        if (prop.type !== "Property") {
          return { isFunction: false, keyName: null, node: prop };
        }
        if (prop.computed) {
          autoFixable = false;
        }
        let keyName = null;
        if (prop.key.type === "Identifier") {
          keyName = prop.key.name;
        } else if (prop.key.type === "Literal") {
          const { value } = prop.key;
          keyName = typeof value === "string" ? value : String(value);
        } else {
          autoFixable = false;
        }
        return {
          isFunction: isFunctionProperty(prop),
          keyName,
          node: prop
        };
      });
      if (hasDuplicatePropertyNames(node.properties)) {
        autoFixable = false;
      }
      const isSegmentFixable = (segment) => segment.filter((prop) => !isPureRuntimeExpression(prop.value, getStableLocalsForNode(prop))).length <= 1;
      const isSegmentSorted = (segment) => segment.every((prop, idx) => idx === 0 || compareProps(segment[idx - 1], prop) <= 0);
      let fixProvided = false;
      const createReportWithFix = (curr, shouldFix) => {
        context.report({
          fix: shouldFix ? (fixer) => {
            const fixes = segments.filter((segment) => segment.length >= minKeys && isSegmentFixable(segment) && !isSegmentSorted(segment)).map((segment) => {
              const [firstProp] = segment;
              const lastProp = segment[segment.length - 1];
              const firstLeading = getLeadingComments(firstProp, null);
              const [firstLeadingComment] = firstLeading;
              const rangeStart = firstLeadingComment ? firstLeadingComment.range[0] : firstProp.range[0];
              const lastTrailing = getTrailingComments(lastProp, null);
              const rangeEnd = lastTrailing.length > 0 ? lastTrailing[lastTrailing.length - 1].range[1] : lastProp.range[1];
              return fixer.replaceTextRange([rangeStart, rangeEnd], buildSortedText(segment, rangeStart));
            });
            return fixes.length > 0 ? fixes : null;
          } : null,
          messageId: "unsorted",
          node: curr.node.type === "Property" ? curr.node.key : curr.node
        });
        fixProvided = true;
      };
      keys.forEach((curr, idx) => {
        if (idx === 0) {
          return;
        }
        const prev = keys[idx - 1];
        if (!prev || !curr || prev.keyName === null || curr.keyName === null) {
          return;
        }
        const shouldFix = !fixProvided && autoFixable;
        if (variablesBeforeFunctions && prev.isFunction && !curr.isFunction) {
          createReportWithFix(curr, shouldFix);
          return;
        }
        if (variablesBeforeFunctions && prev.isFunction === curr.isFunction && compareKeys(prev.keyName, curr.keyName) > 0) {
          createReportWithFix(curr, shouldFix);
          return;
        }
        if (!variablesBeforeFunctions && compareKeys(prev.keyName, curr.keyName) > 0) {
          createReportWithFix(curr, shouldFix);
        }
      });
    };
    const checkJSXAttributeObject = (attr) => {
      const { value } = attr;
      if (value && value.type === "JSXExpressionContainer" && value.expression && value.expression.type === "ObjectExpression") {
        checkObjectExpression(value.expression);
      }
    };
    const getAttrName = (attr) => {
      if (attr.type !== "JSXAttribute" || attr.name.type !== "JSXIdentifier") {
        return "";
      }
      return attr.name.name;
    };
    const compareAttrNames = (nameLeft, nameRight) => {
      let res = compareKeys(nameLeft, nameRight);
      if (order === "desc") {
        res = -res;
      }
      return res;
    };
    const isOutOfOrder = (names) => names.some((currName, idx) => {
      if (idx === 0 || !currName) {
        return false;
      }
      const prevName = names[idx - 1];
      return prevName !== undefined && compareAttrNames(prevName, currName) > 0;
    });
    const checkJSXOpeningElement = (node) => {
      const attrs = node.attributes;
      if (attrs.length < minKeys) {
        return;
      }
      if (attrs.some((attr) => attr.type !== "JSXAttribute")) {
        return;
      }
      if (attrs.some((attr) => attr.type === "JSXAttribute" && attr.name.type !== "JSXIdentifier")) {
        return;
      }
      const names = attrs.map((attr) => getAttrName(attr));
      if (!isOutOfOrder(names)) {
        return;
      }
      if (hasDuplicateNames(names)) {
        context.report({
          messageId: "unsorted",
          node: attrs[0].type === "JSXAttribute" ? attrs[0].name : attrs[0]
        });
        return;
      }
      const impureAttrCount = attrs.filter((attr) => attr.type === "JSXAttribute" && !isSafeJSXAttributeValue(attr.value, attr)).length;
      if (impureAttrCount > 1) {
        context.report({
          messageId: "unsorted",
          node: attrs[0].type === "JSXAttribute" ? attrs[0].name : attrs[0]
        });
        return;
      }
      const braceConflict = attrs.find((currAttr, idx) => {
        if (idx === 0) {
          return false;
        }
        const prevAttr = attrs[idx - 1];
        if (!prevAttr) {
          return false;
        }
        const between = sourceCode.text.slice(prevAttr.range[1], currAttr.range[0]);
        return between.includes("{");
      });
      if (braceConflict) {
        context.report({
          messageId: "unsorted",
          node: braceConflict.type === "JSXAttribute" ? braceConflict.name : braceConflict
        });
        return;
      }
      const sortedAttrs = attrs.slice().sort((left, right) => compareAttrNames(getAttrName(left), getAttrName(right)));
      const [firstAttr] = attrs;
      const lastAttr = attrs[attrs.length - 1];
      if (!firstAttr || !lastAttr) {
        return;
      }
      const replacement = sortedAttrs.map((attr) => sourceCode.getText(attr)).join(" ");
      context.report({
        fix(fixer) {
          return fixer.replaceTextRange([firstAttr.range[0], lastAttr.range[1]], replacement);
        },
        messageId: "unsorted",
        node: firstAttr.type === "JSXAttribute" ? firstAttr.name : firstAttr
      });
    };
    return {
      JSXAttribute(node) {
        checkJSXAttributeObject(node);
      },
      JSXOpeningElement: checkJSXOpeningElement,
      ObjectExpression: checkObjectExpression
    };
  },
  defaultOptions: [{}],
  meta: {
    docs: {
      description: "enforce sorted keys in object literals with auto-fix (limited to simple cases, preserving comments). Uses type information to tell that calls to imported pure functions can be reordered; without it, such objects are left unsorted.",
      requiresTypeChecking: true
    },
    fixable: "code",
    messages: {
      unsorted: "Object keys are not sorted."
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          caseSensitive: {
            type: "boolean"
          },
          minKeys: {
            minimum: 2,
            type: "integer"
          },
          natural: {
            type: "boolean"
          },
          order: {
            enum: ["asc", "desc"],
            type: "string"
          },
          pureImports: {
            items: { type: "string" },
            type: "array",
            uniqueItems: true
          },
          variablesBeforeFunctions: {
            type: "boolean"
          }
        },
        type: "object"
      }
    ],
    type: "suggestion"
  },
  name: "sort-keys-fixable"
});

// src/rules/timestamp-with-timezone.ts
var timestampWithTimezone = createRule({
  create(context) {
    const declaresZone = (argument) => argument.type === "ObjectExpression" && argument.properties.some((property) => property.type === "Property" && !property.computed && (property.key.type === "Identifier" && property.key.name === "withTimezone" || property.key.type === "Literal" && property.key.value === "withTimezone") && property.value.type === "Literal" && property.value.value === true);
    return {
      CallExpression(node) {
        if (node.callee.type !== "Identifier" || node.callee.name !== "timestamp")
          return;
        const [options] = node.arguments;
        const settings = options?.type === "Literal" ? node.arguments[1] : options;
        if (settings !== undefined && settings.type !== "ObjectExpression")
          return;
        if (settings !== undefined && declaresZone(settings))
          return;
        context.report({
          fix: (fixer) => {
            if (settings === undefined) {
              const open = context.sourceCode.getLastToken(node);
              return open === null ? null : fixer.insertTextBefore(open, node.arguments.length > 0 ? ", { withTimezone: true }" : "{ withTimezone: true }");
            }
            if (settings.type !== "ObjectExpression")
              return null;
            const last = settings.properties.at(-1);
            return last === undefined ? fixer.replaceText(settings, "{ withTimezone: true }") : fixer.insertTextAfter(last, ", withTimezone: true");
          },
          messageId: "timestampNeedsZone",
          node
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require withTimezone on Drizzle timestamp columns, which hold instants"
    },
    fixable: "code",
    messages: {
      timestampNeedsZone: "A timestamp column holds an instant, so it needs `withTimezone: true`. Without it the value reads back shifted by the reading process's offset, and a deadline compared in JavaScript is wrong by that much."
    },
    schema: [],
    type: "problem"
  },
  name: "timestamp-with-timezone"
});

// src/rules/no-transition-cssproperties.ts
var getKeyName = (prop) => {
  if (prop.key.type === "Identifier") {
    return prop.key.name;
  }
  if (prop.key.type !== "Literal") {
    return null;
  }
  return typeof prop.key.value === "string" ? prop.key.value : String(prop.key.value);
};
var checkPropForTransition = (context, prop) => {
  if (prop.computed) {
    return;
  }
  const keyName = getKeyName(prop);
  if (keyName === "transition") {
    context.report({
      messageId: "forbiddenTransition",
      node: prop
    });
  }
};
var noTransitionCSSProperties = createRule({
  create(context) {
    const { sourceCode } = context;
    const isCSSPropertiesType = (typeAnnotation) => {
      if (typeAnnotation.type !== "TSTypeReference") {
        return false;
      }
      const { typeName } = typeAnnotation;
      if (typeName.type === "Identifier" && typeName.name === "CSSProperties") {
        return true;
      }
      return typeName.type === "TSQualifiedName" && typeName.right && typeName.right.type === "Identifier" && typeName.right.name === "CSSProperties";
    };
    return {
      VariableDeclarator(node) {
        if (!node.id || node.id.type !== "Identifier" || !node.id.typeAnnotation) {
          return;
        }
        const { typeAnnotation } = node.id.typeAnnotation;
        let isStyleType = isCSSPropertiesType(typeAnnotation);
        if (!isStyleType) {
          const annotationText = sourceCode.getText(node.id.typeAnnotation);
          isStyleType = annotationText.includes("CSSProperties");
        }
        if (!isStyleType) {
          return;
        }
        const { init } = node;
        if (!init || init.type !== "ObjectExpression") {
          return;
        }
        const properties = init.properties.filter((prop) => prop.type === "Property");
        properties.forEach((prop) => {
          checkPropForTransition(context, prop);
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Objects typed as CSSProperties must not include a 'transition' property as it conflicts with react-spring."
    },
    messages: {
      forbiddenTransition: "Objects typed as CSSProperties must not include a 'transition' property as it conflicts with react-spring."
    },
    schema: [],
    type: "problem"
  },
  name: "no-transition-cssproperties"
});

// src/rules/no-explicit-return-types.ts
var isAstNode = (value) => {
  if (value === null || typeof value !== "object" || !("type" in value)) {
    return false;
  }
  return typeof value.type === "string";
};
var collectNodeTypeReferences = (value, names, pending, seen) => {
  if (Array.isArray(value)) {
    pending.push(...value);
    return;
  }
  if (!isAstNode(value) || seen.has(value))
    return;
  seen.add(value);
  if (value.type === "TSTypeReference" && value.typeName.type === "Identifier") {
    names.add(value.typeName.name);
  }
  Object.entries(value).forEach(([key, child]) => {
    if (key !== "parent")
      pending.push(child);
  });
};
var noExplicitReturnTypes = createRule({
  create(context) {
    const hasSingleObjectReturn = (body) => {
      const returnStatements = body.body.filter((stmt) => stmt.type === "ReturnStatement");
      if (returnStatements.length !== 1) {
        return false;
      }
      const [returnStmt] = returnStatements;
      return returnStmt?.argument?.type === "ObjectExpression";
    };
    const getOwnName = (node) => {
      if (node.id)
        return node.id.name;
      const { parent } = node;
      if (parent.type === "VariableDeclarator" && parent.id.type === "Identifier") {
        return parent.id.name;
      }
      return;
    };
    const getDeclaringNode = (node) => {
      if (node.id)
        return node;
      const { parent } = node;
      if (parent.type === "VariableDeclarator")
        return parent.parent;
      return node;
    };
    const collectTypeReferenceNames = (root) => {
      const names = new Set;
      const pending = [root];
      const seen = new WeakSet;
      while (pending.length > 0) {
        collectNodeTypeReferences(pending.pop(), names, pending, seen);
      }
      return names;
    };
    const hasReturnOnlyTypeParameter = (node) => {
      const declaredTypeParams = node.typeParameters?.params;
      if (!declaredTypeParams || declaredTypeParams.length === 0) {
        return false;
      }
      const returnTypeNames = collectTypeReferenceNames(node.returnType);
      const parameterTypeNames = new Set(node.params.flatMap((parameter) => [
        ...collectTypeReferenceNames(parameter)
      ]));
      return declaredTypeParams.some((typeParam) => returnTypeNames.has(typeParam.name.name) && !parameterTypeNames.has(typeParam.name.name));
    };
    const referencesOwnName = (node) => {
      const ownName = getOwnName(node);
      if (!ownName)
        return false;
      const variable = context.sourceCode.getDeclaredVariables(getDeclaringNode(node)).find((candidate) => candidate.name === ownName);
      if (!variable)
        return false;
      return variable.references.some((reference) => reference.identifier.range[0] >= node.range[0] && reference.identifier.range[1] <= node.range[1]);
    };
    return {
      "FunctionDeclaration, FunctionExpression, ArrowFunctionExpression"(node) {
        const { returnType } = node;
        if (!returnType) {
          return;
        }
        const { typeAnnotation } = returnType;
        if (typeAnnotation && typeAnnotation.type === "TSTypePredicate") {
          return;
        }
        if (node.type === "ArrowFunctionExpression" && node.expression === true && node.body.type === "ObjectExpression") {
          return;
        }
        if (node.body && node.body.type === "BlockStatement" && hasSingleObjectReturn(node.body)) {
          return;
        }
        if (referencesOwnName(node)) {
          return;
        }
        if (hasReturnOnlyTypeParameter(node)) {
          return;
        }
        context.report({
          messageId: "noExplicitReturnType",
          node: returnType
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow explicit return type annotations on functions, except when the annotation is load-bearing: type predicates for type guards, inline object literal returns (e.g., style objects), recursive functions, or generics whose type parameter appears only in the return type."
    },
    messages: {
      noExplicitReturnType: "Explicit return types are disallowed; rely on TypeScript's inference instead."
    },
    schema: [],
    type: "suggestion"
  },
  name: "no-explicit-return-type"
});

// src/rules/max-jsx-nesting.ts
var isJSXAncestor = (node) => node.type === "JSXElement" || node.type === "JSXFragment";
var maxJSXNesting = createRule({
  create(context) {
    const [option] = context.options;
    const maxAllowed = typeof option === "number" ? option : 1;
    const getJSXNestingLevel = (node) => {
      let level = 1;
      let current = node.parent;
      while (current) {
        level += isJSXAncestor(current) ? 1 : 0;
        current = current.parent;
      }
      return level;
    };
    return {
      JSXElement(node) {
        const level = getJSXNestingLevel(node);
        if (level > maxAllowed) {
          context.report({
            data: { level, maxAllowed },
            messageId: "tooDeeplyNested",
            node
          });
        }
      }
    };
  },
  defaultOptions: [1],
  meta: {
    docs: {
      description: "Warn when JSX elements are nested too deeply, suggesting refactoring into a separate component."
    },
    messages: {
      tooDeeplyNested: "JSX element is nested too deeply ({{level}} levels, allowed is {{maxAllowed}} levels). Consider refactoring into a separate component."
    },
    schema: [
      {
        minimum: 1,
        type: "number"
      }
    ],
    type: "suggestion"
  },
  name: "max-jsxnesting"
});

// src/rules/seperate-style-files.ts
var seperateStyleFiles = createRule({
  create(context) {
    const { filename } = context;
    if (!filename.endsWith(".tsx") && !filename.endsWith(".jsx")) {
      return {};
    }
    return {
      VariableDeclarator(node) {
        if (!node.id || node.id.type !== "Identifier") {
          return;
        }
        const identifier = node.id;
        const idTypeAnnotation = identifier.typeAnnotation;
        if (!idTypeAnnotation || idTypeAnnotation.type !== "TSTypeAnnotation") {
          return;
        }
        const typeNode = idTypeAnnotation.typeAnnotation;
        if (!typeNode || typeNode.type !== "TSTypeReference") {
          return;
        }
        const typeNameNode = typeNode.typeName;
        let typeName = null;
        if (typeNameNode.type === "Identifier") {
          typeName = typeNameNode.name;
        } else if (typeNameNode.type === "TSQualifiedName") {
          const { right } = typeNameNode;
          typeName = right.name;
        }
        if (typeName === "CSSProperties") {
          context.report({
            data: {
              name: identifier.name,
              typeName
            },
            messageId: "moveToFile",
            node
          });
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Warn when a component file (.jsx or .tsx) contains a style object typed as CSSProperties. " + "Style objects should be moved to their own file under the style folder."
    },
    messages: {
      moveToFile: 'Style object "{{name}}" is typed as {{typeName}}. Move it to its own file under the style folder.'
    },
    schema: [],
    type: "suggestion"
  },
  name: "seperate-style-files"
});

// src/rules/no-unnecessary-key.ts
var isMapCallExpression = (node) => {
  if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") {
    return false;
  }
  const { property } = node.callee;
  return property.type === "Identifier" && property.name === "map" || property.type === "Literal" && property.value === "map";
};
var noUnnecessaryKey = createRule({
  create(context) {
    const getAncestors = (node) => {
      const ancestors = [];
      let current = node.parent;
      while (current) {
        ancestors.push(current);
        current = current.parent;
      }
      return ancestors;
    };
    const isInsideMapCall = (ancestors) => ancestors.some(isMapCallExpression);
    const isReturnedFromFunction = (ancestors) => ancestors.some((ancestor) => ancestor.type === "ReturnStatement");
    const checkJSXOpeningElement = (node) => {
      const keyAttribute = node.attributes.find((attr) => attr.type === "JSXAttribute" && attr.name.type === "JSXIdentifier" && attr.name.name === "key");
      if (!keyAttribute) {
        return;
      }
      const ancestors = getAncestors(node);
      if (isInsideMapCall(ancestors)) {
        return;
      }
      if (isReturnedFromFunction(ancestors)) {
        return;
      }
      context.report({
        messageId: "unnecessaryKey",
        node: keyAttribute
      });
    };
    return {
      JSXOpeningElement: checkJSXOpeningElement
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "enforce that the key prop is only used on components rendered as part of a mapping"
    },
    messages: {
      unnecessaryKey: "The key prop should only be used on elements that are directly rendered as part of an array mapping."
    },
    schema: [],
    type: "problem"
  },
  name: "no-unnecessary-key"
});

// src/rules/sort-exports.ts
var SORT_BEFORE2 = Number.parseInt("-1", 10);
var hasStringTypeProperty = (value) => {
  const maybeType = Reflect.get(value, "type");
  return typeof maybeType === "string";
};
var isNodeLike = (value) => value !== null && value !== undefined && typeof value === "object" && ("type" in value) && hasStringTypeProperty(value);
var shouldSkipNodeEntry = (key, value) => key === "parent" || value === null || value === undefined;
var visitNodeArray = (values, visit) => values.filter(isNodeLike).forEach(visit);
var visitNodeEntryValue = (value, visit) => {
  if (Array.isArray(value)) {
    visitNodeArray(value, visit);
    return;
  }
  if (isNodeLike(value)) {
    visit(value);
  }
};
var visitNodeEntries = (current, visit) => Object.entries(current).filter(([key, value]) => !shouldSkipNodeEntry(key, value)).forEach(([, value]) => {
  visitNodeEntryValue(value, visit);
});
var getVariableDeclaratorName = (declaration) => {
  if (declaration.declarations.length !== 1) {
    return null;
  }
  const [firstDeclarator] = declaration.declarations;
  if (firstDeclarator && firstDeclarator.id.type === "Identifier") {
    return firstDeclarator.id.name;
  }
  return null;
};
var getDeclarationName = (declaration) => {
  if (!declaration) {
    return null;
  }
  if (declaration.type === "VariableDeclaration") {
    return getVariableDeclaratorName(declaration);
  }
  if ((declaration.type === "FunctionDeclaration" || declaration.type === "ClassDeclaration") && declaration.id && declaration.id.type === "Identifier") {
    return declaration.id.name;
  }
  return null;
};
var getSpecifierName = (node) => {
  if (node.specifiers.length !== 1) {
    return null;
  }
  const [spec] = node.specifiers;
  if (!spec) {
    return null;
  }
  if (spec.exported.type === "Identifier") {
    return spec.exported.name;
  }
  if (spec.exported.type === "Literal" && typeof spec.exported.value === "string") {
    return spec.exported.value;
  }
  return null;
};
var getExportName = (node) => getDeclarationName(node.declaration) ?? getSpecifierName(node);
var isFixableExport = (exportNode) => {
  const { declaration } = exportNode;
  if (!declaration) {
    return exportNode.specifiers.length === 1;
  }
  if (declaration.type === "VariableDeclaration" && declaration.declarations.length === 1) {
    const [firstDecl] = declaration.declarations;
    return firstDecl !== undefined && firstDecl.id.type === "Identifier";
  }
  return (declaration.type === "FunctionDeclaration" || declaration.type === "ClassDeclaration") && declaration.id !== null && declaration.id.type === "Identifier";
};
var visitImmediateReferences = (node, onReference) => {
  if (!node) {
    return;
  }
  const visit = (current) => {
    if (!current) {
      return;
    }
    switch (current.type) {
      case "Identifier":
        onReference(current.name);
        return;
      case "FunctionDeclaration":
      case "FunctionExpression":
      case "ArrowFunctionExpression":
        return;
      case "CallExpression":
      case "NewExpression": {
        const runAtInit = (invoked) => {
          if (!invoked) {
            return;
          }
          if (invoked.type === "FunctionDeclaration" || invoked.type === "FunctionExpression" || invoked.type === "ArrowFunctionExpression") {
            visit(invoked.body);
            return;
          }
          visit(invoked);
        };
        runAtInit(current.callee);
        current.arguments.forEach(runAtInit);
        return;
      }
      case "MemberExpression":
        visit(current.object);
        if (current.computed) {
          visit(current.property);
        }
        return;
      case "Property":
        if (current.computed) {
          visit(current.key);
        }
        visit(current.value);
        return;
      case "PropertyDefinition":
        if (current.computed) {
          visit(current.key);
        }
        if (current.static) {
          visit(current.value);
        }
        return;
      case "MethodDefinition":
        if (current.computed) {
          visit(current.key);
        }
        return;
      case "StaticBlock":
        for (const statement of current.body) {
          visit(statement);
        }
        return;
    }
    visitNodeEntries(current, visit);
  };
  visit(node);
};
var getDeclarationDecorators = (declaration) => {
  if (declaration && "decorators" in declaration && Array.isArray(declaration.decorators)) {
    return declaration.decorators;
  }
  return [];
};
var getImmediateDependencyNames = (node) => {
  const names = new Set;
  const { declaration } = node;
  const addName = names.add.bind(names);
  const addDeclaratorDependencies = (declarator) => visitImmediateReferences(declarator.init, addName);
  const addClassElementDependencies = (element) => visitImmediateReferences(element, addName);
  if (!declaration) {
    return names;
  }
  if (declaration.type === "VariableDeclaration") {
    declaration.declarations.forEach(addDeclaratorDependencies);
    return names;
  }
  if (declaration.type === "ClassDeclaration") {
    visitImmediateReferences(declaration.superClass, addName);
    getDeclarationDecorators(declaration).forEach((decorator) => visitImmediateReferences(decorator, addName));
    declaration.body.body.forEach(addClassElementDependencies);
  }
  return names;
};
var sortExports = createRule({
  create(context) {
    const { sourceCode } = context;
    const [option] = context.options;
    const order = option && option.order ? option.order : "asc";
    const caseSensitive = option && typeof option.caseSensitive === "boolean" ? option.caseSensitive : false;
    const natural = option && typeof option.natural === "boolean" ? option.natural : false;
    const minKeys = option && typeof option.minKeys === "number" ? option.minKeys : 2;
    const variablesBeforeFunctions = option && typeof option.variablesBeforeFunctions === "boolean" ? option.variablesBeforeFunctions : false;
    const isAttachedToFollowing = (comment, followingStart) => {
      const between = sourceCode.getText().slice(comment.range[1], followingStart);
      return !/\n[^\S\n]*\n/.test(between);
    };
    const startsOwnLine = (comment) => {
      const previous = sourceCode.getTokenBefore(comment, {
        includeComments: true
      });
      if (!previous) {
        return true;
      }
      return /\n/.test(sourceCode.getText().slice(previous.range[1], comment.range[0]));
    };
    const getAttachedComments = (node) => {
      const comments = sourceCode.getCommentsBefore(node);
      const attached = [];
      let [followingStart] = node.range;
      for (let idx = comments.length - 1;idx >= 0; idx -= 1) {
        const comment = comments[idx];
        if (!comment || !startsOwnLine(comment) || !isAttachedToFollowing(comment, followingStart))
          break;
        attached.unshift(comment);
        [followingStart] = comment.range;
      }
      return attached;
    };
    const getNodeStart = (node) => {
      const declarationStart = getDeclarationDecorators(node.declaration).reduce((start, decorator) => Math.min(start, decorator.range[0]), node.range[0]);
      return getAttachedComments(node).reduce((start, comment) => Math.min(start, comment.range[0]), declarationStart);
    };
    const getTrailingComment = (node) => {
      const [next] = sourceCode.getCommentsAfter(node);
      if (!next) {
        return null;
      }
      const between = sourceCode.getText().slice(node.range[1], next.range[0]);
      return /\n/.test(between) ? null : next;
    };
    const getNodeEnd = (node) => getTrailingComment(node)?.range[1] ?? node.range[1];
    const getNodeText = (node) => sourceCode.getText().slice(getNodeStart(node), getNodeEnd(node));
    const generateExportText = (node) => {
      const declaration = sourceCode.getText().slice(getNodeStart(node), node.range[1]).trim().replace(/\s*;?\s*$/, ";");
      const trailing = getTrailingComment(node);
      return trailing ? `${declaration} ${sourceCode.getText(trailing)}` : declaration;
    };
    const compareStrings = (strLeft, strRight) => {
      let left = strLeft;
      let right = strRight;
      if (!caseSensitive) {
        left = left.toLowerCase();
        right = right.toLowerCase();
      }
      const cmp = natural ? left.localeCompare(right, undefined, { numeric: true }) : left.localeCompare(right);
      return order === "asc" ? cmp : -cmp;
    };
    const isFunctionExport = (node) => {
      const { declaration } = node;
      if (!declaration) {
        return false;
      }
      if (declaration.type === "FunctionDeclaration") {
        return true;
      }
      if (declaration.type !== "VariableDeclaration") {
        return false;
      }
      if (declaration.declarations.length !== 1) {
        return false;
      }
      const [firstDeclarator] = declaration.declarations;
      if (!firstDeclarator) {
        return false;
      }
      const { init } = firstDeclarator;
      if (!init) {
        return false;
      }
      return init.type === "FunctionExpression" || init.type === "ArrowFunctionExpression";
    };
    const sortComparator = (left, right) => {
      const kindA = left.node.exportKind ?? "value";
      const kindB = right.node.exportKind ?? "value";
      if (kindA !== kindB) {
        return kindA === "type" ? SORT_BEFORE2 : 1;
      }
      if (variablesBeforeFunctions && left.isFunction !== right.isFunction) {
        return left.isFunction ? 1 : SORT_BEFORE2;
      }
      return compareStrings(left.name, right.name);
    };
    const buildItems = (block) => block.map((node) => {
      const name = getExportName(node);
      if (!name) {
        return null;
      }
      const item = {
        isFunction: isFunctionExport(node),
        name,
        node,
        text: getNodeText(node)
      };
      return item;
    }).filter((item) => item !== null);
    const findFirstUnsorted = (items) => {
      let messageId = "alphabetical";
      const unsorted = items.some((current, idx) => {
        if (idx === 0) {
          return false;
        }
        const prev = items[idx - 1];
        if (!prev) {
          return false;
        }
        if (sortComparator(prev, current) <= 0) {
          return false;
        }
        if (variablesBeforeFunctions && prev.isFunction && !current.isFunction) {
          messageId = "variablesBeforeFunctions";
        }
        return true;
      });
      return unsorted ? messageId : null;
    };
    const hasForwardDependenciesInOrder = (items) => {
      const exportNames = items.map((item) => item.name);
      return items.some((item, idx) => {
        const laterNames = new Set(exportNames.slice(idx + 1));
        if (laterNames.size === 0) {
          return false;
        }
        const dependencies = getImmediateDependencyNames(item.node);
        for (const dependency of dependencies) {
          if (laterNames.has(dependency)) {
            return true;
          }
        }
        return false;
      });
    };
    const wouldCreateForwardDependencies = (items, sortedItems) => {
      const sortedIndices = new Map(sortedItems.map((item, idx) => [item.name, idx]));
      const exportNames = new Set(items.map((item) => item.name));
      return items.some((item) => {
        const itemIndex = sortedIndices.get(item.name);
        if (itemIndex === undefined) {
          return false;
        }
        const dependencies = getImmediateDependencyNames(item.node);
        for (const dependency of dependencies) {
          const dependencyIndex = exportNames.has(dependency) ? sortedIndices.get(dependency) : undefined;
          if (dependencyIndex !== undefined && itemIndex < dependencyIndex)
            return true;
        }
        return false;
      });
    };
    const processExportBlock = (block) => {
      if (block.length < minKeys) {
        return;
      }
      const items = buildItems(block);
      if (items.length < minKeys) {
        return;
      }
      const messageId = findFirstUnsorted(items);
      if (!messageId) {
        return;
      }
      if (hasForwardDependenciesInOrder(items)) {
        return;
      }
      const sortedItems = items.slice().sort(sortComparator);
      if (wouldCreateForwardDependencies(items, sortedItems)) {
        return;
      }
      const expectedOrder = sortedItems.map((item) => item.name).join(", ");
      const [firstNode] = block;
      const lastNode = block[block.length - 1];
      if (!firstNode || !lastNode) {
        return;
      }
      context.report({
        data: {
          expectedOrder
        },
        fix(fixer) {
          const fixableNodes = block.filter(isFixableExport);
          if (fixableNodes.length < minKeys) {
            return null;
          }
          const sortedText = sortedItems.map((item) => generateExportText(item.node)).join(`
`);
          const rangeStart = getNodeStart(firstNode);
          const rangeEnd = getNodeEnd(lastNode);
          const fullText = sourceCode.getText();
          const originalText = fullText.slice(rangeStart, rangeEnd);
          if (originalText === sortedText) {
            return null;
          }
          return fixer.replaceTextRange([rangeStart, rangeEnd], sortedText);
        },
        messageId,
        node: firstNode
      });
    };
    return {
      "Program:exit"(node) {
        const { body } = node;
        const block = [];
        body.forEach((stmt) => {
          if (stmt.type === "ExportNamedDeclaration" && !stmt.source && getExportName(stmt) !== null) {
            block.push(stmt);
            return;
          }
          if (block.length > 0) {
            processExportBlock(block);
            block.length = 0;
          }
        });
        if (block.length > 0) {
          processExportBlock(block);
        }
      }
    };
  },
  defaultOptions: [{}],
  meta: {
    docs: {
      description: "Enforce that top-level export declarations are sorted by exported name and, optionally, that variable exports come before function exports"
    },
    fixable: "code",
    messages: {
      alphabetical: "Export declarations are not sorted alphabetically. Expected order: {{expectedOrder}}.",
      variablesBeforeFunctions: "Non-function exports should come before function exports."
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          caseSensitive: {
            type: "boolean"
          },
          minKeys: {
            minimum: 2,
            type: "integer"
          },
          natural: {
            type: "boolean"
          },
          order: {
            enum: ["asc", "desc"],
            type: "string"
          },
          variablesBeforeFunctions: {
            type: "boolean"
          }
        },
        type: "object"
      }
    ],
    type: "suggestion"
  },
  name: "sort-exports"
});

// src/rules/localize-react-props.ts
import { AST_NODE_TYPES as AST_NODE_TYPES3 } from "@typescript-eslint/utils";
var localizeReactProps = createRule({
  create(context) {
    const candidateVariables = [];
    const getSingleSetElement = (set) => {
      for (const value of set) {
        return value;
      }
      return null;
    };
    const getRightmostJSXIdentifier = (name) => {
      let current = name;
      while (current.type === AST_NODE_TYPES3.JSXMemberExpression) {
        current = current.property;
      }
      if (current.type === AST_NODE_TYPES3.JSXIdentifier) {
        return current;
      }
      return null;
    };
    const getLeftmostJSXIdentifier = (name) => {
      let current = name;
      while (current.type === AST_NODE_TYPES3.JSXMemberExpression) {
        current = current.object;
      }
      if (current.type === AST_NODE_TYPES3.JSXIdentifier) {
        return current;
      }
      return null;
    };
    const getJSXElementName = (jsxElement) => {
      if (!jsxElement || !jsxElement.openingElement || !jsxElement.openingElement.name) {
        return "";
      }
      const nameNode = jsxElement.openingElement.name;
      if (nameNode.type === AST_NODE_TYPES3.JSXIdentifier) {
        return nameNode.name;
      }
      const rightmost = getRightmostJSXIdentifier(nameNode);
      if (rightmost) {
        return rightmost.name;
      }
      return "";
    };
    const isUseStateCall = (node) => node !== null && node.type === AST_NODE_TYPES3.CallExpression && node.callee !== null && (node.callee.type === AST_NODE_TYPES3.Identifier && node.callee.name === "useState" || node.callee.type === AST_NODE_TYPES3.MemberExpression && node.callee.property !== null && node.callee.property.type === AST_NODE_TYPES3.Identifier && node.callee.property.name === "useState");
    const isHookCall = (node) => node !== null && node.type === AST_NODE_TYPES3.CallExpression && node.callee !== null && node.callee.type === AST_NODE_TYPES3.Identifier && /^use[A-Z]/.test(node.callee.name) && node.callee.name !== "useState";
    const getJSXAncestor = (node) => {
      let current = node.parent;
      while (current) {
        if (current.type === AST_NODE_TYPES3.JSXElement) {
          return current;
        }
        current = current.parent;
      }
      return null;
    };
    const getTagNameFromOpening = (openingElement) => {
      const nameNode = openingElement.name;
      if (nameNode.type === AST_NODE_TYPES3.JSXIdentifier) {
        return nameNode.name;
      }
      const rightmost = getRightmostJSXIdentifier(nameNode);
      return rightmost ? rightmost.name : null;
    };
    const isProviderOrContext = (tagName) => tagName.endsWith("Provider") || tagName.endsWith("Context");
    const isValueAttributeOnProvider = (node) => node.type === AST_NODE_TYPES3.JSXAttribute && node.name && node.name.type === AST_NODE_TYPES3.JSXIdentifier && node.name.name === "value" && node.parent && node.parent.type === AST_NODE_TYPES3.JSXOpeningElement && (() => {
      const tagName = getTagNameFromOpening(node.parent);
      return tagName !== null && isProviderOrContext(tagName);
    })();
    const isContextProviderValueProp = (node) => {
      let current = node.parent;
      while (current) {
        if (isValueAttributeOnProvider(current)) {
          return true;
        }
        current = current.parent;
      }
      return false;
    };
    const isCustomJSXElement = (jsxElement) => {
      if (!jsxElement || !jsxElement.openingElement || !jsxElement.openingElement.name) {
        return false;
      }
      const nameNode = jsxElement.openingElement.name;
      if (nameNode.type === AST_NODE_TYPES3.JSXIdentifier) {
        return /^[A-Z]/.test(nameNode.name);
      }
      const leftmost = getLeftmostJSXIdentifier(nameNode);
      return leftmost !== null && /^[A-Z]/.test(leftmost.name);
    };
    const getComponentFunction = (node) => {
      let current = node;
      while (current) {
        if (current.type === AST_NODE_TYPES3.FunctionDeclaration || current.type === AST_NODE_TYPES3.FunctionExpression || current.type === AST_NODE_TYPES3.ArrowFunctionExpression) {
          return current;
        }
        current = current.parent;
      }
      return null;
    };
    const findVariableForIdentifier = (identifier) => {
      let scope = context.sourceCode.getScope(identifier);
      while (scope) {
        const found = scope.variables.find((variable) => variable.defs.some((def) => def.name === identifier));
        if (found) {
          return found;
        }
        scope = scope.upper ?? null;
      }
      return null;
    };
    const classifyReference = (reference, declarationId, jsxUsageSet) => {
      const { identifier } = reference;
      if (identifier === declarationId || isContextProviderValueProp(identifier)) {
        return false;
      }
      const jsxAncestor = getJSXAncestor(identifier);
      if (jsxAncestor && isCustomJSXElement(jsxAncestor)) {
        jsxUsageSet.add(jsxAncestor);
        return false;
      }
      return true;
    };
    const analyzeVariableUsage = (declarationId) => {
      const variable = findVariableForIdentifier(declarationId);
      if (!variable) {
        return {
          hasOutsideUsage: false,
          jsxUsageSet: new Set
        };
      }
      const jsxUsageSet = new Set;
      const hasOutsideUsage = variable.references.some((ref) => classifyReference(ref, declarationId, jsxUsageSet));
      return {
        hasOutsideUsage,
        jsxUsageSet
      };
    };
    const componentHookVars = new WeakMap;
    const getHookSet = (componentFunction) => {
      let hookSet = componentHookVars.get(componentFunction);
      if (!hookSet) {
        hookSet = new Set;
        componentHookVars.set(componentFunction, hookSet);
      }
      return hookSet;
    };
    const isRangeContained = (refRange, nodeRange) => refRange[0] >= nodeRange[0] && refRange[1] <= nodeRange[1];
    const variableHasReferenceInRange = (variable, nodeRange) => variable.references.some((reference) => reference.identifier.range !== undefined && isRangeContained(reference.identifier.range, nodeRange));
    const hasHookDependency = (node, hookSet) => {
      if (!node.range) {
        return false;
      }
      const nodeRange = node.range;
      let scope = context.sourceCode.getScope(node);
      while (scope) {
        const hookVars = scope.variables.filter((variable) => hookSet.has(variable.name));
        if (hookVars.some((variable) => variableHasReferenceInRange(variable, nodeRange))) {
          return true;
        }
        scope = scope.upper ?? null;
      }
      return false;
    };
    const processUseStateDeclarator = (node) => {
      if (!node.init || !isUseStateCall(node.init) || node.id.type !== AST_NODE_TYPES3.ArrayPattern || node.id.elements.length < 2) {
        return false;
      }
      const [stateElem, setterElem] = node.id.elements;
      if (!stateElem || stateElem.type !== AST_NODE_TYPES3.Identifier || !setterElem || setterElem.type !== AST_NODE_TYPES3.Identifier) {
        return false;
      }
      const stateVarName = stateElem.name;
      const setterVarName = setterElem.name;
      const stateUsage = analyzeVariableUsage(stateElem);
      const setterUsage = analyzeVariableUsage(setterElem);
      const stateExclusivelySingleJSX = !stateUsage.hasOutsideUsage && stateUsage.jsxUsageSet.size === 1;
      const setterExclusivelySingleJSX = !setterUsage.hasOutsideUsage && setterUsage.jsxUsageSet.size === 1;
      if (!stateExclusivelySingleJSX || !setterExclusivelySingleJSX) {
        return true;
      }
      const stateTarget = getSingleSetElement(stateUsage.jsxUsageSet);
      const setterTarget = getSingleSetElement(setterUsage.jsxUsageSet);
      if (stateTarget && stateTarget === setterTarget) {
        context.report({
          data: { setterVarName, stateVarName },
          messageId: "stateAndSetterToChild",
          node
        });
      }
      return true;
    };
    const processGeneralVariable = (node, componentFunction) => {
      if (!node.id || node.id.type !== AST_NODE_TYPES3.Identifier) {
        return;
      }
      const varName = node.id.name;
      if (node.init) {
        const hookSet = getHookSet(componentFunction);
        if (hasHookDependency(node.init, hookSet)) {
          return;
        }
      }
      const usage = analyzeVariableUsage(node.id);
      if (!usage.hasOutsideUsage && usage.jsxUsageSet.size === 1) {
        const target = getSingleSetElement(usage.jsxUsageSet);
        const componentName = getJSXElementName(target);
        candidateVariables.push({
          componentName,
          node,
          varName
        });
      }
    };
    return {
      "Program:exit"() {
        const groups = new Map;
        candidateVariables.forEach((candidate) => {
          const key = candidate.componentName;
          const existing = groups.get(key);
          if (existing) {
            existing.push(candidate);
          } else {
            groups.set(key, [candidate]);
          }
        });
        groups.forEach((candidates) => {
          if (candidates.length !== 1) {
            return;
          }
          const [candidate] = candidates;
          if (!candidate) {
            return;
          }
          context.report({
            data: { varName: candidate.varName },
            messageId: "variableToChild",
            node: candidate.node
          });
        });
      },
      VariableDeclarator(node) {
        const componentFunction = getComponentFunction(node);
        if (!componentFunction || !componentFunction.body)
          return;
        if (node.init && node.id && node.id.type === AST_NODE_TYPES3.Identifier && node.init.type === AST_NODE_TYPES3.CallExpression && isHookCall(node.init)) {
          const hookSet = getHookSet(componentFunction);
          hookSet.add(node.id.name);
        }
        const wasUseState = processUseStateDeclarator(node);
        if (!wasUseState) {
          processGeneralVariable(node, componentFunction);
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow variables that are only passed to a single custom child component. For useState, only report if both the state and its setter are exclusively passed to a single custom child. For general variables, only report if a given child receives exactly one such candidate \u2013 if two or more are passed to the same component type, they're assumed to be settings that belong on the parent."
    },
    messages: {
      stateAndSetterToChild: "State variable '{{stateVarName}}' and its setter '{{setterVarName}}' are only passed to a single custom child component. Consider moving the state into that component.",
      variableToChild: "Variable '{{varName}}' is only passed to a single custom child component. Consider moving it to that component."
    },
    schema: [],
    type: "suggestion"
  },
  name: "localize-react-props"
});

// src/rules/no-or-none-component.ts
var noOrNoneComponent = createRule({
  create(context) {
    return {
      ConditionalExpression(node) {
        const { alternate } = node;
        const isNullAlternate = alternate && alternate.type === "Literal" && alternate.value === null;
        const isUndefinedAlternate = alternate && alternate.type === "Identifier" && alternate.name === "undefined";
        if (!isNullAlternate && !isUndefinedAlternate) {
          return;
        }
        const { parent } = node;
        if (!parent || parent.type !== "JSXExpressionContainer") {
          return;
        }
        const containerParent = parent.parent;
        if (containerParent && containerParent.type !== "JSXAttribute") {
          context.report({
            messageId: "useLogicalAnd",
            node
          });
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Prefer using logical && operator over ternary with null/undefined for conditional JSX rendering."
    },
    messages: {
      useLogicalAnd: "Prefer using the logical '&&' operator instead of a ternary with null/undefined for conditional rendering."
    },
    schema: [],
    type: "suggestion"
  },
  name: "no-or-none-component"
});

// src/rules/no-button-navigation.ts
var LAST_ITEM = -1;
var EMPTY_DETECTION = {
  reason: null,
  sawAllowedLocationRead: false,
  sawHistoryCall: false
};
var emptyDetection = () => ({ ...EMPTY_DETECTION });
var isWindowLocationMember = (member) => {
  const { object } = member;
  if (object.type !== "MemberExpression")
    return false;
  return object.object.type === "Identifier" && object.object.name === "window" && object.property.type === "Identifier" && object.property.name === "location";
};
var isWindowHistoryMember = (member) => {
  const { object } = member;
  if (object.type !== "MemberExpression")
    return false;
  return object.object.type === "Identifier" && object.object.name === "window" && object.property.type === "Identifier" && object.property.name === "history";
};
var applyAssignment = (state, node) => {
  if (state.reason || node.left.type !== "MemberExpression")
    return;
  const { left } = node;
  if (left.object.type === "Identifier" && left.object.name === "window" && left.property.type === "Identifier" && left.property.name === "location") {
    state.reason = "assignment to window.location";
    return;
  }
  if (isWindowLocationMember(left)) {
    state.reason = "assignment to a window.location property";
  }
};
var applyCall = (state, node) => {
  if (node.callee.type !== "MemberExpression")
    return;
  const { callee } = node;
  if (!state.reason && callee.object.type === "Identifier" && callee.object.name === "window" && callee.property.type === "Identifier" && callee.property.name === "open") {
    state.reason = "window.open";
    return;
  }
  if (!state.reason && isWindowLocationMember(callee) && callee.property.type === "Identifier" && (callee.property.name === "assign" || callee.property.name === "replace")) {
    state.reason = `window.location.${callee.property.name}`;
    return;
  }
  if (isWindowHistoryMember(callee) && callee.property.type === "Identifier" && (callee.property.name === "pushState" || callee.property.name === "replaceState")) {
    state.sawHistoryCall = true;
  }
};
var applyLocationRead = (state, node) => {
  if (isWindowLocationMember(node) && node.property.type === "Identifier" && (node.property.name === "search" || node.property.name === "pathname" || node.property.name === "hash")) {
    state.sawAllowedLocationRead = true;
  }
};
var detectionReason = (state) => state.reason ?? (state.sawHistoryCall && !state.sawAllowedLocationRead ? "history.replaceState/pushState without reading window.location" : null);
var functionName = (node) => {
  if (node.type === "FunctionDeclaration")
    return node.id?.name ?? null;
  if (node.parent?.type === "VariableDeclarator" && node.parent.id.type === "Identifier") {
    return node.parent.id.name;
  }
  return null;
};
var isNavigationOnlyFunction = (node) => {
  if (node.body.type !== "BlockStatement")
    return true;
  const statements = node.body.body.filter((statement) => statement.type !== "EmptyStatement");
  if (statements.length !== 1)
    return false;
  const [statement] = statements;
  return statement?.type === "ExpressionStatement" || statement?.type === "ReturnStatement" && statement.argument !== null;
};
var clickAttribute = (node) => {
  if (node.parent?.type !== "JSXExpressionContainer")
    return null;
  const attribute = node.parent.parent;
  if (attribute?.type !== "JSXAttribute" || attribute.name.type !== "JSXIdentifier" || attribute.name.name !== "onClick") {
    return null;
  }
  const openingElement = attribute.parent;
  if (openingElement?.type !== "JSXOpeningElement" || openingElement.name.type !== "JSXIdentifier" || openingElement.name.name !== "button") {
    return null;
  }
  return attribute;
};
var buttonClickDirective = (node) => {
  if (node.rawName.toLowerCase() !== "button")
    return null;
  return node.startTag.attributes.find((attribute) => attribute.directive && attribute.key.name.name === "on" && attribute.key.argument?.type === "VIdentifier" && attribute.key.argument.name === "click") ?? null;
};
var isAstNode2 = (value) => {
  if (value === null || typeof value !== "object" || !("type" in value)) {
    return false;
  }
  return typeof value.type === "string";
};
var applyNamedNavigationCall = (state, call, navigationFunctions) => {
  if (call.callee.type !== "Identifier" || state.reason)
    return;
  const reason = navigationFunctions.get(call.callee.name);
  if (!reason)
    return;
  state.reason = `${call.callee.name} handler: ${reason}`;
};
var applyNamedNavigationIdentifier = (state, identifier, navigationFunctions) => {
  if (state.reason)
    return;
  const reason = navigationFunctions.get(identifier.name);
  if (!reason)
    return;
  state.reason = `${identifier.name} handler: ${reason}`;
};
var collectExpressionNavigation = (value, state, navigationFunctions, pending, seen) => {
  if (Array.isArray(value)) {
    pending.push(...value);
    return;
  }
  if (!isAstNode2(value) || seen.has(value))
    return;
  seen.add(value);
  if (value.type === "AssignmentExpression")
    applyAssignment(state, value);
  if (value.type === "CallExpression") {
    applyCall(state, value);
    applyNamedNavigationCall(state, value, navigationFunctions);
  }
  if (value.type === "Identifier") {
    applyNamedNavigationIdentifier(state, value, navigationFunctions);
  }
  if (value.type === "MemberExpression")
    applyLocationRead(state, value);
  Object.entries(value).forEach(([key, child]) => {
    if (!["parent", "loc", "range", "references"].includes(key)) {
      pending.push(child);
    }
  });
};
var expressionReason = (value, navigationFunctions) => {
  const state = emptyDetection();
  const seen = new WeakSet;
  const pending = [value];
  while (pending.length > 0) {
    collectExpressionNavigation(pending.pop(), state, navigationFunctions, pending, seen);
  }
  return detectionReason(state);
};
var noButtonNavigation = createRule({
  create(context) {
    const handlerStack = [];
    const functionStack = [];
    const navigationFunctions = new Map;
    const currentHandler = () => handlerStack.at(LAST_ITEM) ?? null;
    const currentFunction = () => functionStack.at(LAST_ITEM) ?? null;
    const activeStates = () => {
      const states = [];
      const handler = currentHandler();
      const functionState = currentFunction();
      if (handler)
        states.push(handler);
      if (functionState)
        states.push(functionState);
      return states;
    };
    const report = (node, reason) => {
      context.report({
        data: { reason },
        loc: node.loc,
        messageId: "noButtonNavigation"
      });
    };
    const enterClickHandler = (node) => {
      const attribute = clickAttribute(node);
      if (!attribute)
        return;
      handlerStack.push({ ...emptyDetection(), attribute });
    };
    const enterFunction = (node) => {
      functionStack.push({
        ...emptyDetection(),
        name: functionName(node)
      });
      if (node.type === "FunctionDeclaration")
        return;
      enterClickHandler(node);
    };
    const exitClickHandler = (node) => {
      const attribute = clickAttribute(node);
      if (!attribute)
        return;
      const handlerState = handlerStack.pop();
      const handlerReason = handlerState ? detectionReason(handlerState) : null;
      if (handlerReason)
        report(attribute, handlerReason);
    };
    const exitFunction = (node) => {
      const functionState = functionStack.pop();
      const reason = functionState ? detectionReason(functionState) : null;
      if (functionState?.name && reason && isNavigationOnlyFunction(node)) {
        navigationFunctions.set(functionState.name, reason);
      }
      if (node.type === "FunctionDeclaration")
        return;
      exitClickHandler(node);
    };
    const scriptVisitor = {
      ArrowFunctionExpression: enterFunction,
      "ArrowFunctionExpression:exit": exitFunction,
      AssignmentExpression(node) {
        activeStates().forEach((state) => applyAssignment(state, node));
      },
      CallExpression(node) {
        activeStates().forEach((state) => applyCall(state, node));
      },
      FunctionDeclaration: enterFunction,
      "FunctionDeclaration:exit": exitFunction,
      FunctionExpression: enterFunction,
      "FunctionExpression:exit": exitFunction,
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "onClick" || node.parent?.type !== "JSXOpeningElement" || node.parent.name.type !== "JSXIdentifier" || node.parent.name.name !== "button" || node.value?.type !== "JSXExpressionContainer" || node.value.expression?.type === "ArrowFunctionExpression" || node.value.expression?.type === "FunctionExpression") {
          return;
        }
        const reason = expressionReason(node.value.expression, navigationFunctions);
        if (reason)
          report(node, reason);
      },
      MemberExpression(node) {
        activeStates().forEach((state) => applyLocationRead(state, node));
      }
    };
    const { parserServices } = context.sourceCode;
    if (!parserServices || !("defineTemplateBodyVisitor" in parserServices) || typeof parserServices.defineTemplateBodyVisitor !== "function") {
      return scriptVisitor;
    }
    return parserServices.defineTemplateBodyVisitor({
      VElement(node) {
        const directive = buttonClickDirective(node);
        if (!directive)
          return;
        const reason = expressionReason(directive.value?.expression, navigationFunctions);
        if (reason)
          report(directive, reason);
      }
    }, scriptVisitor);
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require semantic links for navigation-only controls: anchors for external or new-tab destinations and framework router-link components for internal SPA routes."
    },
    messages: {
      noButtonNavigation: "Use a semantic link for navigation instead of a button: an <a> for external or new-tab destinations, or the framework router-link component for internal SPA routes. Detected: {{reason}}."
    },
    schema: [],
    type: "suggestion"
  },
  name: "no-button-navigation"
});

// src/rules/no-multi-style-objects.ts
var getPropertyName = (prop) => {
  const { key } = prop;
  if (key.type === "Identifier") {
    return key.name;
  }
  if (key.type === "Literal" && typeof key.value === "string") {
    return key.value;
  }
  return null;
};
var noMultiStyleObjects = createRule({
  create(context) {
    const checkObjectExpression = (node) => {
      if (!node.properties.length) {
        return;
      }
      const cssStyleProperties = node.properties.filter((prop) => {
        if (prop.type !== "Property") {
          return false;
        }
        const name = getPropertyName(prop);
        return name !== null && name.endsWith("Style");
      });
      if (cssStyleProperties.length > 1) {
        context.report({
          messageId: "noMultiStyleObjects",
          node
        });
      }
    };
    return {
      ExportDefaultDeclaration(node) {
        const { declaration } = node;
        if (declaration && declaration.type === "ObjectExpression") {
          checkObjectExpression(declaration);
        }
      },
      ReturnStatement(node) {
        const { argument } = node;
        if (argument && argument.type === "ObjectExpression") {
          checkObjectExpression(argument);
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow grouping CSS style objects in a single export; export each style separately."
    },
    messages: {
      noMultiStyleObjects: "Do not group CSS style objects in a single export; export each style separately."
    },
    schema: [],
    type: "problem"
  },
  name: "no-multi-style-objects"
});

// src/rules/no-useless-catch.ts
var unwrapExpression = (expression) => {
  switch (expression.type) {
    case "ChainExpression":
      return unwrapExpression(expression.expression);
    case "TSAsExpression":
    case "TSNonNullExpression":
    case "TSSatisfiesExpression":
    case "TSTypeAssertion":
      return unwrapExpression(expression.expression);
    default:
      return expression;
  }
};
var hasSideEffect = (expression) => {
  const unwrapped = unwrapExpression(expression);
  switch (unwrapped.type) {
    case "AssignmentExpression":
    case "AwaitExpression":
    case "CallExpression":
    case "ImportExpression":
    case "NewExpression":
    case "UpdateExpression":
    case "YieldExpression":
      return true;
    case "UnaryExpression":
      return unwrapped.operator === "delete";
    case "ConditionalExpression":
      return hasSideEffect(unwrapped.consequent) || hasSideEffect(unwrapped.alternate);
    case "LogicalExpression":
      return hasSideEffect(unwrapped.left) || hasSideEffect(unwrapped.right);
    case "SequenceExpression":
      return unwrapped.expressions.some(hasSideEffect);
    default:
      return false;
  }
};
var statementDoesWork = (statement) => {
  if (statement.type === "EmptyStatement") {
    return false;
  }
  if (statement.type === "ExpressionStatement") {
    return hasSideEffect(statement.expression);
  }
  return true;
};
var noUselessCatch = createRule({
  create(context) {
    return {
      CatchClause(node) {
        if (node.body.body.some(statementDoesWork)) {
          return;
        }
        context.report({
          messageId: "uselessCatch",
          node: node.body
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow catch blocks that contain only comments or no-op statements. A catch block should handle, propagate, or record the error."
    },
    messages: {
      uselessCatch: "This catch block does not do any work. Handle, log, return, or rethrow the error instead of leaving a comment or no-op."
    },
    schema: [],
    type: "problem"
  },
  name: "no-useless-catch"
});

// src/rules/no-useless-function.ts
var isDirectCallArgument = (parent, child) => parent.type === "CallExpression" && parent.arguments.some((argument) => argument === child);
var noUselessFunction = createRule({
  create(context) {
    const isStaticObjectLiteral = (object) => object.properties.every((property) => {
      if (property.type !== "Property" || property.computed) {
        return false;
      }
      const { value } = property;
      return value.type === "Literal" || value.type === "TemplateLiteral" && value.expressions.length === 0;
    });
    const isWithinCallArgument = (node) => {
      let child = node;
      let current = node.parent;
      while (current) {
        if (isDirectCallArgument(current, child)) {
          return true;
        }
        child = current;
        current = current.parent;
      }
      return false;
    };
    return {
      ArrowFunctionExpression(node) {
        if (node.params.length !== 0 || !node.body || node.body.type !== "ObjectExpression") {
          return;
        }
        if (!isStaticObjectLiteral(node.body)) {
          return;
        }
        if (isWithinCallArgument(node)) {
          return;
        }
        context.report({
          messageId: "uselessFunction",
          node
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow functions that have no parameters and just return an object literal; consider exporting the object directly, unless the function is used as a callback (e.g., in react-spring)."
    },
    messages: {
      uselessFunction: "This function has no parameters and simply returns an object. Consider exporting the object directly instead of wrapping it in a function."
    },
    schema: [],
    type: "suggestion"
  },
  name: "no-useless-function"
});

// src/rules/min-var-length.ts
var extractIdentifiersFromPattern = (pattern, identifiers = []) => {
  if (!pattern)
    return identifiers;
  switch (pattern.type) {
    case "Identifier":
      identifiers.push(pattern.name);
      break;
    case "ObjectPattern":
      pattern.properties.forEach((prop) => {
        if (prop.type === "Property") {
          extractIdentifiersFromPattern(prop.value, identifiers);
        } else if (prop.type === "RestElement") {
          extractIdentifiersFromPattern(prop.argument, identifiers);
        }
      });
      break;
    case "ArrayPattern":
      pattern.elements.filter((element) => element !== null).forEach((element) => {
        extractIdentifiersFromPattern(element, identifiers);
      });
      break;
    case "AssignmentPattern":
      extractIdentifiersFromPattern(pattern.left, identifiers);
      break;
    default:
      break;
  }
  return identifiers;
};
var getDeclaratorNames = (declarations) => declarations.filter((decl) => decl.id.type === "Identifier").map((decl) => decl.id.name);
var collectParamNames = (params) => {
  const names = [];
  params.forEach((param) => {
    extractIdentifiersFromPattern(param, names);
  });
  return names;
};
var minVarLength = createRule({
  create(context) {
    const { sourceCode } = context;
    const [options] = context.options;
    const configuredMinLength = options && typeof options.minLength === "number" ? options.minLength : 1;
    const configuredAllowedVars = options && Array.isArray(options.allowedVars) ? options.allowedVars : [];
    const minLength = configuredMinLength;
    const allowedVars = configuredAllowedVars;
    const getAncestors = (node) => {
      const ancestors = [];
      let current = node.parent;
      while (current) {
        ancestors.push(current);
        current = current.parent;
      }
      return ancestors;
    };
    const getScope = (node) => {
      const { scopeManager } = sourceCode;
      if (!scopeManager) {
        return null;
      }
      const acquired = scopeManager.acquire(node);
      if (acquired) {
        return acquired;
      }
      return scopeManager.globalScope ?? null;
    };
    const getVariablesInNearestBlock = (node) => {
      let current = node.parent;
      while (current && current.type !== "BlockStatement") {
        current = current.parent;
      }
      if (!current || current.type !== "BlockStatement" || !Array.isArray(current.body)) {
        return [];
      }
      const varDeclarations = current.body.filter((stmt) => stmt.type === "VariableDeclaration");
      return varDeclarations.flatMap((stmt) => getDeclaratorNames(stmt.declarations));
    };
    const isLongerMatchInScope = (shortName, varName) => varName.length >= minLength && varName.length > shortName.length && varName.startsWith(shortName);
    const checkScopeVariables = (shortName, node) => {
      const startingScope = getScope(node);
      let outer = startingScope && startingScope.upper ? startingScope.upper : null;
      while (outer) {
        if (outer.variables.some((variable) => isLongerMatchInScope(shortName, variable.name))) {
          return true;
        }
        outer = outer.upper;
      }
      return false;
    };
    const checkBlockVariables = (shortName, node) => {
      const blockVars = getVariablesInNearestBlock(node);
      return blockVars.some((varName) => isLongerMatchInScope(shortName, varName));
    };
    const checkAncestorDeclarators = (shortName, node) => {
      const ancestors = getAncestors(node);
      return ancestors.some((anc) => anc.type === "VariableDeclarator" && anc.id && anc.id.type === "Identifier" && isLongerMatchInScope(shortName, anc.id.name));
    };
    const checkFunctionAncestor = (shortName, anc) => {
      const names = collectParamNames(anc.params);
      return names.some((paramName) => isLongerMatchInScope(shortName, paramName));
    };
    const checkCatchAncestor = (shortName, anc) => {
      if (!anc.param) {
        return false;
      }
      const names = extractIdentifiersFromPattern(anc.param, []);
      return names.some((paramName) => isLongerMatchInScope(shortName, paramName));
    };
    const checkAncestorParams = (shortName, node) => {
      const ancestors = getAncestors(node);
      return ancestors.some((anc) => {
        if (anc.type === "FunctionDeclaration" || anc.type === "FunctionExpression" || anc.type === "ArrowFunctionExpression") {
          return checkFunctionAncestor(shortName, anc);
        }
        if (anc.type === "CatchClause") {
          return checkCatchAncestor(shortName, anc);
        }
        return false;
      });
    };
    const hasOuterCorrespondingIdentifier = (shortName, node) => checkScopeVariables(shortName, node) || checkBlockVariables(shortName, node) || checkAncestorDeclarators(shortName, node) || checkAncestorParams(shortName, node);
    const checkIdentifier = (node) => {
      const { name } = node;
      if (name.length >= minLength) {
        return;
      }
      if (allowedVars.includes(name)) {
        return;
      }
      if (!hasOuterCorrespondingIdentifier(name, node)) {
        context.report({
          data: { minLength, name },
          messageId: "variableNameTooShort",
          node
        });
      }
    };
    const checkPattern = (pattern) => {
      if (!pattern)
        return;
      switch (pattern.type) {
        case "Identifier":
          checkIdentifier(pattern);
          break;
        case "ObjectPattern":
          pattern.properties.forEach((prop) => {
            if (prop.type === "Property") {
              checkPattern(prop.value);
            } else if (prop.type === "RestElement") {
              checkPattern(prop.argument);
            }
          });
          break;
        case "ArrayPattern":
          pattern.elements.filter((element) => element !== null).forEach((element) => {
            checkPattern(element);
          });
          break;
        case "AssignmentPattern":
          checkPattern(pattern.left);
          break;
        default:
          break;
      }
    };
    return {
      CatchClause(node) {
        if (node.param) {
          checkPattern(node.param);
        }
      },
      "FunctionDeclaration, FunctionExpression, ArrowFunctionExpression"(node) {
        node.params.forEach((param) => {
          checkPattern(param);
        });
      },
      VariableDeclarator(node) {
        if (node.id) {
          checkPattern(node.id);
        }
      }
    };
  },
  defaultOptions: [{}],
  meta: {
    docs: {
      description: "Disallow variable names shorter than the configured minimum length unless an outer variable with a longer name starting with the same characters exists. You can exempt specific variable names using the allowedVars option."
    },
    messages: {
      variableNameTooShort: "Variable '{{name}}' is too short. Minimum allowed length is {{minLength}} characters unless an outer variable with a longer name starting with '{{name}}' exists."
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          allowedVars: {
            default: [],
            items: {
              minLength: 1,
              type: "string"
            },
            type: "array"
          },
          minLength: {
            default: 1,
            type: "number"
          }
        },
        type: "object"
      }
    ],
    type: "problem"
  },
  name: "min-var-length"
});

// src/rules/max-depth-extended.ts
var maxDepthExtended = createRule({
  create(context) {
    const [option] = context.options;
    const maxDepth = typeof option === "number" ? option : 1;
    const functionStack = [];
    const getAncestors = (node) => {
      const ancestors = [];
      let current = node.parent;
      while (current) {
        ancestors.push(current);
        current = current.parent;
      }
      return ancestors;
    };
    const isEarlyExitBlock = (node) => {
      if (node.body.length !== 1) {
        return false;
      }
      const [first] = node.body;
      if (!first) {
        return false;
      }
      return first.type === "ReturnStatement" || first.type === "ThrowStatement";
    };
    const isFunctionBody = (node) => {
      const ancestors = getAncestors(node);
      const [parent] = ancestors;
      return parent && (parent.type === "FunctionDeclaration" || parent.type === "FunctionExpression" || parent.type === "ArrowFunctionExpression") && node === parent.body;
    };
    const incrementCurrentDepth = () => {
      if (functionStack.length === 0) {
        return null;
      }
      const index = functionStack.length - 1;
      const currentDepth = functionStack[index];
      if (typeof currentDepth !== "number") {
        return null;
      }
      const nextDepth = currentDepth + 1;
      functionStack[index] = nextDepth;
      return nextDepth;
    };
    const decrementCurrentDepth = () => {
      if (functionStack.length === 0) {
        return;
      }
      const index = functionStack.length - 1;
      const currentDepth = functionStack[index];
      if (typeof currentDepth !== "number") {
        return;
      }
      functionStack[index] = currentDepth - 1;
    };
    const checkDepth = (node, depth) => {
      if (depth > maxDepth) {
        context.report({
          data: { depth, maxDepth },
          messageId: "tooDeep",
          node
        });
      }
    };
    return {
      ArrowFunctionExpression() {
        functionStack.push(0);
      },
      "ArrowFunctionExpression:exit"() {
        functionStack.pop();
      },
      BlockStatement(node) {
        if (isFunctionBody(node)) {
          return;
        }
        if (isEarlyExitBlock(node)) {
          return;
        }
        const depth = incrementCurrentDepth();
        if (depth !== null) {
          checkDepth(node, depth);
        }
      },
      "BlockStatement:exit"(node) {
        if (isFunctionBody(node)) {
          return;
        }
        if (isEarlyExitBlock(node)) {
          return;
        }
        decrementCurrentDepth();
      },
      FunctionDeclaration() {
        functionStack.push(0);
      },
      "FunctionDeclaration:exit"() {
        functionStack.pop();
      },
      FunctionExpression() {
        functionStack.push(0);
      },
      "FunctionExpression:exit"() {
        functionStack.pop();
      }
    };
  },
  defaultOptions: [1],
  meta: {
    docs: {
      description: "disallow too many nested blocks except when the block only contains an early exit (return or throw)"
    },
    messages: {
      tooDeep: "Blocks are nested too deeply ({{depth}}). Maximum allowed is {{maxDepth}} or an early exit."
    },
    schema: [
      {
        type: "number"
      }
    ],
    type: "suggestion"
  },
  name: "max-depth-extended"
});

// src/rules/spring-naming-convention.ts
var SPRINGS_SUFFIX = "Springs";
var checkUseSpring = (context, firstElem, secondElem) => {
  const firstName = firstElem.name;
  const secondName = secondElem.name;
  if (!firstName.endsWith(SPRINGS_SUFFIX)) {
    context.report({
      messageId: "firstMustEndWithSprings",
      node: firstElem
    });
    return;
  }
  const base = firstName.slice(0, -SPRINGS_SUFFIX.length);
  if (!base) {
    context.report({
      messageId: "firstMustHaveBase",
      node: firstElem
    });
    return;
  }
  const expectedSecond = `${base}Api`;
  if (secondName !== expectedSecond) {
    context.report({
      data: { expected: expectedSecond },
      messageId: "secondMustMatch",
      node: secondElem
    });
  }
};
var checkUseSprings = (context, firstElem, secondElem) => {
  const firstName = firstElem.name;
  const secondName = secondElem.name;
  if (!firstName.endsWith(SPRINGS_SUFFIX)) {
    context.report({
      messageId: "firstMustEndWithSprings",
      node: firstElem
    });
    return;
  }
  const basePlural = firstName.slice(0, -SPRINGS_SUFFIX.length);
  if (!basePlural) {
    context.report({
      messageId: "firstMustHaveBase",
      node: firstElem
    });
    return;
  }
  if (!basePlural.endsWith("s")) {
    context.report({
      messageId: "pluralRequired",
      node: firstElem
    });
    return;
  }
  const expectedSecond = `${basePlural}Api`;
  if (secondName !== expectedSecond) {
    context.report({
      data: { expected: expectedSecond },
      messageId: "secondMustMatch",
      node: secondElem
    });
  }
};
var springNamingConvention = createRule({
  create(context) {
    return {
      VariableDeclarator(node) {
        const { init } = node;
        if (!init || init.type !== "CallExpression" || init.callee.type !== "Identifier") {
          return;
        }
        const hookName = init.callee.name;
        if (hookName !== "useSpring" && hookName !== "useSprings") {
          return;
        }
        if (node.id.type !== "ArrayPattern") {
          return;
        }
        const { elements } = node.id;
        if (elements.length < 2) {
          return;
        }
        const [firstElem, secondElem] = elements;
        if (!firstElem || firstElem.type !== "Identifier" || !secondElem || secondElem.type !== "Identifier") {
          return;
        }
        if (hookName === "useSpring") {
          checkUseSpring(context, firstElem, secondElem);
          return;
        }
        if (hookName === "useSprings") {
          checkUseSprings(context, firstElem, secondElem);
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Enforce correct naming for useSpring and useSprings hook destructuring"
    },
    messages: {
      firstMustEndWithSprings: "The first variable must end with 'Springs'.",
      firstMustHaveBase: "The first variable must have a non-empty name before 'Springs'.",
      pluralRequired: "The first variable for useSprings should be plural (ending with 's') before 'Springs'.",
      secondMustMatch: "The second variable must be named '{{expected}}'."
    },
    schema: [],
    type: "problem"
  },
  name: "spring-naming-convention"
});

// src/rules/inline-style-limit.ts
var DEFAULT_MAX_KEYS = 3;
var inlineStyleLimit = createRule({
  create(context) {
    const [option] = context.options;
    const maxKeys = typeof option === "number" ? option : option && option.maxKeys || DEFAULT_MAX_KEYS;
    return {
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "style") {
          return;
        }
        if (!node.value || node.value.type !== "JSXExpressionContainer" || !node.value.expression || node.value.expression.type !== "ObjectExpression") {
          return;
        }
        const styleObject = node.value.expression;
        const keyCount = styleObject.properties.filter((prop) => prop.type === "Property").length;
        if (keyCount > maxKeys) {
          context.report({
            data: { max: maxKeys },
            messageId: "extractStyle",
            node
          });
        }
      }
    };
  },
  defaultOptions: [DEFAULT_MAX_KEYS],
  meta: {
    docs: {
      description: "Disallow inline style objects with too many keys and encourage extracting them"
    },
    messages: {
      extractStyle: "Inline style objects should be extracted into a separate object or file when containing more than {{max}} keys."
    },
    schema: [
      {
        anyOf: [
          {
            type: "number"
          },
          {
            additionalProperties: false,
            properties: {
              maxKeys: {
                description: "Maximum number of keys allowed in an inline style object before it must be extracted.",
                type: "number"
              }
            },
            type: "object"
          }
        ]
      }
    ],
    type: "suggestion"
  },
  name: "inline-style-limit"
});

// src/rules/no-inline-object-types.ts
var DEFAULT_MIN_PROPERTIES = 2;
var toPascalCase = (name) => {
  const parts = name.replace(/[_-]+/g, " ").split(/\s+/).filter(Boolean);
  if (parts.length === 0)
    return name;
  return parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("");
};
var collectInlineObjectTypes = (node, found) => {
  if (node.type === "TSTypeLiteral") {
    found.push(node);
    return;
  }
  if (node.type === "TSArrayType") {
    collectInlineObjectTypes(node.elementType, found);
    return;
  }
  if (node.type === "TSUnionType" || node.type === "TSIntersectionType") {
    node.types.forEach((member) => collectInlineObjectTypes(member, found));
    return;
  }
  if (node.type === "TSTypeReference" && node.typeArguments) {
    node.typeArguments.params.forEach((arg) => collectInlineObjectTypes(arg, found));
  }
};
var unwrapParamTarget = (node) => {
  if (node.type === "TSParameterProperty") {
    return unwrapParamTarget(node.parameter);
  }
  if (node.type === "AssignmentPattern") {
    return unwrapParamTarget(node.left);
  }
  return node;
};
var SCOPE_BOUNDARY_TYPES = new Set([
  "ArrowFunctionExpression",
  "ClassDeclaration",
  "ClassExpression",
  "FunctionDeclaration",
  "FunctionExpression"
]);
var deriveNameFromAncestors = (node) => {
  let current = node.parent;
  while (current) {
    if (current.type === "VariableDeclarator" && current.id.type === "Identifier") {
      return toPascalCase(current.id.name);
    }
    if (current.type === "PropertyDefinition" && current.key.type === "Identifier") {
      return toPascalCase(current.key.name);
    }
    if (SCOPE_BOUNDARY_TYPES.has(current.type))
      return "T";
    current = current.parent;
  }
  return "T";
};
var noInlineObjectTypes = createRule({
  create(context) {
    const [options] = context.options;
    const minProperties = options?.minProperties ?? DEFAULT_MIN_PROPERTIES;
    const reportAnnotation = (typeNode, suggestedName) => {
      const literals = [];
      collectInlineObjectTypes(typeNode, literals);
      for (const literal of literals) {
        if (literal.members.length < minProperties)
          continue;
        const hasIndexSignature = literal.members.some((member) => member.type === "TSIndexSignature");
        if (hasIndexSignature)
          continue;
        context.report({
          data: { suggestedName },
          messageId: "inlineObjectType",
          node: literal
        });
      }
    };
    const handleFunctionParams = (params) => {
      for (const param of params) {
        const target = unwrapParamTarget(param);
        if (!("typeAnnotation" in target))
          continue;
        const annotation = target.typeAnnotation;
        if (!annotation || annotation.type !== "TSTypeAnnotation")
          continue;
        const name = target.type === "Identifier" ? toPascalCase(target.name) : "Params";
        reportAnnotation(annotation.typeAnnotation, name);
      }
    };
    return {
      "CallExpression, NewExpression"(node) {
        if (!node.typeArguments)
          return;
        const name = deriveNameFromAncestors(node);
        for (const typeArg of node.typeArguments.params) {
          reportAnnotation(typeArg, name);
        }
      },
      "FunctionDeclaration, FunctionExpression, ArrowFunctionExpression"(node) {
        handleFunctionParams(node.params);
      },
      PropertyDefinition(node) {
        if (!node.typeAnnotation || node.typeAnnotation.type !== "TSTypeAnnotation")
          return;
        const name = node.key.type === "Identifier" ? toPascalCase(node.key.name) : "Field";
        reportAnnotation(node.typeAnnotation.typeAnnotation, name);
      },
      VariableDeclarator(node) {
        if (node.id.type !== "Identifier")
          return;
        const annotation = node.id.typeAnnotation;
        if (!annotation || annotation.type !== "TSTypeAnnotation")
          return;
        reportAnnotation(annotation.typeAnnotation, toPascalCase(node.id.name));
      }
    };
  },
  defaultOptions: [{ minProperties: DEFAULT_MIN_PROPERTIES }],
  meta: {
    docs: {
      description: "Disallow inline object type literals on annotations (variables, class fields, function params, generic type arguments); prefer extracting them to a named type alias."
    },
    messages: {
      inlineObjectType: "Inline object type should be extracted to a named type alias (e.g., `type {{suggestedName}} = { ... }`)."
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          minProperties: {
            minimum: 1,
            type: "number"
          }
        },
        type: "object"
      }
    ],
    type: "suggestion"
  },
  name: "no-inline-object-types"
});

// src/rules/no-inline-prop-types.ts
var checkParameter = (context, parameter) => {
  if (parameter.type !== "ObjectPattern" || parameter.typeAnnotation?.type !== "TSTypeAnnotation" || parameter.typeAnnotation.typeAnnotation.type !== "TSTypeLiteral")
    return;
  context.report({ messageId: "noInlinePropTypes", node: parameter });
};
var noInlinePropTypes = createRule({
  create(context) {
    return {
      "FunctionDeclaration, ArrowFunctionExpression, FunctionExpression"(node) {
        const [firstParameter] = node.params;
        if (firstParameter)
          checkParameter(context, firstParameter);
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require a named type for destructured component props without applying the broader no-inline-object-types policy."
    },
    messages: {
      noInlinePropTypes: "Inline prop type definitions are not allowed. Use a named type alias or interface instead of an inline object type."
    },
    schema: [],
    type: "suggestion"
  },
  name: "no-inline-prop-types"
});

// src/rules/no-nondeterministic-render.ts
import { AST_NODE_TYPES as AST_NODE_TYPES4 } from "@typescript-eslint/utils";
var BANNED_TEMPLATE_PATTERN = /\bMath\.random\s*\(|\bDate\.now\s*\(|\bnew\s+Date\s*\(\s*\)|\bcrypto\.randomUUID\s*\(|\bperformance\.now\s*\(/;
var isIdentifier2 = (node, name) => node?.type === AST_NODE_TYPES4.Identifier && node.name === name;
var isStaticMemberCall = (node, objectName, propertyName) => node.callee.type === AST_NODE_TYPES4.MemberExpression && !node.callee.computed && isIdentifier2(node.callee.object, objectName) && isIdentifier2(node.callee.property, propertyName);
var getPropertyName2 = (node) => {
  const { key } = node;
  if (key.type === AST_NODE_TYPES4.Identifier)
    return key.name;
  if (key.type === AST_NODE_TYPES4.Literal && typeof key.value === "string") {
    return key.value;
  }
  return null;
};
var isComponentDecorator = (decorator) => {
  const { expression } = decorator;
  return expression.type === AST_NODE_TYPES4.CallExpression && isIdentifier2(expression.callee, "Component");
};
var isAngularComponentClass = (node) => node.type === AST_NODE_TYPES4.ClassDeclaration && (node.decorators ?? []).some(isComponentDecorator);
var getTemplateText = (node) => {
  if (node.type === AST_NODE_TYPES4.Literal && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === AST_NODE_TYPES4.TemplateLiteral) {
    return node.quasis.map((quasi) => quasi.value.cooked ?? "").join("");
  }
  return null;
};
var getEnclosingAngularComponentClass = (node) => {
  let current = node.parent;
  while (current) {
    if (isAngularComponentClass(current))
      return current;
    current = current.parent;
  }
  return null;
};
var getEnclosingPropertyDefinition = (node) => {
  let current = node.parent;
  while (current) {
    if (current.type === AST_NODE_TYPES4.PropertyDefinition) {
      return current;
    }
    if (current.type === AST_NODE_TYPES4.MethodDefinition || current.type === AST_NODE_TYPES4.FunctionDeclaration || current.type === AST_NODE_TYPES4.FunctionExpression || current.type === AST_NODE_TYPES4.ArrowFunctionExpression) {
      return null;
    }
    current = current.parent;
  }
  return null;
};
var isInAngularFieldInitializer = (node) => {
  const propertyDefinition = getEnclosingPropertyDefinition(node);
  if (!propertyDefinition || propertyDefinition.value === null)
    return false;
  return getEnclosingAngularComponentClass(propertyDefinition) !== null;
};
var isBannedCall = (node) => isStaticMemberCall(node, "Math", "random") || isStaticMemberCall(node, "Date", "now") || isStaticMemberCall(node, "crypto", "randomUUID") || isStaticMemberCall(node, "performance", "now");
var noNondeterministicRender = createRule({
  create(context) {
    const reportField = (node) => {
      if (!isInAngularFieldInitializer(node))
        return;
      context.report({
        messageId: "nondeterministicField",
        node
      });
    };
    return {
      CallExpression(node) {
        if (isBannedCall(node))
          reportField(node);
      },
      "ClassDeclaration > Decorator CallExpression > ObjectExpression > Property"(node) {
        if (getPropertyName2(node) !== "template")
          return;
        const templateText = getTemplateText(node.value);
        if (templateText === null || !BANNED_TEMPLATE_PATTERN.test(templateText)) {
          return;
        }
        context.report({
          messageId: "nondeterministicTemplate",
          node: node.value
        });
      },
      NewExpression(node) {
        if (isIdentifier2(node.callee, "Date") && node.arguments.length === 0) {
          reportField(node);
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow nondeterministic values in Angular render paths that can cause SSR hydration mismatches."
    },
    messages: {
      nondeterministicField: "Do not use nondeterministic values in Angular component field initializers. Inject AbsoluteJS deterministic tokens instead.",
      nondeterministicTemplate: "Do not use nondeterministic values in Angular templates. Compute a deterministic value before render instead."
    },
    schema: [],
    type: "problem"
  },
  name: "no-nondeterministic-render"
});

// src/rules/no-redundant-type-annotation.ts
import * as ts3 from "typescript";
var ALLOWED_INIT_TYPES = new Set([
  "CallExpression",
  "Identifier",
  "MemberExpression",
  "NewExpression",
  "TSAsExpression"
]);
var noRedundantTypeAnnotation = createRule({
  create(context) {
    const { sourceCode } = context;
    const parserServices = sourceCode.parserServices ?? null;
    const tsProgram = parserServices && "program" in parserServices ? parserServices.program : null;
    const tsChecker = tsProgram ? tsProgram.getTypeChecker() : null;
    const esTreeNodeToTSNodeMap = parserServices && "esTreeNodeToTSNodeMap" in parserServices ? parserServices.esTreeNodeToTSNodeMap : null;
    if (!tsChecker || !esTreeNodeToTSNodeMap) {
      return {};
    }
    const stringify = (type) => tsChecker.typeToString(type, undefined, ts3.TypeFormatFlags.NoTruncation | ts3.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope);
    const referencesTypeParam = (typeNode, name) => {
      let found = false;
      const visit = (node) => {
        if (found)
          return;
        if (ts3.isTypeReferenceNode(node) && ts3.isIdentifier(node.typeName) && node.typeName.text === name) {
          found = true;
          return;
        }
        ts3.forEachChild(node, visit);
      };
      visit(typeNode);
      return found;
    };
    const leansOnContextualInference = (initNode) => {
      const callLike = ts3.isCallExpression(initNode) || ts3.isNewExpression(initNode) ? initNode : null;
      if (!callLike)
        return false;
      if (callLike.typeArguments && callLike.typeArguments.length > 0) {
        return false;
      }
      const resolved = tsChecker.getResolvedSignature(callLike);
      const declaration = resolved?.declaration;
      if (declaration && !ts3.isJSDocSignature(declaration)) {
        const typeParams = declaration.typeParameters;
        if (!typeParams || typeParams.length === 0)
          return false;
        return typeParams.some((typeParam) => !declaration.parameters.some((parameter) => parameter.type !== undefined && referencesTypeParam(parameter.type, typeParam.name.text)));
      }
      const calleeType = tsChecker.getTypeAtLocation(callLike.expression);
      const signatures = ts3.isNewExpression(callLike) ? calleeType.getConstructSignatures() : calleeType.getCallSignatures();
      return signatures.some((signature) => (signature.getTypeParameters()?.length ?? 0) > 0);
    };
    return {
      VariableDeclarator(node) {
        if (node.id.type !== "Identifier")
          return;
        if (!node.id.typeAnnotation)
          return;
        if (!node.init)
          return;
        if (!ALLOWED_INIT_TYPES.has(node.init.type))
          return;
        const annotationASTNode = node.id.typeAnnotation.typeAnnotation;
        const annotationTSNode = esTreeNodeToTSNodeMap.get(annotationASTNode);
        const initTSNode = esTreeNodeToTSNodeMap.get(node.init);
        if (!annotationTSNode || !initTSNode)
          return;
        if (!ts3.isTypeNode(annotationTSNode))
          return;
        if (leansOnContextualInference(initTSNode))
          return;
        const annotationType = tsChecker.getTypeFromTypeNode(annotationTSNode);
        const initType = tsChecker.getTypeAtLocation(initTSNode);
        const aliasSymbol = ts3.isTypeReferenceNode(annotationTSNode) ? tsChecker.getSymbolAtLocation(annotationTSNode.typeName) : undefined;
        if (aliasSymbol && aliasSymbol.flags & ts3.SymbolFlags.TypeAlias && initType.aliasSymbol !== aliasSymbol) {
          return;
        }
        const bothAny = (annotationType.flags & ts3.TypeFlags.Any) !== 0 && (initType.flags & ts3.TypeFlags.Any) !== 0;
        if (bothAny)
          return;
        if (annotationType.aliasSymbol !== initType.aliasSymbol)
          return;
        if (stringify(annotationType) !== stringify(initType))
          return;
        const annotationNode = node.id.typeAnnotation;
        context.report({
          fix(fixer) {
            return fixer.removeRange(annotationNode.range);
          },
          messageId: "redundantTypeAnnotation",
          node: annotationNode
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow type annotations on variable declarations whose initializer already has the same inferred type. Uses type information (parserOptions.projectService); without it, only annotations that are syntactically identical to the initializer are found.",
      requiresTypeChecking: true
    },
    fixable: "code",
    messages: {
      redundantTypeAnnotation: "Type annotation is redundant \u2014 the initializer already has this type. Remove the annotation and let TypeScript infer it."
    },
    schema: [],
    type: "suggestion"
  },
  name: "no-redundant-type-annotation"
});

// src/rules/no-unsafe-schema-types.ts
var TYPEBOX_MODULES = new Set(["@sinclair/typebox", "elysia"]);
var TYPEBOX_ESCAPE_METHODS = new Set(["Any", "Unknown", "Unsafe"]);
var memberName = (node) => {
  if (node.computed) {
    return node.property.type === "Literal" && typeof node.property.value === "string" ? node.property.value : null;
  }
  return node.property.type === "Identifier" ? node.property.name : null;
};
var typeboxNamespaceName = (specifier) => {
  if (specifier.type === "ImportNamespaceSpecifier")
    return specifier.local.name;
  if (specifier.type !== "ImportSpecifier")
    return null;
  if (specifier.imported.type !== "Identifier")
    return null;
  if (specifier.imported.name !== "Type" && specifier.imported.name !== "t") {
    return null;
  }
  return specifier.local.name;
};
var isNode = (value) => typeof value === "object" && value !== null && ("type" in value) && typeof value.type === "string";
var containsUnboundedType = (node, seen = new WeakSet) => {
  if (seen.has(node))
    return false;
  seen.add(node);
  if (node.type === "TSAnyKeyword" || node.type === "TSUnknownKeyword") {
    return true;
  }
  return Object.entries(node).some(([key, value]) => {
    if (key === "parent")
      return false;
    if (!value || typeof value !== "object")
      return false;
    if (Array.isArray(value)) {
      return value.some((child) => isNode(child) && containsUnboundedType(child, seen));
    }
    if (isNode(value))
      return containsUnboundedType(value, seen);
    return false;
  });
};
var noUnsafeSchemaTypes = createRule({
  create(context) {
    const typeboxNamespaces = new Set;
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression")
          return;
        const method = memberName(node.callee);
        if (method && TYPEBOX_ESCAPE_METHODS.has(method) && node.callee.object.type === "Identifier" && typeboxNamespaces.has(node.callee.object.name)) {
          context.report({
            data: { method },
            messageId: "typeboxEscape",
            node
          });
          return;
        }
        if (method !== "$type")
          return;
        const typeArguments = node.typeArguments?.params ?? [];
        if (!typeArguments.some((typeArgument) => containsUnboundedType(typeArgument))) {
          return;
        }
        context.report({ messageId: "drizzleType", node });
      },
      ImportDeclaration(node) {
        if (typeof node.source.value !== "string" || !TYPEBOX_MODULES.has(node.source.value)) {
          return;
        }
        node.specifiers.map(typeboxNamespaceName).filter((name) => name !== null).forEach((name) => typeboxNamespaces.add(name));
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow TypeBox validation escape hatches and unbounded any/unknown Drizzle $type annotations. Use an exact runtime schema and a bounded inferred JSON column type."
    },
    messages: {
      drizzleType: "Drizzle .$type<any/unknown>() only tells TypeScript to trust unvalidated JSON. Use a bounded domain type derived from the runtime schema, and validate untrusted writes before persistence.",
      typeboxEscape: "TypeBox {{method}}() disables exact runtime validation. Model the real shape with TypeBox and derive the TypeScript type from that schema."
    },
    schema: [],
    type: "problem"
  },
  name: "no-unsafe-schema-types"
});

// src/rules/no-import-meta-path.ts
var FILESYSTEM_PATH_PROPERTIES = new Set(["dir", "dirname", "filename"]);
var TOOL_CONFIG_FILE = /(^|[\\/])(eslint|prettier|knip|stylelint|commitlint|lint-staged|tailwind|postcss|vite|vitest|playwright)\.config\.[cm]?[jt]s$/;
var isImportMeta = (node) => node.type === "MetaProperty" && node.meta.name === "import" && node.property.name === "meta";
var importMetaProperty = (node) => {
  if (!isImportMeta(node.object))
    return null;
  if (node.computed || node.property.type !== "Identifier")
    return null;
  return node.property.name;
};
var calleeName = (callee) => {
  if (callee.type === "Identifier")
    return callee.name;
  if (callee.type === "MemberExpression" && callee.property.type === "Identifier") {
    return callee.property.name;
  }
  return null;
};
var noImportMetaPath = createRule({
  create(context) {
    if (TOOL_CONFIG_FILE.test(context.filename))
      return {};
    return {
      CallExpression(node) {
        if (calleeName(node.callee) !== "fileURLToPath")
          return;
        const urlArgument = node.arguments.find((argument) => argument.type === "MemberExpression" && importMetaProperty(argument) === "url");
        if (urlArgument) {
          context.report({
            messageId: "importMetaUrl",
            node: urlArgument
          });
        }
      },
      MemberExpression(node) {
        const property = importMetaProperty(node);
        if (property && FILESYSTEM_PATH_PROPERTIES.has(property)) {
          context.report({
            data: { property },
            messageId: "importMetaPath",
            node
          });
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow deriving filesystem paths from a module's own location (`import.meta.dir`/`dirname`/`filename`, `fileURLToPath(import.meta.url)`). They move when the server is bundled, so paths break in `absolute start`. Anchor to `projectRoot` from @absolutejs/absolute or `process.cwd()`. This targets application server code; a library locating its OWN shipped assets is a legitimate exception (projectRoot is the consuming app's root, not the package's location) \u2014 turn the rule off for those files via an override."
    },
    messages: {
      importMetaPath: "`import.meta.{{property}}` resolves this module's own location, which is your src/ tree in `absolute dev` but the bundled dist/ in `absolute start` \u2014 module-relative paths silently break in production. Anchor runtime/data paths to `projectRoot` from @absolutejs/absolute (or `process.cwd()`).",
      importMetaUrl: "`fileURLToPath(import.meta.url)` derives a filesystem path from this module's own location, which moves when the server is bundled (src/ in `absolute dev`, dist/ in `absolute start`) \u2014 so the path silently breaks in production. Anchor runtime/data paths to `projectRoot` from @absolutejs/absolute (or `process.cwd()`)."
    },
    schema: [],
    type: "problem"
  },
  name: "no-import-meta-path"
});

// src/rules/no-trivial-alias.ts
var isBareTypeReference = (node) => {
  if (node.type === "TSTypeReference") {
    return !node.typeArguments || node.typeArguments.params.length === 0;
  }
  switch (node.type) {
    case "TSStringKeyword":
    case "TSNumberKeyword":
    case "TSBooleanKeyword":
    case "TSNullKeyword":
    case "TSUndefinedKeyword":
    case "TSVoidKeyword":
    case "TSAnyKeyword":
    case "TSUnknownKeyword":
    case "TSNeverKeyword":
    case "TSBigIntKeyword":
    case "TSSymbolKeyword":
    case "TSObjectKeyword":
      return true;
    default:
      return false;
  }
};
var isBareIdentifierInit = (init) => init.type === "Identifier";
var isConstSource = (context, id) => {
  const scope = context.sourceCode.getScope(id);
  const variable = scope.references.find((ref) => ref.identifier === id)?.resolved;
  if (!variable || variable.defs.length === 0)
    return false;
  return variable.defs.every((def) => {
    if (def.type !== "Variable")
      return false;
    const { parent } = def;
    if (!parent || parent.type !== "VariableDeclaration")
      return false;
    return parent.kind === "const";
  });
};
var noTrivialAlias = createRule({
  create(context) {
    return {
      TSTypeAliasDeclaration(node) {
        if (!isBareTypeReference(node.typeAnnotation))
          return;
        context.report({
          data: { name: node.id.name },
          messageId: "trivialTypeAlias",
          node
        });
      },
      VariableDeclarator(node) {
        if (node.id.type !== "Identifier")
          return;
        if (node.id.typeAnnotation)
          return;
        if (!node.init)
          return;
        if (!isBareIdentifierInit(node.init))
          return;
        if (!isConstSource(context, node.init))
          return;
        context.report({
          data: { name: node.id.name },
          messageId: "trivialConstAlias",
          node
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Disallow identity aliases that rename a type or value without transforming it \u2014 `type X = Y` and `const x = y`. Pick one name and use it everywhere."
    },
    messages: {
      trivialConstAlias: "`{{name}}` is a trivial rename of another binding. Use the original at the consumer instead \u2014 duplicate aliases drift when one side is updated and the other isn't.",
      trivialTypeAlias: "`{{name}}` is a pure rename of another type. Use the original type at the consumer instead \u2014 duplicate aliases drift when one side is updated and the other isn't."
    },
    schema: [],
    type: "suggestion"
  },
  name: "no-trivial-alias"
});

// src/rules/no-unnecessary-div.ts
import { AST_NODE_TYPES as AST_NODE_TYPES5 } from "@typescript-eslint/utils";
var noUnnecessaryDiv = createRule({
  create(context) {
    const isDivElement = (node) => {
      const nameNode = node.openingElement.name;
      return nameNode.type === AST_NODE_TYPES5.JSXIdentifier && nameNode.name === "div";
    };
    const isMeaningfulChild = (child) => {
      if (child.type === AST_NODE_TYPES5.JSXText) {
        return child.value.trim() !== "";
      }
      return true;
    };
    const getMeaningfulChildren = (node) => node.children.filter(isMeaningfulChild);
    return {
      JSXElement(node) {
        if (!isDivElement(node)) {
          return;
        }
        const meaningfulChildren = getMeaningfulChildren(node);
        if (meaningfulChildren.length !== 1) {
          return;
        }
        const [onlyChild] = meaningfulChildren;
        if (!onlyChild) {
          return;
        }
        if (onlyChild.type === AST_NODE_TYPES5.JSXElement) {
          context.report({
            messageId: "unnecessaryDivWrapper",
            node
          });
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Flag unnecessary <div> wrappers that enclose a single JSX element. Remove the wrapper if it doesn't add semantic or functional value, or replace it with a semantic element if wrapping is needed."
    },
    messages: {
      unnecessaryDivWrapper: "Unnecessary <div> wrapper detected. Remove it if not needed, or replace with a semantic element that reflects its purpose."
    },
    schema: [],
    type: "suggestion"
  },
  name: "no-unnecessary-div"
});

// src/rules/prefer-inline-exports.ts
var isLocalDeclaration = (node) => node.type === "VariableDeclaration" || node.type === "FunctionDeclaration" || node.type === "ClassDeclaration" || node.type === "TSTypeAliasDeclaration" || node.type === "TSInterfaceDeclaration" || node.type === "TSEnumDeclaration";
var declarationName = (decl) => {
  if (decl.type === "VariableDeclaration") {
    if (decl.declarations.length !== 1)
      return null;
    const [first] = decl.declarations;
    if (!first || first.id.type !== "Identifier")
      return null;
    return first.id.name;
  }
  if (!decl.id || decl.id.type !== "Identifier")
    return null;
  return decl.id.name;
};
var findOwnDeclaration = (program, name) => {
  for (const stmt of program.body) {
    if (stmt.type === "ExportNamedDeclaration" && stmt.declaration && isLocalDeclaration(stmt.declaration) && declarationName(stmt.declaration) === name) {
      return { alreadyExported: true, decl: stmt.declaration };
    }
    if (stmt.type === "ExportDefaultDeclaration" && isLocalDeclaration(stmt.declaration) && declarationName(stmt.declaration) === name) {
      return { alreadyExported: true, decl: stmt.declaration };
    }
    if (isLocalDeclaration(stmt) && declarationName(stmt) === name) {
      return { alreadyExported: false, decl: stmt };
    }
  }
  return null;
};
var preferInlineExports = createRule({
  create(context) {
    const { sourceCode } = context;
    const program = sourceCode.ast;
    return {
      ExportNamedDeclaration(node) {
        if (node.source)
          return;
        if (node.declaration)
          return;
        if (node.specifiers.length === 0)
          return;
        if (node.exportKind === "type")
          return;
        const fixable = [];
        for (const spec of node.specifiers) {
          if (spec.type !== "ExportSpecifier")
            continue;
          if (spec.local.type !== "Identifier")
            continue;
          if (spec.exported.type !== "Identifier")
            continue;
          if (spec.local.name !== spec.exported.name)
            continue;
          if (spec.exportKind === "type")
            continue;
          const found = findOwnDeclaration(program, spec.local.name);
          if (!found)
            continue;
          if (found.alreadyExported)
            continue;
          fixable.push({ decl: found.decl, spec });
        }
        if (fixable.length === 0)
          return;
        const allSpecsAreFixable = fixable.length === node.specifiers.length;
        const names = fixable.map(({ spec }) => spec.local.type === "Identifier" ? spec.local.name : "").filter((name) => name.length > 0);
        context.report({
          data: { names: names.join(", ") },
          fix(fixer) {
            const fixes = [];
            for (const { decl } of fixable) {
              const [declStart] = decl.range;
              fixes.push(fixer.insertTextBeforeRange([declStart, declStart], "export "));
            }
            if (allSpecsAreFixable) {
              fixes.push(fixer.remove(node));
            } else {
              const survivors = node.specifiers.filter((spec) => !fixable.some((entry) => entry.spec === spec));
              const replacement = `export { ${survivors.map((spec) => sourceCode.getText(spec)).join(", ")} };`;
              fixes.push(fixer.replaceText(node, replacement));
            }
            return fixes;
          },
          messageId: "preferInline",
          node
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Prefer inlining `export` at a declaration site over a trailing `export { name }` statement when the name is a local declaration."
    },
    fixable: "code",
    messages: {
      preferInline: "Inline `export` at the declaration of `{{names}}` instead of re-exporting at the bottom of the file."
    },
    schema: [],
    type: "suggestion"
  },
  name: "prefer-inline-exports"
});

// src/rules/prefer-drizzle-query-builders.ts
var SIMPLE_SQL_BUILDERS = [
  [/^\s*\$\{\}\s*=\s*\$\{\}\s*$/u, "eq"],
  [/^\s*\$\{\}\s*(?:<>|!=)\s*\$\{\}\s*$/u, "ne"],
  [/^\s*\$\{\}\s*>\s*\$\{\}\s*$/u, "gt"],
  [/^\s*\$\{\}\s*>=\s*\$\{\}\s*$/u, "gte"],
  [/^\s*\$\{\}\s*<\s*\$\{\}\s*$/u, "lt"],
  [/^\s*\$\{\}\s*<=\s*\$\{\}\s*$/u, "lte"],
  [/^\s*\$\{\}\s+is\s+null\s*$/iu, "isNull"],
  [/^\s*\$\{\}\s+is\s+not\s+null\s*$/iu, "isNotNull"],
  [/^\s*\$\{\}\s+like\s+\$\{\}\s*$/iu, "like"],
  [/^\s*\$\{\}\s+ilike\s+\$\{\}\s*$/iu, "ilike"],
  [/^\s*\$\{\}\s+in\s*\(\s*\$\{\}\s*\)\s*$/iu, "inArray"],
  [/^\s*\$\{\}\s+not\s+in\s*\(\s*\$\{\}\s*\)\s*$/iu, "notInArray"],
  [/^\s*\$\{\}\s+asc\s*$/iu, "asc"],
  [/^\s*\$\{\}\s+desc\s*$/iu, "desc"]
];
var memberName2 = (node) => {
  if (node.computed) {
    return node.property.type === "Literal" && typeof node.property.value === "string" ? node.property.value : null;
  }
  return node.property.type === "Identifier" ? node.property.name : null;
};
var templateShape = (node) => node.quasis.map((quasi) => quasi.value.raw).join("${}");
var drizzleSqlLocalName = (specifier) => {
  if (specifier.type !== "ImportSpecifier")
    return null;
  if (specifier.imported.type !== "Identifier")
    return null;
  return specifier.imported.name === "sql" ? specifier.local.name : null;
};
var mapsDriverValue = (node) => {
  const member = node.parent;
  if (member.type !== "MemberExpression" || member.object !== node)
    return false;
  if (memberName2(member) !== "mapWith")
    return false;
  const call = member.parent;
  return call.type === "CallExpression" && call.callee === member;
};
var declaresDateResult = (context, node) => {
  if (node.typeArguments === undefined)
    return false;
  return /\bDate\b/u.test(context.sourceCode.getText(node.typeArguments));
};
var preferDrizzleQueryBuilders = createRule({
  create(context) {
    const drizzleSqlLocals = new Set;
    const parserServices = context.sourceCode.parserServices ?? null;
    const tsProgram = parserServices && "program" in parserServices ? parserServices.program : null;
    const tsChecker = tsProgram ? tsProgram.getTypeChecker() : null;
    const esTreeNodeToTSNodeMap = parserServices && "esTreeNodeToTSNodeMap" in parserServices ? parserServices.esTreeNodeToTSNodeMap : null;
    const isArrayInterpolation = (node) => {
      if (node.type === "ArrayExpression")
        return true;
      if (!tsChecker || !esTreeNodeToTSNodeMap)
        return false;
      const type = tsChecker.getTypeAtLocation(esTreeNodeToTSNodeMap.get(node));
      const isArrayType = (candidate) => candidate.isUnion() ? candidate.types.some(isArrayType) : tsChecker.isArrayType(candidate) || tsChecker.isTupleType(candidate) || candidate.getSymbol()?.getName() === "ReadonlyArray";
      return isArrayType(type);
    };
    const isDateInterpolation = (node) => {
      if (node.type === "NewExpression" && node.callee.type === "Identifier" && node.callee.name === "Date")
        return true;
      if (!tsChecker || !esTreeNodeToTSNodeMap)
        return false;
      const isDateType = (type) => type.isUnion() || type.isIntersection() ? type.types.some(isDateType) : type.getSymbol()?.getName() === "Date";
      return isDateType(tsChecker.getTypeAtLocation(esTreeNodeToTSNodeMap.get(node)));
    };
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression")
          return;
        const method = memberName2(node.callee);
        if (method === "unsafe") {
          context.report({ messageId: "unsafeQuery", node });
          return;
        }
        if (method !== "raw")
          return;
        if (node.callee.object.type !== "Identifier" || !drizzleSqlLocals.has(node.callee.object.name)) {
          return;
        }
        context.report({ messageId: "rawSql", node });
      },
      ImportDeclaration(node) {
        if (node.source.value !== "drizzle-orm")
          return;
        node.specifiers.map(drizzleSqlLocalName).filter((name) => name !== null).forEach((name) => drizzleSqlLocals.add(name));
      },
      TaggedTemplateExpression(node) {
        if (node.tag.type !== "Identifier" || !drizzleSqlLocals.has(node.tag.name)) {
          return;
        }
        const directDate = node.quasi.expressions.find(isDateInterpolation);
        if (directDate !== undefined) {
          context.report({
            messageId: "directDate",
            node: directDate
          });
          return;
        }
        const shape = templateShape(node.quasi);
        const directArray = node.quasi.expressions.find((expression) => isArrayInterpolation(expression));
        if (directArray !== undefined) {
          context.report({
            messageId: "directArray",
            node: directArray
          });
          return;
        }
        if (shape.trim() === "${}" && node.quasi.expressions[0]?.type === "MemberExpression") {
          context.report({ messageId: "directColumn", node });
          return;
        }
        if (declaresDateResult(context, node) && !mapsDriverValue(node)) {
          context.report({ messageId: "unmappedDate", node });
          return;
        }
        const match = SIMPLE_SQL_BUILDERS.find(([pattern]) => pattern.test(shape));
        if (!match)
          return;
        context.report({
          data: { builder: match[1] },
          messageId: "preferBuilder",
          node
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require Drizzle's typed query builders for comparisons, null checks, membership, ordering, and patterns that do not need raw SQL. Uses type information to recognize Drizzle columns and tables; without it, it catches fewer cases.",
      requiresTypeChecking: true
    },
    messages: {
      directArray: "Do not interpolate an array directly into a Drizzle sql template: Drizzle expands it as a SQL tuple, not one database array value. Use inArray()/sql.join() for a list, or sql.param(value, columnEncoder) for a database array.",
      directColumn: "Select the Drizzle column directly. Wrapping a column in sql<T> bypasses its runtime driver decoder while only pretending the result has type T.",
      directDate: "A Date interpolated into raw Drizzle SQL has no column encoder. Serialize it explicitly with toISOString() (and an appropriate database cast), or use a typed query-builder parameter.",
      preferBuilder: "Use Drizzle's typed {{builder}}(...) query builder instead of an sql template for this expression.",
      rawSql: "Do not use sql.raw(); it bypasses Drizzle parameterization and typing. Compose identifiers and values with Drizzle's typed APIs.",
      unmappedDate: "sql<Date> changes only TypeScript's belief; it does not decode the database value. Use Drizzle's typed max/min builder or append .mapWith(timestampColumn).",
      unsafeQuery: "Do not use .unsafe(); generic row annotations only assert a result type and do not apply Drizzle's runtime decoders. Use a typed Drizzle schema and query builder."
    },
    schema: [],
    type: "problem"
  },
  name: "prefer-drizzle-query-builders"
});

// src/utils/buttonAccessibility.ts
var BUTTON_OPEN_PATTERN = /<button\b/giu;
var BUTTON_CLOSE = "</button";
var BLOCK_COMMENT_PATTERN = /\/\*[\s\S]*?\*\//gu;
var HTML_COMMENT_SOURCE_PATTERN = /<!--[\s\S]*?-->/gu;
var MATERIAL_ICON_OPEN_PATTERN = /<(?:i|span)\b(?=[^>]*(?:class|className)\s*=\s*(?:"[^"]*\bmaterial-icons(?:-[\w-]+)?\b[^"]*"|'[^']*\bmaterial-icons(?:-[\w-]+)?\b[^']*'|\{["'`][^}"'`]*\bmaterial-icons(?:-[\w-]+)?\b[^}"'`]*["'`]\}))[^>]*>/giu;
var MATERIAL_ICON_ELEMENT_PATTERN = /<(i|span)\b(?=[^>]*(?:class|className)\s*=\s*(?:"[^"]*\bmaterial-icons(?:-[\w-]+)?\b[^"]*"|'[^']*\bmaterial-icons(?:-[\w-]+)?\b[^']*'|\{["'`][^}"'`]*\bmaterial-icons(?:-[\w-]+)?\b[^}"'`]*["'`]\}))[^>]*>[\s\S]*?<\/\1\s*>/giu;
var ACCESSIBLE_NAME_PATTERN = /(?:^|\s)(?::|v-bind:|\[attr\.)?aria-(?:label|labelledby)(?:\])?\s*=/iu;
var ARIA_HIDDEN_TRUE_PATTERN = /(?:^|\s)(?::|v-bind:|\[attr\.)?aria-hidden(?:\])?\s*=\s*(?:"true"|'true'|\{true\}|"\{\{true\}\}")/iu;
var TAG_PATTERN = /<[^>]*>/gu;
var COMMENT_PATTERN = /<!--(?:[\s\S]*?)-->/gu;
var HTML_ENTITY_PATTERN = /&(?:nbsp|#160|#xA0);/giu;
var READABLE_PATTERN = /[\p{L}\p{N}]/u;
var TEMPLATE_PROCESSOR_PREFIX = `/* absolute-template-source
`;
var STYLE_BLOCK_PATTERN = /<style\b[^>]*>[\s\S]*?<\/style\s*>/giu;
var TITLE_PATTERN = /(?:^|\s)((?::|v-bind:)?title)\s*=\s*("[^"]*"|'[^']*')/iu;
var NOT_FOUND = -1;
var preserveLines = (value) => value.replace(/[^\n]/gu, " ");
var maskIgnoredSource = (source) => (source.startsWith(TEMPLATE_PROCESSOR_PREFIX) ? source : source.replace(BLOCK_COMMENT_PATTERN, preserveLines)).replace(STYLE_BLOCK_PATTERN, preserveLines).replace(HTML_COMMENT_SOURCE_PATTERN, preserveLines);
var accessibleNameInsertion = (opening) => {
  const match = TITLE_PATTERN.exec(opening);
  if (!match)
    return null;
  const [, titleName, titleValue] = match;
  if (!titleName || !titleValue)
    return null;
  const attributeName = titleName.startsWith(":") || titleName.startsWith("v-bind:") ? ":aria-label" : "aria-label";
  return ` ${attributeName}=${titleValue}`;
};
var tagEnd = (source, start) => {
  let quote = null;
  let braceDepth = 0;
  for (let index = start;index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (character === quote && source[index - 1] !== "\\")
        quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === "`") {
      quote = character;
      continue;
    }
    if (character === "{")
      braceDepth += 1;
    else if (character === "}" && braceDepth > 0)
      braceDepth -= 1;
    else if (character === ">" && braceDepth === 0)
      return index;
  }
  return NOT_FOUND;
};
var hasReadableContent = (inner) => {
  const withoutIcons = inner.replace(MATERIAL_ICON_ELEMENT_PATTERN, "");
  const text = withoutIcons.replace(COMMENT_PATTERN, "").replace(TAG_PATTERN, "").replace(HTML_ENTITY_PATTERN, "").trim();
  return READABLE_PATTERN.test(text);
};
var exposedIcons = (inner, innerOffset) => {
  const icons = [];
  for (const match of inner.matchAll(MATERIAL_ICON_OPEN_PATTERN)) {
    const [opening] = match;
    if (ARIA_HIDDEN_TRUE_PATTERN.test(opening))
      continue;
    const start = innerOffset + (match.index ?? 0);
    icons.push({ openingEnd: start + opening.length - 1, start });
  }
  return icons;
};
var scanButtonAccessibility = (source) => {
  const findings = [];
  for (const match of maskIgnoredSource(source).matchAll(BUTTON_OPEN_PATTERN)) {
    const buttonStart = match.index ?? 0;
    const openingEnd = tagEnd(source, buttonStart);
    if (openingEnd < 0)
      continue;
    const opening = source.slice(buttonStart, openingEnd + 1);
    const selfClosing = /\/\s*>$/u.test(opening);
    const closeStart = selfClosing ? openingEnd + 1 : source.toLowerCase().indexOf(BUTTON_CLOSE, openingEnd + 1);
    const innerEnd = closeStart < 0 ? openingEnd + 1 : closeStart;
    const inner = source.slice(openingEnd + 1, innerEnd);
    findings.push({
      accessibleNameInsertion: accessibleNameInsertion(opening),
      buttonOpeningEnd: openingEnd,
      buttonStart,
      exposedIcons: exposedIcons(inner, openingEnd + 1),
      missingAccessibleName: !ACCESSIBLE_NAME_PATTERN.test(opening) && !hasReadableContent(inner)
    });
  }
  return findings;
};

// src/rules/button-icon-is-hidden.ts
var reportExposedIcon = (context, icon) => {
  const start = context.sourceCode.getLocFromIndex(icon.start);
  context.report({
    fix: (fixer) => fixer.insertTextBeforeRange([icon.openingEnd, icon.openingEnd], ' aria-hidden="true"'),
    loc: { end: start, start },
    messageId: "iconNotHidden"
  });
};
var buttonIconIsHidden = createRule({
  create(context) {
    return {
      Program() {
        scanButtonAccessibility(context.sourceCode.text).flatMap((finding) => finding.exposedIcons).forEach((icon) => reportExposedIcon(context, icon));
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require Material Icons inside buttons to be hidden from assistive technology across frontend template syntaxes."
    },
    fixable: "code",
    messages: {
      iconNotHidden: 'Material Icons inside buttons are decorative. Add aria-hidden="true" so assistive technology reads the button action instead of the icon ligature.'
    },
    schema: [],
    type: "problem"
  },
  name: "button-icon-is-hidden"
});

// src/rules/icon-button-has-accessible-name.ts
var iconButtonHasAccessibleName = createRule({
  create(context) {
    return {
      Program() {
        for (const finding of scanButtonAccessibility(context.sourceCode.text)) {
          if (!finding.missingAccessibleName)
            continue;
          const start = context.sourceCode.getLocFromIndex(finding.buttonStart);
          const insertion = finding.accessibleNameInsertion;
          context.report({
            fix: insertion ? (fixer) => fixer.insertTextBeforeRange([
              finding.buttonOpeningEnd,
              finding.buttonOpeningEnd
            ], insertion) : undefined,
            loc: { end: start, start },
            messageId: "missingAccessibleName"
          });
        }
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require icon-only buttons to have an aria-label or aria-labelledby across frontend template syntaxes."
    },
    fixable: "code",
    messages: {
      missingAccessibleName: "Icon-only buttons need a descriptive aria-label or aria-labelledby. A title or raw icon name is not an accessible action name."
    },
    schema: [],
    type: "problem"
  },
  name: "icon-button-has-accessible-name"
});

// src/processors/template-source.ts
var WRAPPER_LINES = 1;
var BLOCK_COMMENT_PATTERN2 = /\/\*[\s\S]*?\*\//gu;
var preserveLines2 = (value) => value.replace(/[^\n]/gu, " ");
var templateSourceProcessor = {
  meta: { name: "template-source", version: "1" },
  postprocess(messageLists) {
    return (messageLists[0] ?? []).map((message) => ({
      ...message,
      endLine: message.endLine === undefined ? undefined : Math.max(1, message.endLine - WRAPPER_LINES),
      line: Math.max(1, (message.line ?? 1) - WRAPPER_LINES)
    }));
  },
  preprocess(text, filename) {
    return [
      {
        filename: `${filename}.js`,
        text: `/* absolute-template-source
${text.replace(BLOCK_COMMENT_PATTERN2, preserveLines2)}
*/`
      }
    ];
  },
  supportsAutofix: false
};

// src/rules/elysia-composition-boundaries.ts
var ROUTE_METHODS = new Set([
  "all",
  "connect",
  "delete",
  "get",
  "group",
  "head",
  "options",
  "patch",
  "post",
  "put",
  "route",
  "trace",
  "ws"
]);
var memberName3 = (node) => {
  if (node.computed) {
    return node.property.type === "Literal" && typeof node.property.value === "string" ? node.property.value : undefined;
  }
  return node.property.type === "Identifier" ? node.property.name : undefined;
};
var callMember = (node) => node.callee.type === "MemberExpression" ? node.callee : undefined;
var chainRoot = (expression) => {
  let current = expression;
  let registersRoute = false;
  while (current.type === "CallExpression") {
    const member = callMember(current);
    if (!member || member.object.type === "Super")
      break;
    const method = memberName3(member);
    if (method && ROUTE_METHODS.has(method))
      registersRoute = true;
    current = member.object;
  }
  return { registersRoute, root: current };
};
var isElysiaConstructor = (expression, elysiaConstructors) => expression.type === "NewExpression" && expression.callee.type === "Identifier" && elysiaConstructors.has(expression.callee.name);
var variableFor = (context, id) => {
  const scope = context.sourceCode.getScope(id);
  return scope.references.find((reference) => reference.identifier === id)?.resolved;
};
var KNOWN_FUNCTION_PLUGINS = {
  "@absolutejs/absolute": ["networking"],
  "@elysia/openapi": ["openapi"]
};
var isKnownFunctionPluginImport = (context, name) => variableFor(context, name)?.defs.some((definition) => {
  if (definition.type !== "ImportBinding")
    return false;
  const specifier = definition.node;
  const declaration = definition.parent;
  if (specifier.type !== "ImportSpecifier" || specifier.imported.type !== "Identifier" || declaration?.type !== "ImportDeclaration")
    return false;
  const known = KNOWN_FUNCTION_PLUGINS[declaration.source.value];
  return known?.includes(specifier.imported.name) ?? false;
}) ?? false;
var blockReturnExpressions = (body) => body.body.flatMap((statement) => statement.type === "ReturnStatement" && statement.argument ? [statement.argument] : []);
var factoryReturnExpressions = (definition) => {
  if (definition.type !== "Variable")
    return [];
  const initializer = definition.node.init;
  if (initializer?.type !== "ArrowFunctionExpression" && initializer?.type !== "FunctionExpression")
    return [];
  return initializer.body.type === "BlockStatement" ? blockReturnExpressions(initializer.body) : [initializer.body];
};
var isElysiaApplication = (context, expression, elysiaConstructors, seen = new Set) => {
  const { root } = chainRoot(expression);
  if (isElysiaConstructor(root, elysiaConstructors))
    return true;
  if (root.type === "CallExpression" && root.callee.type === "Identifier") {
    const factory = variableFor(context, root.callee);
    if (!factory || seen.has(factory))
      return false;
    seen.add(factory);
    return factory.defs.some((definition) => factoryReturnExpressions(definition).some((result) => isElysiaApplication(context, result, elysiaConstructors, seen)));
  }
  if (root.type !== "Identifier")
    return false;
  const variable = variableFor(context, root);
  if (!variable || seen.has(variable))
    return false;
  seen.add(variable);
  return variable.defs.some((definition) => {
    if (definition.type !== "Variable")
      return false;
    const declarator = definition.node;
    if (!declarator.init)
      return false;
    return isElysiaApplication(context, declarator.init, elysiaConstructors, seen);
  });
};
var isUseCall = (node) => {
  const member = callMember(node);
  return Boolean(member && memberName3(member) === "use" && node.arguments.length === 1);
};
var parentIsUseCall = (node) => {
  const { parent } = node;
  if (parent.type !== "MemberExpression" || parent.object !== node)
    return false;
  const call = parent.parent;
  return call.type === "CallExpression" && isUseCall(call);
};
var collectUseChain = (node) => {
  const plugins = [];
  let current = node;
  while (current.type === "CallExpression" && isUseCall(current)) {
    plugins.unshift(current.arguments[0]);
    const member = callMember(current);
    if (member.object.type === "Super")
      break;
    current = member.object;
  }
  return { plugins, root: current };
};
var elysiaConstructorLocal = (node) => {
  const specifier = node.specifiers.find((candidate) => candidate.type === "ImportSpecifier" && candidate.imported.type === "Identifier" && candidate.imported.name === "Elysia");
  return specifier?.local.name;
};
var elysiaCompositionBoundaries = createRule({
  create(context) {
    const elysiaConstructors = new Set;
    const { parserServices } = context.sourceCode;
    const checker = parserServices && "program" in parserServices && parserServices.program ? parserServices.program.getTypeChecker() : null;
    const nodeMap = parserServices && "esTreeNodeToTSNodeMap" in parserServices ? parserServices.esTreeNodeToTSNodeMap : null;
    const isFunctionPlugin = (plugin) => {
      if (plugin.type === "SpreadElement")
        return false;
      if (!checker || !nodeMap) {
        const name = plugin.type === "CallExpression" ? plugin.callee : plugin;
        return name.type === "Identifier" && isKnownFunctionPluginImport(context, name);
      }
      const type = checker.getTypeAtLocation(nodeMap.get(plugin));
      const members = type.isUnion() ? type.types : [type];
      return members.some((member) => member.getCallSignatures().length > 0);
    };
    return {
      CallExpression(node) {
        if (!isUseCall(node) || parentIsUseCall(node))
          return;
        const { plugins, root } = collectUseChain(node);
        if (plugins.length < 2 || plugins.some(isFunctionPlugin))
          return;
        const comments = context.sourceCode.getCommentsInside(node);
        context.report({
          fix: comments.length === 0 ? (fixer) => fixer.replaceText(node, `${context.sourceCode.getText(root)}.use([${plugins.map((plugin) => context.sourceCode.getText(plugin)).join(", ")}])`) : undefined,
          messageId: "preferUseArray",
          node
        });
      },
      ImportDeclaration(node) {
        if (node.source.value !== "elysia")
          return;
        const localName = elysiaConstructorLocal(node);
        if (localName)
          elysiaConstructors.add(localName);
      },
      VariableDeclarator(node) {
        if (!node.init || node.init.type !== "CallExpression")
          return;
        const { registersRoute, root } = chainRoot(node.init);
        if (!registersRoute || root.type !== "Identifier")
          return;
        if (!isElysiaApplication(context, root, elysiaConstructors))
          return;
        context.report({
          data: { source: root.name },
          messageId: "independentRouteApp",
          node
        });
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require independent Elysia route applications and prefer shallow array plugin composition so TypeScript does not instantiate an ever-growing server graph. Uses type information (parserOptions.projectService) to leave chains with a function plugin alone, since `.use([...])` accepts Elysia instances only; without it, every adjacent `.use()` pair is reported.",
      requiresTypeChecking: true
    },
    fixable: "code",
    messages: {
      independentRouteApp: "Build this route surface from a new named Elysia application instead of extending `{{source}}`. Install shared dependencies explicitly, mount both applications at the root, and export the real sub-app type for Eden consumers.",
      preferUseArray: "Compose adjacent Elysia plugins with one shallow `.use([pluginA, pluginB])` call to keep the inferred type graph balanced."
    },
    schema: [],
    type: "problem"
  },
  name: "elysia-composition-boundaries"
});

// src/rules/elysia-no-response-return.ts
var ROUTE_METHODS2 = new Set([
  "all",
  "connect",
  "delete",
  "get",
  "head",
  "options",
  "patch",
  "post",
  "put",
  "trace"
]);
var memberName4 = (node) => {
  if (node.computed)
    return node.property.type === "Literal" && typeof node.property.value === "string" ? node.property.value : undefined;
  return node.property.type === "Identifier" ? node.property.name : undefined;
};
var functionAncestor = (node) => {
  let current = node.parent;
  while (current) {
    if (current.type === "ArrowFunctionExpression" || current.type === "FunctionDeclaration" || current.type === "FunctionExpression")
      return current;
    current = current.parent;
  }
  return;
};
var variableFor2 = (context, identifier) => context.sourceCode.getScope(identifier).references.find((reference) => reference.identifier === identifier)?.resolved;
var functionFromDefinition = (definition) => {
  if (definition.type === "FunctionName" && definition.node.type === "FunctionDeclaration")
    return definition.node;
  if (definition.type !== "Variable")
    return;
  const initializer = definition.node.init;
  return initializer?.type === "ArrowFunctionExpression" || initializer?.type === "FunctionExpression" ? initializer : undefined;
};
var resolveFunction = (context, node) => {
  if (node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression")
    return node;
  if (node.type !== "Identifier")
    return;
  const variable = variableFor2(context, node);
  return variable?.defs.map(functionFromDefinition).find(Boolean);
};
var routeRegistration = (node) => {
  if (node.callee.type !== "MemberExpression")
    return;
  const method = memberName4(node.callee);
  if (!method)
    return;
  const pathIndex = method === "route" ? 1 : 0;
  const handlerIndex = method === "route" ? 2 : 1;
  if (method !== "route" && !ROUTE_METHODS2.has(method))
    return;
  const path = node.arguments[pathIndex];
  const handler = node.arguments[handlerIndex];
  if (path?.type !== "Literal" || typeof path.value !== "string" || !path.value.startsWith("/") || !handler || handler.type === "SpreadElement")
    return;
  return { handler, path: path.value };
};
var isResponseJson = (node) => node.callee.type === "MemberExpression" && node.callee.object.type === "Identifier" && node.callee.object.name === "Response" && memberName4(node.callee) === "json";
var isResponseConstructor = (node) => node.callee.type === "Identifier" && node.callee.name === "Response";
var preservesReturnedValue = (parent, current) => {
  if (parent.type === "ConditionalExpression")
    return parent.consequent === current || parent.alternate === current;
  if (parent.type === "SequenceExpression")
    return parent.expressions[parent.expressions.length - 1] === current;
  return parent.type === "AwaitExpression" || parent.type === "ChainExpression" || parent.type === "LogicalExpression" || parent.type === "TSAsExpression" || parent.type === "TSNonNullExpression" || parent.type === "TSTypeAssertion";
};
var isReturnedVariable = (context, declarator, owner, seen) => {
  const [variable] = context.sourceCode.getDeclaredVariables(declarator);
  if (!variable || seen.has(variable))
    return false;
  seen.add(variable);
  return variable.references.some((reference) => functionAncestor(reference.identifier) === owner && isReturnedExpression(context, reference.identifier, seen));
};
var isReturnedExpression = (context, node, seen = new Set) => {
  const owner = functionAncestor(node);
  let current = node;
  while (current.parent) {
    const { parent } = current;
    if (parent.type === "ReturnStatement")
      return parent.argument === current;
    if (parent.type === "ArrowFunctionExpression" && parent.body !== null && parent.body.type !== "BlockStatement")
      return parent.body === current;
    if (parent.type === "VariableDeclarator" && parent.init === current)
      return isReturnedVariable(context, parent, owner, seen);
    if (!preservesReturnedValue(parent, current))
      return false;
    current = parent;
  }
  return false;
};
var propagateRoutePaths = (context, routePaths, functionReferences) => {
  const visit = (functionNode, path, visited) => {
    if (visited.has(functionNode))
      return;
    visited.add(functionNode);
    const paths = routePaths.get(functionNode) ?? new Set;
    paths.add(path);
    routePaths.set(functionNode, paths);
    functionReferences.filter((reference) => reference.functionNode === functionNode).map(({ target }) => resolveFunction(context, target)).filter((target) => target !== undefined).forEach((target) => visit(target, path, visited));
  };
  const roots = [...routePaths.entries()];
  roots.forEach(([functionNode, paths]) => paths.forEach((path) => visit(functionNode, path, new Set)));
};
var elysiaNoResponseReturn = createRule({
  create(context, [options]) {
    const allowedPaths = new Set(options?.allowNativeResponsePaths ?? []);
    const functionReferences = [];
    const responseUses = [];
    const routeRegistrations = [];
    return {
      CallExpression(node) {
        const route = routeRegistration(node);
        if (route)
          routeRegistrations.push(route);
        const owner = functionAncestor(node);
        if (isResponseJson(node) && isReturnedExpression(context, node))
          responseUses.push({
            functionNode: owner,
            kind: "json",
            node
          });
        if (owner && node.callee.type === "Identifier")
          functionReferences.push({
            functionNode: owner,
            target: node.callee
          });
        if (owner)
          node.arguments.forEach((argument) => {
            if (argument.type !== "SpreadElement")
              functionReferences.push({
                functionNode: owner,
                target: argument
              });
          });
      },
      NewExpression(node) {
        if (isResponseConstructor(node) && isReturnedExpression(context, node))
          responseUses.push({
            functionNode: functionAncestor(node),
            kind: "constructor",
            node
          });
      },
      "Program:exit"() {
        const routePaths = new Map;
        for (const { handler, path } of routeRegistrations) {
          const handlerFunction = resolveFunction(context, handler);
          if (!handlerFunction)
            continue;
          const paths = routePaths.get(handlerFunction) ?? new Set;
          paths.add(path);
          routePaths.set(handlerFunction, paths);
        }
        propagateRoutePaths(context, routePaths, functionReferences);
        for (const { functionNode, kind, node } of responseUses) {
          if (!functionNode)
            continue;
          const paths = routePaths.get(functionNode);
          if (!paths)
            continue;
          if (kind === "constructor" && [...paths].every((path) => allowedPaths.has(path)))
            continue;
          context.report({
            messageId: kind === "json" ? "responseJson" : "nativeResponse",
            node
          });
        }
      }
    };
  },
  defaultOptions: [{ allowNativeResponsePaths: [] }],
  meta: {
    docs: {
      description: "Preserve Elysia route inference by rejecting Fetch Response values from application route handlers."
    },
    messages: {
      nativeResponse: "Return plain typed data, status(...), or redirect(...) from this Elysia route. Reserve new Response(...) for an explicitly allowlisted streaming, file, or HTML route path.",
      responseJson: "Return the typed JSON value directly, or status(...) for an error, so Elysia and Eden preserve the route contract."
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          allowNativeResponsePaths: {
            items: { minLength: 1, type: "string" },
            type: "array"
          }
        },
        type: "object"
      }
    ],
    type: "problem"
  },
  name: "elysia-no-response-return"
});

// src/rules/elysia-route-boundaries.ts
var DEFAULT_ROUTE_DIRECTORIES = [
  "src/backend/routes",
  "src/routes",
  "routes"
];
var DEFAULT_COMPOSITION_FILES = [
  "src/backend/server.ts",
  "src/server.ts",
  "server.ts"
];
var ROUTE_METHODS3 = new Set([
  "all",
  "connect",
  "delete",
  "get",
  "group",
  "head",
  "mount",
  "options",
  "patch",
  "post",
  "put",
  "route",
  "trace",
  "ws"
]);
var normalizePath = (path) => path.replaceAll("\\", "/").replace(/^\.\//u, "").replace(/\/$/u, "");
var isInsideDirectory = (filename, directory) => {
  const normalizedFilename = normalizePath(filename);
  const normalizedDirectory = normalizePath(directory);
  return normalizedFilename.startsWith(`${normalizedDirectory}/`) || normalizedFilename.includes(`/${normalizedDirectory}/`);
};
var matchesFile = (filename, configuredFile) => {
  const normalizedFilename = normalizePath(filename);
  const normalizedConfiguredFile = normalizePath(configuredFile);
  return normalizedFilename === normalizedConfiguredFile || normalizedFilename.endsWith(`/${normalizedConfiguredFile}`);
};
var memberName5 = (node) => {
  if (node.computed)
    return node.property.type === "Literal" && typeof node.property.value === "string" ? node.property.value : undefined;
  return node.property.type === "Identifier" ? node.property.name : undefined;
};
var callMember2 = (node) => node.callee.type === "MemberExpression" ? node.callee : undefined;
var chainAnalysis = (expression) => {
  let current = expression;
  let registersRoute = false;
  let registersHttpPath = false;
  while (current.type === "CallExpression") {
    const member = callMember2(current);
    if (!member || member.object.type === "Super")
      break;
    const method = memberName5(member);
    const isRouteMethod = Boolean(method && ROUTE_METHODS3.has(method));
    const [firstArgument] = current.arguments;
    registersRoute ||= isRouteMethod;
    registersHttpPath ||= isRouteMethod && firstArgument?.type === "Literal" && typeof firstArgument.value === "string" && firstArgument.value.startsWith("/");
    current = member.object;
  }
  return { registersHttpPath, registersRoute, root: current };
};
var variableFor3 = (context, id) => {
  const scope = context.sourceCode.getScope(id);
  return scope.references.find((reference) => reference.identifier === id)?.resolved;
};
var blockReturnExpressions2 = (body) => body.body.flatMap((statement) => statement.type === "ReturnStatement" && statement.argument ? [statement.argument] : []);
var functionReturnExpressions = (functionNode) => functionNode.body.type === "BlockStatement" ? blockReturnExpressions2(functionNode.body) : [functionNode.body];
var definitionExpressions = (definition) => {
  if (definition.type === "Variable") {
    const initializer = definition.node.init;
    if (!initializer)
      return [];
    if (initializer.type === "ArrowFunctionExpression" || initializer.type === "FunctionExpression")
      return functionReturnExpressions(initializer);
    return [initializer];
  }
  if (definition.type === "FunctionName" && definition.node.type === "FunctionDeclaration")
    return functionReturnExpressions(definition.node);
  return [];
};
var elysiaConstructorLocal2 = (node) => {
  const specifier = node.specifiers.find((candidate) => candidate.type === "ImportSpecifier" && candidate.imported.type === "Identifier" && candidate.imported.name === "Elysia");
  return specifier?.local.name;
};
var isElysiaExpression = (context, expression, elysiaConstructors, seen = new Set) => {
  const { root } = chainAnalysis(expression);
  if (root.type === "NewExpression" && root.callee.type === "Identifier" && elysiaConstructors.has(root.callee.name))
    return true;
  if (root.type !== "Identifier")
    return false;
  const variable = variableFor3(context, root);
  if (!variable || seen.has(variable))
    return false;
  seen.add(variable);
  return variable.defs.some((definition) => definitionExpressions(definition).some((result) => isElysiaExpression(context, result, elysiaConstructors, seen)));
};
var isRouteExpression = (context, expression, elysiaConstructors) => {
  const analysis = chainAnalysis(expression);
  return analysis.registersRoute && (analysis.registersHttpPath || isElysiaExpression(context, expression, elysiaConstructors));
};
var declaratorRouteExpressions = (node) => {
  const { init } = node;
  if (!init)
    return [];
  if (init.type === "ArrowFunctionExpression" || init.type === "FunctionExpression")
    return functionReturnExpressions(init);
  return [init];
};
var ancestorTypeAlias = (node) => {
  let current = node.parent;
  while (current && current.type !== "TSTypeAliasDeclaration")
    current = current.parent;
  return current?.type === "TSTypeAliasDeclaration" ? current : undefined;
};
var elysiaRouteBoundaries = createRule({
  create(context, [options]) {
    const compositionFiles = options?.compositionFiles ?? DEFAULT_COMPOSITION_FILES;
    const routeDirectories = options?.routeDirectories ?? DEFAULT_ROUTE_DIRECTORIES;
    const filename = normalizePath(context.filename);
    const isRouteFile = routeDirectories.some((directory) => isInsideDirectory(filename, directory));
    const isCompositionFile = compositionFiles.some((file) => matchesFile(filename, file));
    const elysiaConstructors = new Set;
    const exportedRouteSymbols = new Map;
    const queriedTypes = [];
    const declaratorIsRoute = (node) => declaratorRouteExpressions(node).some((expression) => isRouteExpression(context, expression, elysiaConstructors));
    const inspectQueriedType = ({
      alias,
      identifier
    }) => {
      const variable = variableFor3(context, identifier);
      if (!variable)
        return;
      const expressions = variable.defs.flatMap(definitionExpressions);
      const referencesRoute = expressions.some((expression) => isRouteExpression(context, expression, elysiaConstructors));
      if (referencesRoute && isCompositionFile) {
        context.report({
          data: { directory: routeDirectories[0] ?? "routes" },
          messageId: "routeContractLocation",
          node: alias
        });
        return;
      }
      if (!referencesRoute && expressions.some((expression) => isElysiaExpression(context, expression, elysiaConstructors)))
        context.report({
          messageId: "terminalGraphType",
          node: alias
        });
    };
    return {
      ExportNamedDeclaration(node) {
        const { declaration } = node;
        if (!declaration)
          return;
        if (declaration.type === "VariableDeclaration") {
          for (const declarator of declaration.declarations)
            if (declarator.id.type === "Identifier" && declaratorIsRoute(declarator))
              exportedRouteSymbols.set(declarator.id.name, declarator);
        }
        if (declaration.type === "FunctionDeclaration" && declaration.id && functionReturnExpressions(declaration).some((expression) => isRouteExpression(context, expression, elysiaConstructors)))
          exportedRouteSymbols.set(declaration.id.name, declaration);
      },
      ImportDeclaration(node) {
        if (node.source.value !== "elysia")
          return;
        const localName = elysiaConstructorLocal2(node);
        if (localName)
          elysiaConstructors.add(localName);
      },
      "Program:exit"() {
        queriedTypes.forEach(inspectQueriedType);
        if (!isRouteFile)
          return;
        const contractedSymbols = new Set(queriedTypes.map(({ identifier }) => identifier.name));
        for (const [symbol, node] of exportedRouteSymbols)
          if (!contractedSymbols.has(symbol))
            context.report({
              data: { symbol },
              messageId: "missingRouteContract",
              node
            });
      },
      TSTypeQuery(node) {
        if (node.exprName.type !== "Identifier")
          return;
        const alias = ancestorTypeAlias(node);
        if (!alias || alias.parent.type !== "ExportNamedDeclaration")
          return;
        queriedTypes.push({ alias, identifier: node.exprName });
      },
      VariableDeclarator(node) {
        if (!declaratorIsRoute(node) || !isCompositionFile)
          return;
        context.report({
          data: { directory: routeDirectories[0] ?? "routes" },
          messageId: "routeSurfaceLocation",
          node
        });
      }
    };
  },
  defaultOptions: [
    {
      compositionFiles: DEFAULT_COMPOSITION_FILES,
      routeDirectories: DEFAULT_ROUTE_DIRECTORIES
    }
  ],
  meta: {
    docs: {
      description: "Detect Elysia route surfaces and inferred contracts semantically, keep them in configured route directories, and prevent terminal graph type exports."
    },
    messages: {
      missingRouteContract: "Export an inferred type contract that references `{{symbol}}` so consumers use this isolated route surface instead of the terminal server graph.",
      routeContractLocation: "Move this inferred route contract and its route surface under `{{directory}}`; filenames and symbol names are unrestricted.",
      routeSurfaceLocation: "Move this route-bearing surface under `{{directory}}`; filenames and symbol names are unrestricted.",
      terminalGraphType: "Do not export an inferred type for the terminal composed Elysia graph. Export independently inferred route-surface contracts instead."
    },
    schema: [
      {
        additionalProperties: false,
        properties: {
          compositionFiles: {
            items: { minLength: 1, type: "string" },
            type: "array"
          },
          routeDirectories: {
            items: { minLength: 1, type: "string" },
            type: "array"
          }
        },
        type: "object"
      }
    ],
    type: "problem"
  },
  name: "elysia-route-boundaries"
});

// src/rules/eden-requires-react-query.ts
var EDEN_HTTP_METHODS = new Set([
  "delete",
  "get",
  "head",
  "options",
  "patch",
  "post",
  "put"
]);
var QUERY_CALLBACK_PROPERTIES = new Set(["mutationFn", "queryFn"]);
var REACT_QUERY_FACTORIES = new Set([
  "infiniteQueryOptions",
  "mutationOptions",
  "queryOptions",
  "useInfiniteQuery",
  "useMutation",
  "useQueries",
  "useQuery",
  "useSuspenseInfiniteQuery",
  "useSuspenseQueries",
  "useSuspenseQuery"
]);
var memberName6 = (node) => {
  if (node.computed)
    return node.property.type === "Literal" && typeof node.property.value === "string" ? node.property.value : undefined;
  return node.property.type === "Identifier" ? node.property.name : undefined;
};
var propertyName2 = (node) => {
  if (node.computed)
    return;
  if (node.key.type === "Identifier")
    return node.key.name;
  return typeof node.key.value === "string" ? node.key.value : undefined;
};
var variableFor4 = (context, identifier) => context.sourceCode.getScope(identifier).references.find((reference) => reference.identifier === identifier)?.resolved;
var expressionContainsApi = (context, node, seen = new Set) => {
  if (node.type === "MemberExpression")
    return memberName6(node) === "api" || expressionContainsApi(context, node.object, seen);
  if (node.type === "CallExpression" || node.type === "NewExpression")
    return expressionContainsApi(context, node.callee, seen);
  if (node.type === "ChainExpression")
    return expressionContainsApi(context, node.expression, seen);
  if (node.type === "TSAsExpression" || node.type === "TSInstantiationExpression" || node.type === "TSNonNullExpression" || node.type === "TSTypeAssertion")
    return expressionContainsApi(context, node.expression, seen);
  if (node.type === "Identifier") {
    const variable = variableFor4(context, node);
    if (!variable || seen.has(variable))
      return false;
    seen.add(variable);
    return variable.defs.some((definition) => definition.type === "Variable" && definition.node.init !== null && expressionContainsApi(context, definition.node.init, seen));
  }
  return false;
};
var isEdenCall = (context, node) => {
  if (node.callee.type !== "MemberExpression")
    return false;
  const method = memberName6(node.callee);
  return Boolean(method && EDEN_HTTP_METHODS.has(method) && expressionContainsApi(context, node.callee.object));
};
var functionAncestor2 = (node) => {
  let current = node.parent;
  while (current) {
    if (current.type === "ArrowFunctionExpression" || current.type === "FunctionDeclaration" || current.type === "FunctionExpression")
      return current;
    current = current.parent;
  }
  return;
};
var functionFromDefinition2 = (definition) => {
  if (definition.type === "FunctionName" && definition.node.type === "FunctionDeclaration")
    return definition.node;
  if (definition.type !== "Variable")
    return;
  const initializer = definition.node.init;
  return initializer?.type === "ArrowFunctionExpression" || initializer?.type === "FunctionExpression" ? initializer : undefined;
};
var resolveFunction2 = (context, node) => {
  if (node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression")
    return node;
  if (node.type !== "Identifier")
    return;
  const variable = variableFor4(context, node);
  return variable?.defs.map(functionFromDefinition2).find(Boolean);
};
var importedName = (specifier) => {
  if (specifier.type !== "ImportSpecifier")
    return;
  return specifier.imported.type === "Identifier" ? specifier.imported.name : String(specifier.imported.value);
};
var belongsToReactQueryFactory = (node, factories) => {
  let current = node.parent;
  while (current) {
    if (current.type === "CallExpression")
      return current.callee.type === "Identifier" && factories.has(current.callee.name);
    if (current.type === "ArrowFunctionExpression" || current.type === "FunctionDeclaration" || current.type === "FunctionExpression")
      return false;
    current = current.parent;
  }
  return false;
};
var isMutationCall = (node) => {
  if (node.callee.type !== "MemberExpression")
    return false;
  const method = memberName6(node.callee);
  return method === "mutate" || method === "mutateAsync";
};
var belongsToMutationVariables = (node) => {
  let current = node.parent;
  while (current) {
    if (current.type === "CallExpression")
      return isMutationCall(current);
    if (current.type === "ArrowFunctionExpression" || current.type === "FunctionDeclaration" || current.type === "FunctionExpression")
      return false;
    current = current.parent;
  }
  return false;
};
var propagateApprovedFunctions = (context, approvedFunctions, functionReferences) => {
  const reachable = new Set;
  const visit = (functionNode) => {
    if (reachable.has(functionNode))
      return;
    reachable.add(functionNode);
    functionReferences.filter((reference) => reference.functionNode === functionNode).map(({ target }) => resolveFunction2(context, target)).filter((target) => target !== undefined).forEach(visit);
  };
  approvedFunctions.forEach(visit);
  reachable.forEach((functionNode) => approvedFunctions.add(functionNode));
};
var edenRequiresReactQuery = createRule({
  create(context) {
    const approvedFunctions = new Set;
    const edenCalls = [];
    const functionReferences = [];
    const queryFactories = new Set;
    const queryProperties = [];
    return {
      CallExpression(node) {
        const owner = functionAncestor2(node);
        if (isEdenCall(context, node))
          edenCalls.push({ functionNode: owner, node });
        if (owner && node.callee.type === "Identifier")
          functionReferences.push({
            functionNode: owner,
            target: node.callee
          });
        if (owner)
          node.arguments.forEach((argument) => {
            if (argument.type !== "SpreadElement")
              functionReferences.push({
                functionNode: owner,
                target: argument
              });
          });
      },
      ImportDeclaration(node) {
        if (node.source.value !== "@tanstack/react-query")
          return;
        for (const specifier of node.specifiers) {
          const sourceName = importedName(specifier);
          if (sourceName && REACT_QUERY_FACTORIES.has(sourceName))
            queryFactories.add(specifier.local.name);
        }
      },
      "Program:exit"() {
        for (const property of queryProperties) {
          const callback = resolveFunction2(context, property.value);
          if (callback)
            approvedFunctions.add(callback);
        }
        for (const { functionNode } of edenCalls)
          if (functionNode && belongsToMutationVariables(functionNode))
            approvedFunctions.add(functionNode);
        propagateApprovedFunctions(context, approvedFunctions, functionReferences);
        for (const { functionNode, node } of edenCalls)
          if (!functionNode || !approvedFunctions.has(functionNode))
            context.report({
              messageId: "outsideReactQuery",
              node
            });
      },
      Property(node) {
        const name = propertyName2(node);
        if (name && QUERY_CALLBACK_PROPERTIES.has(name) && belongsToReactQueryFactory(node, queryFactories))
          queryProperties.push(node);
      }
    };
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require browser Eden Treaty requests to execute through React Query query and mutation functions."
    },
    messages: {
      outsideReactQuery: "Execute this Eden Treaty request through a React Query queryFn or mutationFn so server state, loading, errors, retries, and invalidation share one lifecycle."
    },
    schema: [],
    type: "problem"
  },
  name: "eden-requires-react-query"
});

// src/rules/loading-indicator-has-aria-busy.ts
var LOADING_CLASS_TOKENS = new Set([
  "loader",
  "loading",
  "skeleton",
  "spinner"
]);
var directiveArgument2 = (attribute) => attribute.directive && attribute.key.argument?.type === "VIdentifier" ? attribute.key.argument.name : null;
var attributeName = (attribute) => attribute.directive ? directiveArgument2(attribute) : attribute.key.name;
var boundAttribute2 = (attribute, name) => attribute.directive && attribute.key.name.name === "bind" && directiveArgument2(attribute) === name;
var literalAttribute2 = (attribute, name) => !attribute.directive && attribute.key.name === name;
var hasLoadingToken = (className) => className.split(/[-_:]/u).some((token) => LOADING_CLASS_TOKENS.has(token.toLowerCase()));
var loadingClassName = (classList) => classList.split(/\s+/u).find((className) => className !== "" && hasLoadingToken(className)) ?? null;
var propertyName3 = (property) => {
  if (property.computed || property.type !== "Property")
    return null;
  if (property.key.type === "Identifier")
    return property.key.name;
  if (property.key.type === "Literal") {
    return typeof property.key.value === "string" ? property.key.value : null;
  }
  return null;
};
var staticLoadingClass = (node) => {
  const classAttribute = node.startTag.attributes.find((attribute) => literalAttribute2(attribute, "class"));
  if (classAttribute === undefined || classAttribute.directive || classAttribute.value?.type !== "VLiteral") {
    return null;
  }
  const className = loadingClassName(classAttribute.value.value);
  return className === null ? null : { anchor: classAttribute, className, condition: null };
};
var objectLoadingClass = (properties, anchor) => {
  const candidate = properties.find((property) => property.type === "Property" && propertyName3(property) !== null && hasLoadingToken(propertyName3(property) ?? ""));
  if (candidate?.type !== "Property")
    return null;
  const className = propertyName3(candidate);
  if (className === null)
    return null;
  return { anchor, className, condition: candidate.value ?? null };
};
var arrayLoadingClass = (elements, anchor) => {
  const element = elements.find((candidate) => candidate?.type === "Literal" && typeof candidate.value === "string" && loadingClassName(candidate.value) !== null);
  if (element?.type !== "Literal" || typeof element.value !== "string") {
    return null;
  }
  return {
    anchor,
    className: loadingClassName(element.value) ?? element.value,
    condition: null
  };
};
var boundLoadingClass = (node) => {
  const classBinding = node.startTag.attributes.find((attribute) => boundAttribute2(attribute, "class"));
  if (classBinding === undefined)
    return null;
  const expression = classBinding.value?.expression;
  if (expression === null || expression === undefined)
    return null;
  if (expression.type === "ObjectExpression") {
    return objectLoadingClass(expression.properties, classBinding);
  }
  if (expression.type === "ArrayExpression") {
    return arrayLoadingClass(expression.elements, classBinding);
  }
  return null;
};
var hasAriaBusy = (node) => node.startTag.attributes.some((attribute) => attributeName(attribute) === "aria-busy");
var isProgressbar = (node) => node.startTag.attributes.some((attribute) => literalAttribute2(attribute, "role") && attribute.value?.type === "VLiteral" && attribute.value.value === "progressbar" || boundAttribute2(attribute, "role"));
var busyAncestor = (node) => {
  let { parent } = node;
  while (parent !== null && parent.type === "VElement") {
    if (hasAriaBusy(parent))
      return true;
    ({ parent } = parent);
  }
  return false;
};
var loadingIndicatorHasAriaBusy = createRule({
  create(context) {
    const { parserServices } = context.sourceCode;
    if (!parserServices || !("defineTemplateBodyVisitor" in parserServices) || typeof parserServices.defineTemplateBodyVisitor !== "function") {
      return {};
    }
    return parserServices.defineTemplateBodyVisitor({
      VElement(node) {
        const match = staticLoadingClass(node) ?? boundLoadingClass(node);
        if (match === null)
          return;
        if (hasAriaBusy(node) || isProgressbar(node) || busyAncestor(node)) {
          return;
        }
        const conditionText = match.condition === null ? null : context.sourceCode.text.slice(...match.condition.range);
        const insertion = conditionText === null ? `aria-busy="true"` : `:aria-busy="${conditionText}"`;
        const lineStart = context.sourceCode.text.lastIndexOf(`
`, match.anchor.range[0] - 1) + 1;
        const leadingText = context.sourceCode.text.slice(lineStart, match.anchor.range[0]);
        const separator = leadingText.trim() === "" ? `
${leadingText}` : " ";
        context.report({
          data: { className: match.className },
          fix: (fixer) => fixer.insertTextAfterRange(match.anchor.range, `${separator}${insertion}`),
          loc: node.loc,
          messageId: "missingAriaBusy"
        });
      }
    });
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require loading indicators to expose their pending state through aria-busy so assistive technology and runtime watchdogs can observe them."
    },
    fixable: "code",
    messages: {
      missingAriaBusy: 'Loading indicator class "{{className}}" needs aria-busy (or role="progressbar") so assistive technology and runtime watchdogs can see the pending state.'
    },
    schema: [],
    type: "problem"
  },
  name: "loading-indicator-has-aria-busy"
});

// src/rules/dialog-has-focus-restoration.ts
var directiveArgument3 = (attribute) => attribute.directive && attribute.key.argument?.type === "VIdentifier" ? attribute.key.argument.name : null;
var literalAttribute3 = (attribute, name) => !attribute.directive && attribute.key.name === name;
var boundAttribute3 = (attribute, name) => attribute.directive && attribute.key.name.name === "bind" && directiveArgument3(attribute) === name;
var hasAttribute = (node, name) => node.startTag.attributes.some((attribute) => literalAttribute3(attribute, name) || boundAttribute3(attribute, name));
var isDialog = (node) => node.rawName.toLowerCase() === "dialog" || node.startTag.attributes.some((attribute) => literalAttribute3(attribute, "role") && attribute.value?.type === "VLiteral" && attribute.value.value.toLowerCase() === "dialog");
var hasBeforeUnmountHandler = (node) => node.startTag.attributes.some((attribute) => attribute.directive && attribute.key.name.name === "on" && directiveArgument3(attribute) === "vue:before-unmount");
var dialogHasFocusRestoration = createRule({
  create(context) {
    const { parserServices } = context.sourceCode;
    if (!parserServices || !("defineTemplateBodyVisitor" in parserServices) || typeof parserServices.defineTemplateBodyVisitor !== "function") {
      return {};
    }
    return parserServices.defineTemplateBodyVisitor({
      VElement(node) {
        if (!isDialog(node))
          return;
        if (!hasAttribute(node, "ref")) {
          context.report({ loc: node.loc, messageId: "missingRef" });
        }
        if (!hasBeforeUnmountHandler(node)) {
          context.report({
            loc: node.loc,
            messageId: "missingBeforeUnmount"
          });
        }
      }
    });
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require Vue dialogs to expose a focus-restoration lifecycle hook for local or component teardown."
    },
    messages: {
      missingBeforeUnmount: "A dialog needs a @vue:before-unmount handler that restores focus before local or parent-controlled teardown removes its focused subtree.",
      missingRef: "A dialog needs a template ref so its restoration handler can determine whether it owns focus."
    },
    schema: [],
    type: "problem"
  },
  name: "dialog-has-focus-restoration"
});

// src/rules/modal-has-focus-management.ts
var directiveArgument4 = (attribute) => attribute.directive && attribute.key.argument?.type === "VIdentifier" ? attribute.key.argument.name : null;
var literalAttribute4 = (attribute, name) => !attribute.directive && attribute.key.name === name;
var boundAttribute4 = (attribute, name) => attribute.directive && attribute.key.name.name === "bind" && directiveArgument4(attribute) === name;
var hasAttribute2 = (node, name) => node.startTag.attributes.some((attribute) => literalAttribute4(attribute, name) || boundAttribute4(attribute, name));
var isAriaModal = (node) => node.startTag.attributes.some((attribute) => {
  if (literalAttribute4(attribute, "aria-modal")) {
    return attribute.value?.type === "VLiteral" && attribute.value.value.toLowerCase() === "true";
  }
  return boundAttribute4(attribute, "aria-modal");
});
var hasKeydownHandler = (node) => node.startTag.attributes.some((attribute) => attribute.directive && attribute.key.name.name === "on" && directiveArgument4(attribute) === "keydown");
var modalHasFocusManagement = createRule({
  create(context) {
    const { parserServices } = context.sourceCode;
    if (!parserServices || !("defineTemplateBodyVisitor" in parserServices) || typeof parserServices.defineTemplateBodyVisitor !== "function") {
      return {};
    }
    return parserServices.defineTemplateBodyVisitor({
      VElement(node) {
        if (!isAriaModal(node))
          return;
        if (!hasAttribute2(node, "ref")) {
          context.report({ loc: node.loc, messageId: "missingRef" });
        }
        if (!hasAttribute2(node, "tabindex")) {
          context.report({
            loc: node.loc,
            messageId: "missingTabindex"
          });
        }
        if (!hasKeydownHandler(node)) {
          context.report({
            loc: node.loc,
            messageId: "missingKeydown"
          });
        }
      }
    });
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require Vue ARIA modals to expose hooks for initial focus, focus fallback, and keyboard containment."
    },
    messages: {
      missingKeydown: "ARIA modal needs a keydown handler that contains Tab and Shift+Tab focus within the modal.",
      missingRef: "ARIA modal needs a template ref so opening code can move focus into it and closing code can coordinate restoration.",
      missingTabindex: 'ARIA modal needs tabindex="-1" (or a bound tabindex) as a programmatic focus fallback.'
    },
    schema: [],
    type: "problem"
  },
  name: "modal-has-focus-management"
});

// src/rules/progressbar-has-state.ts
var directiveArgument5 = (attribute) => attribute.directive && attribute.key.argument?.type === "VIdentifier" ? attribute.key.argument.name : null;
var attributeName2 = (attribute) => attribute.directive ? directiveArgument5(attribute) : attribute.key.name;
var isProgressbar2 = (node) => node.startTag.attributes.some((attribute) => !attribute.directive && attribute.key.name === "role" && attribute.value?.type === "VLiteral" && attribute.value.value === "progressbar");
var hasState = (node) => node.startTag.attributes.some((attribute) => {
  const name = attributeName2(attribute);
  return name === "aria-valuenow" || name === "aria-busy" || name === "data-beacon-loading";
});
var progressbarHasState = createRule({
  create(context) {
    const { parserServices } = context.sourceCode;
    if (!parserServices || !("defineTemplateBodyVisitor" in parserServices) || typeof parserServices.defineTemplateBodyVisitor !== "function") {
      return {};
    }
    return parserServices.defineTemplateBodyVisitor({
      VElement(node) {
        if (!isProgressbar2(node) || hasState(node))
          return;
        context.report({
          loc: node.loc,
          messageId: "missingState"
        });
      }
    });
  },
  defaultOptions: [],
  meta: {
    docs: {
      description: "Require progressbars to distinguish determinate values from explicit indeterminate loading state."
    },
    messages: {
      missingState: "Progressbar needs aria-valuenow for a determinate value, or aria-busy/data-beacon-loading for an indeterminate loader."
    },
    schema: [],
    type: "problem"
  },
  name: "progressbar-has-state"
});

// src/index.ts
var src_default = {
  processors: {
    "template-source": templateSourceProcessor
  },
  rules: {
    "active-button-has-aria-state": activeButtonHasAriaState,
    "angular-one-feature-per-file": angularOneFeaturePerFile,
    "button-icon-is-hidden": buttonIconIsHidden,
    "dialog-has-focus-restoration": dialogHasFocusRestoration,
    "eden-explicit-date-parsing": edenExplicitDateParsing,
    "eden-requires-react-query": edenRequiresReactQuery,
    "elysia-composition-boundaries": elysiaCompositionBoundaries,
    "elysia-no-response-return": elysiaNoResponseReturn,
    "elysia-route-boundaries": elysiaRouteBoundaries,
    "explicit-object-types": explicitObjectTypes,
    "heading-order": headingOrder,
    "icon-button-has-accessible-name": iconButtonHasAccessibleName,
    "inline-style-limit": inlineStyleLimit,
    "loading-indicator-has-aria-busy": loadingIndicatorHasAriaBusy,
    "localize-react-props": localizeReactProps,
    "max-depth-extended": maxDepthExtended,
    "max-jsxnesting": maxJSXNesting,
    "min-var-length": minVarLength,
    "modal-has-focus-management": modalHasFocusManagement,
    "no-button-navigation": noButtonNavigation,
    "no-chained-type-assertions": noChainedTypeAssertions,
    "no-cycle": noCycle,
    "no-explicit-return-type": noExplicitReturnTypes,
    "no-import-meta-path": noImportMetaPath,
    "no-inline-object-types": noInlineObjectTypes,
    "no-inline-prop-types": noInlinePropTypes,
    "no-multi-style-objects": noMultiStyleObjects,
    "no-nested-jsx-return": noNestedJSXReturn,
    "no-nondeterministic-render": noNondeterministicRender,
    "no-or-none-component": noOrNoneComponent,
    "no-raw-browser-fetch": noRawBrowserFetch,
    "no-redundant-type-annotation": noRedundantTypeAnnotation,
    "no-transition-cssproperties": noTransitionCSSProperties,
    "no-trivial-alias": noTrivialAlias,
    "no-unnecessary-div": noUnnecessaryDiv,
    "no-unnecessary-key": noUnnecessaryKey,
    "no-unsafe-schema-types": noUnsafeSchemaTypes,
    "no-useless-catch": noUselessCatch,
    "no-useless-function": noUselessFunction,
    "prefer-drizzle-query-builders": preferDrizzleQueryBuilders,
    "prefer-inline-exports": preferInlineExports,
    "progressbar-has-state": progressbarHasState,
    "seperate-style-files": seperateStyleFiles,
    "sort-exports": sortExports,
    "sort-keys-fixable": sortKeysFixable,
    "spring-naming-convention": springNamingConvention,
    "timestamp-with-timezone": timestampWithTimezone
  }
};
export {
  src_default as default
};
